const pool = require("../database/pool");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");

const {
  registrarLog,
} = require("../services/log.service");

/* =========================================================
   ROLES
========================================================= */

const ROLES = {
  SUPER_ADMIN: "super_admin",
  RH_EMPRESA: "rh_empresa",
  PONTO_EMPRESA: "ponto_empresa",
};

/* =========================================================
   GARANTIR TABELA EMPRESAS
========================================================= */

async function garantirTabelaEmpresas() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS empresas (
      id BIGSERIAL PRIMARY KEY,

      nome VARCHAR(150) NOT NULL,

      nome_fantasia VARCHAR(150),

      cor_primaria VARCHAR(30)
      DEFAULT '#0d6efd',

      cor_secundaria VARCHAR(30)
      DEFAULT '#084298',

      logo_arquivo TEXT,

      fundo_arquivo TEXT,

      ativo BOOLEAN
      NOT NULL
      DEFAULT true,

      created_at TIMESTAMP
      NOT NULL
      DEFAULT NOW(),

      updated_at TIMESTAMP
      NOT NULL
      DEFAULT NOW()
    );
  `);

  /* =======================================================
     GARANTIR COLUNAS
  ======================================================= */

  await pool.query(`
    ALTER TABLE empresas
    ADD COLUMN IF NOT EXISTS nome VARCHAR(150);
  `);

  await pool.query(`
    ALTER TABLE empresas
    ADD COLUMN IF NOT EXISTS nome_fantasia VARCHAR(150);
  `);

  await pool.query(`
    ALTER TABLE empresas
    ADD COLUMN IF NOT EXISTS cor_primaria VARCHAR(30)
    DEFAULT '#0d6efd';
  `);

  await pool.query(`
    ALTER TABLE empresas
    ADD COLUMN IF NOT EXISTS cor_secundaria VARCHAR(30)
    DEFAULT '#084298';
  `);

  await pool.query(`
    ALTER TABLE empresas
    ADD COLUMN IF NOT EXISTS logo_arquivo TEXT;
  `);

  await pool.query(`
    ALTER TABLE empresas
    ADD COLUMN IF NOT EXISTS fundo_arquivo TEXT;
  `);

  await pool.query(`
    ALTER TABLE empresas
    ADD COLUMN IF NOT EXISTS ativo BOOLEAN
    NOT NULL
    DEFAULT true;
  `);

  await pool.query(`
    ALTER TABLE empresas
    ADD COLUMN IF NOT EXISTS created_at TIMESTAMP
    NOT NULL
    DEFAULT NOW();
  `);

  await pool.query(`
    ALTER TABLE empresas
    ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP
    NOT NULL
    DEFAULT NOW();
  `);
}

/* =========================================================
   GARANTIR TABELA ADMINS
========================================================= */

async function garantirTabelaAdmins() {
  await garantirTabelaEmpresas();

  await pool.query(`
    CREATE TABLE IF NOT EXISTS admins (
      id BIGSERIAL PRIMARY KEY,

      username VARCHAR(100)
      NOT NULL
      UNIQUE,

      password_hash TEXT
      NOT NULL,

      role VARCHAR(30)
      NOT NULL
      DEFAULT 'rh_empresa',

      empresa_id BIGINT
      REFERENCES empresas(id)
      ON DELETE RESTRICT,

      ativo BOOLEAN
      NOT NULL
      DEFAULT true,

      sessao_duracao VARCHAR(20),

      created_at TIMESTAMP
      NOT NULL
      DEFAULT NOW()
    );
  `);

  /* =======================================================
     GARANTIR COLUNAS
  ======================================================= */

  await pool.query(`
    ALTER TABLE admins
    ADD COLUMN IF NOT EXISTS role VARCHAR(30)
    NOT NULL DEFAULT 'rh_empresa';
  `);

  await pool.query(`
    ALTER TABLE admins
    ADD COLUMN IF NOT EXISTS empresa_id BIGINT;
  `);

  await pool.query(`
    ALTER TABLE admins
    ADD COLUMN IF NOT EXISTS ativo BOOLEAN
    NOT NULL DEFAULT true;
  `);

  await pool.query(`
    ALTER TABLE admins
    ADD COLUMN IF NOT EXISTS created_at TIMESTAMP
    NOT NULL DEFAULT NOW();
  `);

  /* =======================================================
     DURAÇÃO DA SESSÃO
  ======================================================= */

  await pool.query(`
    ALTER TABLE admins
    ADD COLUMN IF NOT EXISTS sessao_duracao VARCHAR(20);
  `);

  /* =======================================================
     DEFINIR DURAÇÃO PADRÃO PARA USUÁRIOS ANTIGOS

     RH / SUPER ADMIN = 8 horas
     PONTO = 30 dias
  ======================================================= */

  await pool.query(`
    UPDATE admins
    SET sessao_duracao =
      CASE
        WHEN role = 'ponto_empresa' THEN '30d'
        ELSE '8h'
      END
    WHERE
      sessao_duracao IS NULL
      OR TRIM(sessao_duracao) = '';
  `);

  /* =======================================================
     MIGRAR ROLE ANTIGA
  ======================================================= */

  await pool.query(`
    UPDATE admins
    SET role = 'rh_empresa'
    WHERE role = 'admin_empresa';
  `);

  /* =======================================================
     GARANTIR FOREIGN KEY
  ======================================================= */

  await pool.query(`
    DO $$
    BEGIN

      IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conname = 'admins_empresa_id_fkey'
      ) THEN

        ALTER TABLE admins

        ADD CONSTRAINT admins_empresa_id_fkey

        FOREIGN KEY (empresa_id)

        REFERENCES empresas(id)

        ON DELETE RESTRICT;

      END IF;

    END $$;
  `);
}

/* =========================================================
   LOGIN
========================================================= */

async function login(req, res) {
  try {
    await garantirTabelaAdmins();

    const {
      username,
      password,
    } = req.body;

    /* =====================================================
       VALIDAR CAMPOS
    ===================================================== */

    if (
      !username ||
      !password
    ) {
      return res.status(400).json({
        error:
          "Usuário e senha são obrigatórios.",
      });
    }

    const usuarioDigitado =
      String(username).trim();

    /* =====================================================
       BUSCAR USUÁRIO + EMPRESA
    ===================================================== */

    const result =
      await pool.query(
        `
          SELECT

            a.id,

            a.username,

            a.password_hash,

            a.role,

            a.empresa_id,

            a.ativo,

            a.sessao_duracao,

            e.id
              AS empresa_id_real,

            e.nome
              AS empresa_nome,

            e.nome_fantasia
              AS empresa_nome_fantasia,

            e.ativo
              AS empresa_ativa,

            e.cor_primaria,

            e.cor_secundaria,

            e.logo_arquivo,

            e.fundo_arquivo

          FROM admins a

          LEFT JOIN empresas e
            ON e.id = a.empresa_id

          WHERE LOWER(a.username) =
                LOWER($1)

          LIMIT 1
        `,
        [
          usuarioDigitado,
        ]
      );

    /* =====================================================
       NÃO ENCONTRADO
    ===================================================== */

    if (
      result.rows.length === 0
    ) {
      return res.status(401).json({
        error:
          "Usuário ou senha inválidos.",
      });
    }

    const admin =
      result.rows[0];

    /* =====================================================
       DEBUG
    ===================================================== */

    console.log(
      "=========================================="
    );

    console.log(
      "🔐 LOGIN:",
      admin.username
    );

    console.log(
      "👤 ROLE:",
      admin.role
    );

    console.log(
      "🏢 EMPRESA ID:",
      admin.empresa_id
    );

    console.log(
      "🏢 EMPRESA:",
      admin.empresa_nome_fantasia ||
        admin.empresa_nome
    );

    console.log(
      "⏱ DURAÇÃO SESSÃO:",
      admin.sessao_duracao
    );

    console.log(
      "🖼 LOGO ARQUIVO:",
      admin.logo_arquivo
    );

    console.log(
      "🌄 FUNDO ARQUIVO:",
      admin.fundo_arquivo
    );

    console.log(
      "=========================================="
    );

    /* =====================================================
       USUÁRIO DESATIVADO
    ===================================================== */

    if (!admin.ativo) {
      return res.status(403).json({
        error:
          "Este usuário está desativado.",
      });
    }

    /* =====================================================
       VALIDAR ROLE
    ===================================================== */

    const rolesPermitidas = [
      ROLES.SUPER_ADMIN,
      ROLES.RH_EMPRESA,
      ROLES.PONTO_EMPRESA,
    ];

    if (
      !rolesPermitidas.includes(
        admin.role
      )
    ) {
      return res.status(403).json({
        error:
          "Tipo de usuário inválido.",
      });
    }

    /* =====================================================
       EMPRESA OBRIGATÓRIA
    ===================================================== */

    if (
      admin.role !==
        ROLES.SUPER_ADMIN &&
      !admin.empresa_id
    ) {
      return res.status(403).json({
        error:
          "Este usuário não está vinculado a uma empresa.",
      });
    }

    /* =====================================================
       EMPRESA PRECISA EXISTIR
    ===================================================== */

    if (
      admin.role !==
        ROLES.SUPER_ADMIN &&
      !admin.empresa_id_real
    ) {
      return res.status(403).json({
        error:
          "A empresa vinculada a este usuário não foi encontrada.",
      });
    }

    /* =====================================================
       EMPRESA ATIVA
    ===================================================== */

    if (
      admin.role !==
        ROLES.SUPER_ADMIN &&
      admin.empresa_ativa === false
    ) {
      return res.status(403).json({
        error:
          "Esta empresa está desativada.",
      });
    }

    /* =====================================================
       SENHA
    ===================================================== */

    const senhaCorreta =
      await bcrypt.compare(
        String(password),
        admin.password_hash
      );

    if (!senhaCorreta) {
      return res.status(401).json({
        error:
          "Usuário ou senha inválidos.",
      });
    }

    /* =====================================================
       JWT SECRET
    ===================================================== */

    if (
      !process.env.JWT_SECRET
    ) {
      console.error(
        "❌ JWT_SECRET não configurado."
      );

      return res.status(500).json({
        error:
          "JWT_SECRET não configurado.",
      });
    }

    /* =====================================================
       EMPRESA ID
    ===================================================== */

    const empresaId =
      admin.role ===
      ROLES.SUPER_ADMIN
        ? null
        : Number(
            admin.empresa_id
          );

    /* =====================================================
       DURAÇÕES PERMITIDAS
    ===================================================== */

    const duracoesPermitidas = [
      "4h",
      "8h",
      "12h",
      "1d",
      "7d",
      "15d",
      "30d",
      "60d",
      "90d",
    ];

    /* =====================================================
       DURAÇÃO PADRÃO

       RH = 8 horas
       PONTO = 30 dias
       SUPER ADMIN = 8 horas
    ===================================================== */

    const duracaoPadrao =
      admin.role ===
      ROLES.PONTO_EMPRESA
        ? "30d"
        : "8h";

    /* =====================================================
       DURAÇÃO REAL DA SESSÃO
    ===================================================== */

    const sessaoDuracao =
      duracoesPermitidas.includes(
        admin.sessao_duracao
      )
        ? admin.sessao_duracao
        : duracaoPadrao;

    /* =====================================================
       TOKEN
    ===================================================== */

    const token =
      jwt.sign(
        {
          sub:
            admin.id,

          username:
            admin.username,

          role:
            admin.role,

          empresa_id:
            empresaId,
        },

        process.env.JWT_SECRET,

        {
          expiresIn:
            sessaoDuracao,
        }
      );

    /* =====================================================
       REDIRECT
    ===================================================== */

    let redirect = "/";

    if (
      admin.role ===
      ROLES.SUPER_ADMIN
    ) {
      redirect =
        "/app/empresas";
    }

    if (
      admin.role ===
      ROLES.RH_EMPRESA
    ) {
      redirect =
        "/app/registrar-funcionario";
    }

    if (
      admin.role ===
      ROLES.PONTO_EMPRESA
    ) {
      redirect =
        "/ponto";
    }

    /* =====================================================
       NOME EMPRESA
    ===================================================== */

    const empresaNome =
      admin.empresa_nome_fantasia ||
      admin.empresa_nome ||
      null;

    /* =====================================================
       REGISTRAR LOG DE LOGIN

       SUPER ADMIN:
       empresa_id = NULL

       RH / PONTO:
       empresa_id = empresa do usuário
    ===================================================== */

    await registrarLog({
      req,

      empresa_id:
        empresaId,

      usuario_id:
        admin.id,

      username:
        admin.username,

      role:
        admin.role,

      tipo:
        "LOGIN",

      acao:
        "LOGIN_REALIZADO",

      descricao:
        admin.role ===
        ROLES.SUPER_ADMIN
          ? "Super Admin realizou login no sistema."
          : `${admin.username} realizou login no sistema.`,

      dados: {
        role:
          admin.role,

        empresa_id:
          empresaId,

        empresa_nome:
          empresaNome,

        sessao_duracao:
          sessaoDuracao,
      },
    });

    /* =====================================================
       OBJETO DA EMPRESA
    ===================================================== */

    let empresa = null;

    if (
      admin.role !==
      ROLES.SUPER_ADMIN
    ) {
      empresa = {
        id:
          empresaId,

        nome:
          empresaNome,

        nome_fantasia:
          admin.empresa_nome_fantasia ||
          empresaNome,

        razao_social:
          admin.empresa_nome ||
          empresaNome,

        cor_primaria:
          admin.cor_primaria ||
          "#0d6efd",

        cor_secundaria:
          admin.cor_secundaria ||
          "#084298",

        logo_arquivo:
          admin.logo_arquivo ||
          null,

        fundo_arquivo:
          admin.fundo_arquivo ||
          null,

        logo_url:
          admin.logo_arquivo
            ? `/api/empresas/${empresaId}/logo`
            : null,

        fundo_url:
          admin.fundo_arquivo
            ? `/api/empresas/${empresaId}/fundo`
            : null,

        dashboard_background_url:
          admin.fundo_arquivo
            ? `/api/empresas/${empresaId}/fundo`
            : null,
      };
    }

    /* =====================================================
       DEBUG DO OBJETO FINAL
    ===================================================== */

    console.log(
      "🏢 EMPRESA ENVIADA PARA O FRONT:",
      empresa
    );

    /* =====================================================
       RESPOSTA
    ===================================================== */

    return res.json({
      ok: true,

      token,

      redirect,

      usuario: {
        id:
          admin.id,

        username:
          admin.username,

        role:
          admin.role,

        empresa_id:
          empresaId,

        empresa_nome:
          empresaNome,

        sessao_duracao:
          sessaoDuracao,
      },

      empresa,
    });

  } catch (err) {
    console.error(
      "❌ Erro no login:",
      err
    );

    return res.status(500).json({
      error:
        "Erro interno no login.",
    });
  }
}

/* =========================================================
   CRIAR PRIMEIRO SUPER ADMIN
========================================================= */

async function criarPrimeiroSuperAdmin(
  req,
  res
) {
  try {
    await garantirTabelaAdmins();

    const {
      username,
      password,
    } = req.body;

    /* =====================================================
       CAMPOS
    ===================================================== */

    if (
      !username ||
      !password
    ) {
      return res.status(400).json({
        error:
          "Usuário e senha são obrigatórios.",
      });
    }

    const usuario =
      String(username).trim();

    const senha =
      String(password);

    /* =====================================================
       VALIDAÇÕES
    ===================================================== */

    if (
      usuario.length < 3
    ) {
      return res.status(400).json({
        error:
          "O usuário deve possuir pelo menos 3 caracteres.",
      });
    }

    if (
      senha.trim().length < 6
    ) {
      return res.status(400).json({
        error:
          "A senha deve possuir pelo menos 6 caracteres.",
      });
    }

    /* =====================================================
       VERIFICAR SUPER ADMIN
    ===================================================== */

    const superAdminExiste =
      await pool.query(`
        SELECT
          id,
          username

        FROM admins

        WHERE role = 'super_admin'

        LIMIT 1
      `);

    if (
      superAdminExiste.rows.length >
      0
    ) {
      return res.status(403).json({
        error:
          "O Super Admin já foi criado.",
      });
    }

    /* =====================================================
       USERNAME
    ===================================================== */

    const usernameExiste =
      await pool.query(
        `
          SELECT id

          FROM admins

          WHERE LOWER(username) =
                LOWER($1)

          LIMIT 1
        `,
        [
          usuario,
        ]
      );

    if (
      usernameExiste.rows.length >
      0
    ) {
      return res.status(409).json({
        error:
          "Este usuário já existe.",
      });
    }

    /* =====================================================
       HASH
    ===================================================== */

    const hash =
      await bcrypt.hash(
        senha,
        10
      );

    /* =====================================================
       INSERT

       Super Admin fica com 8 horas.
    ===================================================== */

    const { rows } =
      await pool.query(
        `
          INSERT INTO admins (
            username,
            password_hash,
            role,
            empresa_id,
            sessao_duracao,
            ativo
          )

          VALUES (
            $1,
            $2,
            'super_admin',
            NULL,
            '8h',
            true
          )

          RETURNING
            id,
            username,
            role,
            empresa_id,
            sessao_duracao,
            ativo,
            created_at
        `,
        [
          usuario,
          hash,
        ]
      );

    /* =====================================================
       REGISTRAR LOG
    ===================================================== */

    await registrarLog({
      req,

      empresa_id:
        null,

      usuario_id:
        rows[0].id,

      username:
        rows[0].username,

      role:
        ROLES.SUPER_ADMIN,

      tipo:
        "ADMINISTRACAO",

      acao:
        "SUPER_ADMIN_CRIADO",

      descricao:
        "Primeiro Super Admin criado no sistema.",

      dados: {
        admin_id:
          rows[0].id,

        username:
          rows[0].username,

        sessao_duracao:
          rows[0].sessao_duracao,
      },
    });

    return res
      .status(201)
      .json({
        ok: true,

        message:
          "Super Admin criado com sucesso.",

        usuario:
          rows[0],
      });

  } catch (err) {
    console.error(
      "❌ Erro ao criar Super Admin:",
      err
    );

    return res.status(500).json({
      error:
        "Erro ao criar Super Admin.",
    });
  }
}

/* =========================================================
   SUPER ADMIN CRIA LOGIN DA EMPRESA
========================================================= */

async function criarAdminEmpresa(
  req,
  res
) {
  try {
    await garantirTabelaAdmins();

    const {
      username,
      password,
      empresa_id,
      role,
      sessao_duracao,
    } = req.body;

    /* =====================================================
       CAMPOS
    ===================================================== */

    if (
      !username ||
      !password ||
      !empresa_id ||
      !role
    ) {
      return res.status(400).json({
        error:
          "Usuário, senha, empresa e tipo de acesso são obrigatórios.",
      });
    }

    /* =====================================================
       ROLE
    ===================================================== */

    const rolesEmpresa = [
      ROLES.RH_EMPRESA,
      ROLES.PONTO_EMPRESA,
    ];

    if (
      !rolesEmpresa.includes(
        role
      )
    ) {
      return res.status(400).json({
        error:
          "Tipo de acesso inválido. Use rh_empresa ou ponto_empresa.",
      });
    }

    /* =====================================================
       DURAÇÕES PERMITIDAS
    ===================================================== */

    const duracoesPermitidas = [
      "4h",
      "8h",
      "12h",
      "1d",
      "7d",
      "15d",
      "30d",
      "60d",
      "90d",
    ];

    /* =====================================================
       PADRÃO

       RH = 8 horas
       PONTO = 30 dias
    ===================================================== */

    const duracaoPadrao =
      role ===
      ROLES.PONTO_EMPRESA
        ? "30d"
        : "8h";

    const sessaoDuracao =
      sessao_duracao
        ? String(
            sessao_duracao
          ).trim()
        : duracaoPadrao;

    /* =====================================================
       VALIDAR DURAÇÃO
    ===================================================== */

    if (
      !duracoesPermitidas.includes(
        sessaoDuracao
      )
    ) {
      return res.status(400).json({
        error:
          "Duração de sessão inválida.",
      });
    }

    const usuario =
      String(username).trim();

    const senha =
      String(password);

    /* =====================================================
       USERNAME
    ===================================================== */

    if (
      usuario.length < 3
    ) {
      return res.status(400).json({
        error:
          "O usuário deve possuir pelo menos 3 caracteres.",
      });
    }

    /* =====================================================
       SENHA
    ===================================================== */

    if (
      senha.trim().length < 6
    ) {
      return res.status(400).json({
        error:
          "A senha deve possuir pelo menos 6 caracteres.",
      });
    }

    /* =====================================================
       EMPRESA ID
    ===================================================== */

    const empresaId =
      Number(
        empresa_id
      );

    if (
      !Number.isInteger(
        empresaId
      ) ||
      empresaId <= 0
    ) {
      return res.status(400).json({
        error:
          "Empresa inválida.",
      });
    }

    /* =====================================================
       EMPRESA
    ===================================================== */

    const empresaResult =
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
        [
          empresaId,
        ]
      );

    if (
      empresaResult.rows.length ===
      0
    ) {
      return res.status(404).json({
        error:
          "Empresa não encontrada.",
      });
    }

    const empresa =
      empresaResult.rows[0];

    if (!empresa.ativo) {
      return res.status(400).json({
        error:
          "Não é possível criar login para uma empresa desativada.",
      });
    }

    /* =====================================================
       USERNAME JÁ EXISTE
    ===================================================== */

    const usuarioExiste =
      await pool.query(
        `
          SELECT id

          FROM admins

          WHERE LOWER(username) =
                LOWER($1)

          LIMIT 1
        `,
        [
          usuario,
        ]
      );

    if (
      usuarioExiste.rows.length >
      0
    ) {
      return res.status(409).json({
        error:
          "Este usuário já existe.",
      });
    }

    /* =====================================================
       EMPRESA JÁ POSSUI ESSE LOGIN
    ===================================================== */

    const tipoExiste =
      await pool.query(
        `
          SELECT
            id,
            username

          FROM admins

          WHERE empresa_id = $1
            AND role = $2

          LIMIT 1
        `,
        [
          empresaId,
          role,
        ]
      );

    if (
      tipoExiste.rows.length >
      0
    ) {
      const nomeTipo =
        role ===
        ROLES.RH_EMPRESA
          ? "RH"
          : "Ponto";

      return res.status(409).json({
        error:
          `Esta empresa já possui um login de ${nomeTipo}.`,
      });
    }

    /* =====================================================
       HASH
    ===================================================== */

    const hash =
      await bcrypt.hash(
        senha,
        10
      );

    /* =====================================================
       CRIAR
    ===================================================== */

    const { rows } =
      await pool.query(
        `
          INSERT INTO admins (
            username,
            password_hash,
            role,
            empresa_id,
            sessao_duracao,
            ativo
          )

          VALUES (
            $1,
            $2,
            $3,
            $4,
            $5,
            true
          )

          RETURNING
            id,
            username,
            role,
            empresa_id,
            sessao_duracao,
            ativo,
            created_at
        `,
        [
          usuario,
          hash,
          role,
          empresaId,
          sessaoDuracao,
        ]
      );

    /* =====================================================
       TIPO
    ===================================================== */

    const nomeTipo =
      role ===
      ROLES.RH_EMPRESA
        ? "RH"
        : "Ponto";

    /* =====================================================
       REGISTRAR LOG DA CRIAÇÃO DO ACESSO
    ===================================================== */

    await registrarLog({
      req,

      empresa_id:
        empresaId,

      usuario_id:
        req.user?.id ||
        null,

      username:
        req.user?.username ||
        null,

      role:
        req.user?.role ||
        ROLES.SUPER_ADMIN,

      tipo:
        "ACESSO",

      acao:
        "ACESSO_EMPRESA_CRIADO",

      descricao:
        `Super Admin criou acesso de ${nomeTipo} para ${
          empresa.nome_fantasia ||
          empresa.nome
        }.`,

      dados: {
        admin_criado_id:
          rows[0].id,

        username_criado:
          rows[0].username,

        role_criada:
          rows[0].role,

        sessao_duracao:
          rows[0].sessao_duracao,

        empresa_id:
          empresaId,

        empresa_nome:
          empresa.nome_fantasia ||
          empresa.nome,

        criado_por_id:
          req.user?.id ||
          null,

        criado_por_username:
          req.user?.username ||
          null,
      },
    });

    /* =====================================================
       RESPOSTA
    ===================================================== */

    return res
      .status(201)
      .json({
        ok: true,

        message:
          `Login de ${nomeTipo} criado com sucesso.`,

        admin: {
          ...rows[0],

          empresa_nome:
            empresa.nome_fantasia ||
            empresa.nome,
        },
      });

  } catch (err) {
    console.error(
      "❌ Erro ao criar login da empresa:",
      err
    );

    return res.status(500).json({
      error:
        "Erro ao criar login da empresa.",
    });
  }
}

/* =========================================================
   BUSCAR ACESSOS DA EMPRESA
   EXCLUSIVO PARA SUPER ADMIN
========================================================= */

async function buscarAcessosEmpresa(req, res) {
  try {
    /* =========================================
       VALIDAR PERMISSÃO
    ========================================= */

    if (req.user?.role !== ROLES.SUPER_ADMIN) {
      return res.status(403).json({
        error: "Acesso permitido somente ao Super Admin.",
      });
    }

    await garantirTabelaAdmins();

    const empresaId = Number(req.params.empresa_id);

    /* =========================================
       VALIDAR EMPRESA
    ========================================= */

    if (
      !Number.isInteger(empresaId) ||
      empresaId <= 0
    ) {
      return res.status(400).json({
        error: "Empresa inválida.",
      });
    }

    const empresaResult = await pool.query(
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

    if (!empresaResult.rows.length) {
      return res.status(404).json({
        error: "Empresa não encontrada.",
      });
    }

    const empresa = empresaResult.rows[0];

    /* =========================================
       BUSCAR ACESSOS RH E PONTO

       IMPORTANTE:
       Não retornar password_hash.
    ========================================= */

    const { rows } = await pool.query(
      `
      SELECT
        id,
        username,
        role,
        empresa_id,
        ativo,
        sessao_duracao,
        created_at

      FROM admins

      WHERE empresa_id = $1

        AND role IN (
          'rh_empresa',
          'ponto_empresa'
        )

      ORDER BY role
      `,
      [empresaId]
    );

    const acessoRH =
      rows.find(
        (item) =>
          item.role === ROLES.RH_EMPRESA
      ) || null;

    const acessoPonto =
      rows.find(
        (item) =>
          item.role === ROLES.PONTO_EMPRESA
      ) || null;

    /* =========================================
       RESPOSTA
    ========================================= */

    res.set("Cache-Control", "no-store");

    return res.json({
      ok: true,

      empresa: {
        id: empresa.id,

        nome:
          empresa.nome_fantasia ||
          empresa.nome,

        ativo: empresa.ativo,
      },

      acessos: {
        rh_empresa: acessoRH,

        ponto_empresa: acessoPonto,
      },
    });

  } catch (err) {
    console.error(
      "❌ Erro ao buscar acessos da empresa:",
      err
    );

    return res.status(500).json({
      error:
        "Erro ao buscar acessos da empresa.",
    });
  }
}

/* =========================================================
   ATUALIZAR ACESSO DA EMPRESA

   PERMITE:
   - ALTERAR USERNAME
   - ALTERAR SENHA
   - ALTERAR DURAÇÃO DA SESSÃO

   EXCLUSIVO PARA SUPER ADMIN
========================================================= */

async function atualizarAcessoEmpresa(req, res) {
  try {
    /* =========================================
       VALIDAR PERMISSÃO
    ========================================= */

    if (req.user?.role !== ROLES.SUPER_ADMIN) {
      return res.status(403).json({
        error:
          "Acesso permitido somente ao Super Admin.",
      });
    }

    await garantirTabelaAdmins();

    /* =========================================
       RECEBER DADOS
    ========================================= */

    const empresaId =
      Number(req.params.empresa_id);

    const role =
      String(req.params.role || "").trim();

    const {
      username,
      password,
      sessao_duracao,
    } = req.body;

    /* =========================================
       VALIDAR EMPRESA
    ========================================= */

    if (
      !Number.isInteger(empresaId) ||
      empresaId <= 0
    ) {
      return res.status(400).json({
        error: "Empresa inválida.",
      });
    }

    /* =========================================
       VALIDAR TIPO DE ACESSO

       Nunca permitir alteração de Super Admin
       através desta função.
    ========================================= */

    const rolesPermitidas = [
      ROLES.RH_EMPRESA,
      ROLES.PONTO_EMPRESA,
    ];

    if (!rolesPermitidas.includes(role)) {
      return res.status(400).json({
        error: "Tipo de acesso inválido.",
      });
    }

    /* =========================================
       BUSCAR EMPRESA
    ========================================= */

    const empresaResult = await pool.query(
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

    if (!empresaResult.rows.length) {
      return res.status(404).json({
        error: "Empresa não encontrada.",
      });
    }

    const empresa = empresaResult.rows[0];

    /* =========================================
       BUSCAR ACESSO ATUAL
    ========================================= */

    const acessoResult = await pool.query(
      `
      SELECT
        id,
        username,
        role,
        empresa_id,
        ativo,
        sessao_duracao

      FROM admins

      WHERE empresa_id = $1
        AND role = $2

      LIMIT 1
      `,
      [
        empresaId,
        role,
      ]
    );

    if (!acessoResult.rows.length) {
      return res.status(404).json({
        error:
          "Esta empresa ainda não possui este tipo de acesso.",
      });
    }

    const acessoAtual =
      acessoResult.rows[0];

    /* =========================================
       NOVO USUÁRIO

       Se não informar, mantém o atual.
    ========================================= */

    const novoUsername =
      username !== undefined
        ? String(username).trim()
        : acessoAtual.username;

    if (
      novoUsername.length < 3 ||
      novoUsername.length > 100
    ) {
      return res.status(400).json({
        error:
          "O usuário deve possuir entre 3 e 100 caracteres.",
      });
    }

    /* =========================================
       NOVA SENHA

       Se estiver vazia, mantém a senha atual.
    ========================================= */

    const alterarSenha =
      password !== undefined &&
      password !== null &&
      password !== "";

    if (
      alterarSenha &&
      typeof password !== "string"
    ) {
      return res.status(400).json({
        error: "Senha inválida.",
      });
    }

    const novaSenha =
      alterarSenha
        ? password
        : null;

    if (
      alterarSenha &&
      novaSenha.trim().length < 6
    ) {
      return res.status(400).json({
        error:
          "A senha deve possuir pelo menos 6 caracteres.",
      });
    }

    if (
      alterarSenha &&
      Buffer.byteLength(novaSenha, "utf8") > 72
    ) {
      return res.status(400).json({
        error:
          "A senha excede o limite permitido pelo bcrypt.",
      });
    }

    /* =========================================
       DURAÇÕES PERMITIDAS
    ========================================= */

    const duracoesPermitidas = [
      "4h",
      "8h",
      "12h",
      "1d",
      "7d",
      "15d",
      "30d",
      "60d",
      "90d",
    ];

    const novaDuracao =
      sessao_duracao !== undefined
        ? String(sessao_duracao).trim()
        : acessoAtual.sessao_duracao ||
          (
            role === ROLES.PONTO_EMPRESA
              ? "30d"
              : "8h"
          );

    if (
      !duracoesPermitidas.includes(
        novaDuracao
      )
    ) {
      return res.status(400).json({
        error:
          "Duração de sessão inválida.",
      });
    }

    /* =========================================
       VERIFICAR USERNAME DUPLICADO

       Ignorar o próprio usuário.
    ========================================= */

    const duplicado = await pool.query(
      `
      SELECT id

      FROM admins

      WHERE LOWER(username) = LOWER($1)

        AND id <> $2

      LIMIT 1
      `,
      [
        novoUsername,
        acessoAtual.id,
      ]
    );

    if (duplicado.rows.length) {
      return res.status(409).json({
        error:
          "Este nome de usuário já está sendo utilizado.",
      });
    }

    /* =========================================
       GERAR HASH DA NOVA SENHA
    ========================================= */

    let novoHash = null;

    if (alterarSenha) {
      novoHash = await bcrypt.hash(
        novaSenha,
        10
      );
    }

    /* =========================================
       ATUALIZAR ACESSO

       COALESCE mantém a senha antiga
       quando nenhuma nova senha é informada.
    ========================================= */

    const { rows } = await pool.query(
      `
      UPDATE admins

      SET
        username = $1,

        password_hash =
          COALESCE($2, password_hash),

        sessao_duracao = $3

      WHERE id = $4

        AND empresa_id = $5

        AND role = $6

      RETURNING
        id,
        username,
        role,
        empresa_id,
        ativo,
        sessao_duracao,
        created_at
      `,
      [
        novoUsername,
        novoHash,
        novaDuracao,
        acessoAtual.id,
        empresaId,
        role,
      ]
    );

    if (!rows.length) {
      return res.status(404).json({
        error:
          "Não foi possível localizar o acesso para atualização.",
      });
    }

    const acessoAtualizado = rows[0];

    /* =========================================
       IDENTIFICAR TIPO DE ACESSO
    ========================================= */

    const nomeTipo =
      role === ROLES.RH_EMPRESA
        ? "RH"
        : "Ponto";

    /* =========================================
       IDENTIFICAR ALTERAÇÕES
    ========================================= */

    const alterouUsername =
      acessoAtual.username !==
      acessoAtualizado.username;

    const alterouDuracao =
      acessoAtual.sessao_duracao !==
      acessoAtualizado.sessao_duracao;

    /* =========================================
       REGISTRAR LOG

       Nunca registrar a senha ou seu hash.
    ========================================= */

    try {
      await registrarLog({
        req,

        empresa_id: empresaId,

        usuario_id:
          req.user?.id ||
          req.user?.sub ||
          null,

        username:
          req.user?.username ||
          null,

        role: ROLES.SUPER_ADMIN,

        tipo: "ACESSO",

        acao:
          "ACESSO_EMPRESA_ATUALIZADO",

        descricao:
          `Super Admin atualizou o acesso de ${nomeTipo} da empresa ${
            empresa.nome_fantasia ||
            empresa.nome
          }.`,

        dados: {
          admin_atualizado_id:
            acessoAtualizado.id,

          empresa_id:
            empresaId,

          empresa_nome:
            empresa.nome_fantasia ||
            empresa.nome,

          tipo_acesso: role,

          username_anterior:
            acessoAtual.username,

          username_atual:
            acessoAtualizado.username,

          username_alterado:
            alterouUsername,

          senha_alterada:
            alterarSenha,

          sessao_anterior:
            acessoAtual.sessao_duracao,

          sessao_atual:
            acessoAtualizado.sessao_duracao,

          sessao_alterada:
            alterouDuracao,

          alterado_por_id:
            req.user?.id ||
            req.user?.sub ||
            null,

          alterado_por_username:
            req.user?.username ||
            null,
        },
      });

    } catch (logError) {
      console.error(
        "❌ Erro ao registrar log da atualização:",
        logError
      );
    }

    /* =========================================
       RESPOSTA
    ========================================= */

    res.set("Cache-Control", "no-store");

    return res.json({
      ok: true,

      message:
        `Acesso de ${nomeTipo} atualizado com sucesso.`,

      admin: acessoAtualizado,

      alteracoes: {
        username: alterouUsername,

        senha: alterarSenha,

        sessao_duracao:
          alterouDuracao,
      },
    });

  } catch (err) {
    console.error(
      "❌ Erro ao atualizar acesso da empresa:",
      err
    );

    if (err.code === "23505") {
      return res.status(409).json({
        error:
          "Este nome de usuário já está sendo utilizado.",
      });
    }

    return res.status(500).json({
      error:
        "Erro ao atualizar acesso da empresa.",
    });
  }
}

/* =========================================================
   EXPORTS
========================================================= */

module.exports = {
  login,
  criarPrimeiroSuperAdmin,
  criarAdminEmpresa,
  buscarAcessosEmpresa,
  atualizarAcessoEmpresa,
};