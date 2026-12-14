const pool = require("../database/pool");

/* =========================================================
   ROLES
========================================================= */

const ROLES = {
  SUPER_ADMIN: "super_admin",
  RH_EMPRESA: "rh_empresa",
  PONTO_EMPRESA: "ponto_empresa",
  ADMIN_EMPRESA_ANTIGO: "admin_empresa",
};

/* =========================================================
   OBTER EMPRESA DA REQUISIÇÃO
========================================================= */

function obterEmpresaIdDaRequisicao(req) {
  const role = req.user?.role;

  const rolesEmpresa = [
    ROLES.RH_EMPRESA,
    ROLES.PONTO_EMPRESA,
    ROLES.ADMIN_EMPRESA_ANTIGO,
  ];

  /* =======================================================
     USUÁRIO NORMAL DA EMPRESA

     Sempre pega empresa_id do TOKEN.
  ======================================================= */

  if (rolesEmpresa.includes(role)) {
    const empresaId = Number(
      req.user?.empresa_id
    );

    if (
      Number.isInteger(empresaId) &&
      empresaId > 0
    ) {
      return empresaId;
    }

    return null;
  }

  /* =======================================================
     SUPER ADMIN

     Pode informar empresa_id pela query ou body.
  ======================================================= */

  if (role === ROLES.SUPER_ADMIN) {
    const valorEmpresa =
      req.query?.empresa_id ??
      req.body?.empresa_id;

    const empresaId = Number(
      valorEmpresa
    );

    if (
      Number.isInteger(empresaId) &&
      empresaId > 0
    ) {
      return empresaId;
    }

    return null;
  }

  return null;
}

/* =========================================================
   BUSCAR EMPRESA
========================================================= */

async function buscarEmpresa(
  empresaId
) {
  const { rows } =
    await pool.query(
      `
      SELECT
        id,
        nome,
        nome_fantasia,
        ativo

      FROM empresas

      WHERE id = $1

      LIMIT 1
      `,
      [empresaId]
    );

  return rows[0] || null;
}

/* =========================================================
   VALIDAR EMPRESA
========================================================= */

async function validarEmpresaDaRequisicao(
  req,
  res
) {
  const empresaId =
    obterEmpresaIdDaRequisicao(
      req
    );

  if (!empresaId) {
    console.log(
      "Empresa não identificada:",
      {
        role:
          req.user?.role,

        empresa_id_token:
          req.user?.empresa_id,

        empresa_id_query:
          req.query?.empresa_id,

        empresa_id_body:
          req.body?.empresa_id,
      }
    );

    res
      .status(400)
      .json({
        error:
          req.user?.role ===
          ROLES.SUPER_ADMIN
            ? "Selecione uma empresa."
            : "Usuário não possui empresa vinculada.",
      });

    return null;
  }

  const empresa =
    await buscarEmpresa(
      empresaId
    );

  if (!empresa) {
    res
      .status(404)
      .json({
        error:
          "Empresa não encontrada.",
      });

    return null;
  }

  if (!empresa.ativo) {
    res
      .status(403)
      .json({
        error:
          "Empresa desativada.",
      });

    return null;
  }

  return {
    empresaId,
    empresa,
  };
}

/* =========================================================
   LISTAR FUNÇÕES
========================================================= */

exports.listar =
  async (req, res) => {
    try {

      const validacao =
        await validarEmpresaDaRequisicao(
          req,
          res
        );

      if (!validacao) {
        return;
      }

      const {
        empresaId,
      } = validacao;

      const { rows } =
        await pool.query(
          `
          SELECT
            fn.id,

            fn.empresa_id,

            fn.nome,

            fn.created_at,

            fn.updated_at,

            COUNT(f.id)::integer
              AS total_funcionarios

          FROM funcoes fn

          LEFT JOIN funcionarios f
            ON f.funcao_id =
               fn.id

            AND f.empresa_id =
                fn.empresa_id

          WHERE fn.empresa_id =
                $1

          GROUP BY
            fn.id,
            fn.empresa_id,
            fn.nome,
            fn.created_at,
            fn.updated_at

          ORDER BY
            fn.nome ASC
          `,
          [empresaId]
        );

      return res.json(
        rows
      );

    } catch (err) {
      console.error(
        "Erro ao listar funções:",
        err
      );

      return res
        .status(500)
        .json({
          error:
            "Erro ao listar funções.",
        });
    }
  };

/* =========================================================
   BUSCAR FUNÇÃO POR ID
========================================================= */

exports.buscarPorId =
  async (req, res) => {
    try {

      const funcaoId =
        Number(
          req.params.id
        );

      if (
        !Number.isInteger(
          funcaoId
        ) ||
        funcaoId <= 0
      ) {
        return res
          .status(400)
          .json({
            error:
              "ID da função inválido.",
          });
      }

      const validacao =
        await validarEmpresaDaRequisicao(
          req,
          res
        );

      if (!validacao) {
        return;
      }

      const {
        empresaId,
      } = validacao;

      const { rows } =
        await pool.query(
          `
          SELECT
            id,
            empresa_id,
            nome,
            created_at,
            updated_at

          FROM funcoes

          WHERE id = $1
            AND empresa_id = $2

          LIMIT 1
          `,
          [
            funcaoId,
            empresaId,
          ]
        );

      if (
        rows.length === 0
      ) {
        return res
          .status(404)
          .json({
            error:
              "Função não encontrada.",
          });
      }

      return res.json(
        rows[0]
      );

    } catch (err) {
      console.error(
        "Erro ao buscar função:",
        err
      );

      return res
        .status(500)
        .json({
          error:
            "Erro ao buscar função.",
        });
    }
  };

/* =========================================================
   CRIAR FUNÇÃO
========================================================= */

exports.criar =
  async (req, res) => {
    try {

      const nome =
        String(
          req.body?.nome || ""
        ).trim();

      if (!nome) {
        return res
          .status(400)
          .json({
            error:
              "Nome da função é obrigatório.",
          });
      }

      if (
        nome.length > 150
      ) {
        return res
          .status(400)
          .json({
            error:
              "O nome da função deve possuir no máximo 150 caracteres.",
          });
      }

      const validacao =
        await validarEmpresaDaRequisicao(
          req,
          res
        );

      if (!validacao) {
        return;
      }

      const {
        empresaId,
      } = validacao;

      /* =====================================================
         PADRONIZAR NOME

         Isso evita:
         recepcionista
         RECEPCIONISTA
         Recepcionista

         virarem funções diferentes.
      ===================================================== */

      const nomeFinal =
        nome.toUpperCase();

      /* =====================================================
         VERIFICAR DUPLICIDADE
      ===================================================== */

      const existe =
        await pool.query(
          `
          SELECT
            id

          FROM funcoes

          WHERE empresa_id = $1

            AND LOWER(
                  TRIM(nome)
                ) =
                LOWER(
                  TRIM($2)
                )

          LIMIT 1
          `,
          [
            empresaId,
            nomeFinal,
          ]
        );

      if (
        existe.rows.length > 0
      ) {
        return res
          .status(409)
          .json({
            error:
              "Esta função já existe nesta empresa.",
          });
      }

      /* =====================================================
         INSERIR
      ===================================================== */

      const { rows } =
        await pool.query(
          `
          INSERT INTO funcoes (
            empresa_id,
            nome,
            created_at,
            updated_at
          )

          VALUES (
            $1,
            $2,
            NOW(),
            NOW()
          )

          RETURNING
            id,
            empresa_id,
            nome,
            created_at,
            updated_at
          `,
          [
            empresaId,
            nomeFinal,
          ]
        );

      return res
        .status(201)
        .json({
          ok: true,

          message:
            "Função cadastrada com sucesso.",

          funcao:
            rows[0],
        });

    } catch (err) {
      console.error(
        "Erro ao criar função:",
        err
      );

      if (
        err.code === "23505"
      ) {
        return res
          .status(409)
          .json({
            error:
              "Esta função já existe nesta empresa.",
          });
      }

      return res
        .status(500)
        .json({
          error:
            "Erro ao cadastrar função.",
        });
    }
  };

/* =========================================================
   ALTERAR FUNÇÃO
========================================================= */

exports.alterar =
  async (req, res) => {
    try {

      const funcaoId =
        Number(
          req.params.id
        );

      const nome =
        String(
          req.body?.nome || ""
        ).trim();

      if (
        !Number.isInteger(
          funcaoId
        ) ||
        funcaoId <= 0
      ) {
        return res
          .status(400)
          .json({
            error:
              "ID da função inválido.",
          });
      }

      if (!nome) {
        return res
          .status(400)
          .json({
            error:
              "Nome da função é obrigatório.",
          });
      }

      if (
        nome.length > 150
      ) {
        return res
          .status(400)
          .json({
            error:
              "O nome da função deve possuir no máximo 150 caracteres.",
          });
      }

      const validacao =
        await validarEmpresaDaRequisicao(
          req,
          res
        );

      if (!validacao) {
        return;
      }

      const {
        empresaId,
      } = validacao;

      const nomeFinal =
        nome.toUpperCase();

      /* =====================================================
         VERIFICAR EXISTÊNCIA
      ===================================================== */

      const funcaoAtual =
        await pool.query(
          `
          SELECT
            id,
            empresa_id,
            nome

          FROM funcoes

          WHERE id = $1
            AND empresa_id = $2

          LIMIT 1
          `,
          [
            funcaoId,
            empresaId,
          ]
        );

      if (
        funcaoAtual.rows.length ===
        0
      ) {
        return res
          .status(404)
          .json({
            error:
              "Função não encontrada.",
          });
      }

      /* =====================================================
         VERIFICAR DUPLICIDADE
      ===================================================== */

      const duplicada =
        await pool.query(
          `
          SELECT id

          FROM funcoes

          WHERE empresa_id = $1

            AND LOWER(
                  TRIM(nome)
                ) =
                LOWER(
                  TRIM($2)
                )

            AND id <> $3

          LIMIT 1
          `,
          [
            empresaId,
            nomeFinal,
            funcaoId,
          ]
        );

      if (
        duplicada.rows.length >
        0
      ) {
        return res
          .status(409)
          .json({
            error:
              "Já existe outra função com este nome nesta empresa.",
          });
      }

      /* =====================================================
         ATUALIZAR FUNÇÃO
      ===================================================== */

      const { rows } =
        await pool.query(
          `
          UPDATE funcoes

          SET
            nome = $1,
            updated_at = NOW()

          WHERE id = $2
            AND empresa_id = $3

          RETURNING
            id,
            empresa_id,
            nome,
            created_at,
            updated_at
          `,
          [
            nomeFinal,
            funcaoId,
            empresaId,
          ]
        );

      /* =====================================================
         SINCRONIZAR FUNCIONÁRIOS

         Como funcionarios também possui a coluna
         "funcao", atualizamos o texto.

         Assim:
           funcao_id = 3
           funcao = RECEPCIONISTA
      ===================================================== */

      await pool.query(
        `
        UPDATE funcionarios

        SET
          funcao = $1,
          updated_at = NOW()

        WHERE funcao_id = $2
          AND empresa_id = $3
        `,
        [
          nomeFinal,
          funcaoId,
          empresaId,
        ]
      );

      return res.json({
        ok: true,

        message:
          "Função alterada com sucesso.",

        funcao:
          rows[0],
      });

    } catch (err) {
      console.error(
        "Erro ao alterar função:",
        err
      );

      if (
        err.code === "23505"
      ) {
        return res
          .status(409)
          .json({
            error:
              "Já existe uma função com este nome nesta empresa.",
          });
      }

      return res
        .status(500)
        .json({
          error:
            "Erro ao alterar função.",
        });
    }
  };

/* =========================================================
   EXCLUIR FUNÇÃO
========================================================= */

exports.excluir =
  async (req, res) => {
    try {

      const funcaoId =
        Number(
          req.params.id
        );

      if (
        !Number.isInteger(
          funcaoId
        ) ||
        funcaoId <= 0
      ) {
        return res
          .status(400)
          .json({
            error:
              "ID da função inválido.",
          });
      }

      const validacao =
        await validarEmpresaDaRequisicao(
          req,
          res
        );

      if (!validacao) {
        return;
      }

      const {
        empresaId,
      } = validacao;

      /* =====================================================
         VERIFICAR EXISTÊNCIA
      ===================================================== */

      const funcao =
        await pool.query(
          `
          SELECT
            id,
            nome

          FROM funcoes

          WHERE id = $1
            AND empresa_id = $2

          LIMIT 1
          `,
          [
            funcaoId,
            empresaId,
          ]
        );

      if (
        funcao.rows.length ===
        0
      ) {
        return res
          .status(404)
          .json({
            error:
              "Função não encontrada.",
          });
      }

      /* =====================================================
         VERIFICAR FUNCIONÁRIOS
      ===================================================== */

      const funcionarios =
        await pool.query(
          `
          SELECT
            COUNT(*)::integer
              AS total

          FROM funcionarios

          WHERE funcao_id = $1
            AND empresa_id = $2
          `,
          [
            funcaoId,
            empresaId,
          ]
        );

      const totalFuncionarios =
        Number(
          funcionarios
            .rows[0]
            ?.total
        ) || 0;

      if (
        totalFuncionarios > 0
      ) {
        return res
          .status(409)
          .json({
            error:
              `Não é possível excluir esta função. Existem ${totalFuncionarios} funcionário(s) utilizando ela.`,
          });
      }

      /* =====================================================
         EXCLUIR
      ===================================================== */

      await pool.query(
        `
        DELETE FROM funcoes

        WHERE id = $1
          AND empresa_id = $2
        `,
        [
          funcaoId,
          empresaId,
        ]
      );

      return res.json({
        ok: true,

        message:
          "Função excluída com sucesso.",
      });

    } catch (err) {
      console.error(
        "Erro ao excluir função:",
        err
      );

      return res
        .status(500)
        .json({
          error:
            "Erro ao excluir função.",
        });
    }
  };

/* =========================================================
   EXPORTS AUXILIARES
========================================================= */

exports.obterEmpresaIdDaRequisicao =
  obterEmpresaIdDaRequisicao;