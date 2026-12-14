const pool = require("../database/pool");
const fs = require("fs");
const path = require("path");

/* =========================================================
   PASTA DE UPLOADS
========================================================= */

const PASTA_UPLOADS = path.resolve(
  process.env.UPLOADS_DIR ||
  path.join(__dirname, "../../uploads")
);

/* =========================================================
   OBTER EMPRESA DA REQUISIÇÃO
========================================================= */

function obterEmpresaIdDaRequisicao(req) {
  const role = String(req.user?.role || "")
    .trim()
    .toLowerCase();

  if (
    role === "rh_empresa" ||
    role === "admin_empresa" ||
    role === "ponto_empresa"
  ) {
    const empresaId = Number(req.user?.empresa_id);

    if (Number.isInteger(empresaId) && empresaId > 0) {
      return empresaId;
    }

    return null;
  }

  if (role === "super_admin") {
    const empresaId = Number(
      req.body?.empresa_id || req.query?.empresa_id
    );

    if (Number.isInteger(empresaId) && empresaId > 0) {
      return empresaId;
    }

    return null;
  }

  return null;
}

/* =========================================================
   CONVERTER DATA BR -> ISO
========================================================= */

function converterDataBRparaISO(data) {
  if (!data) {
    return null;
  }

  const valor = String(data).trim();

  if (/^\d{2}\/\d{2}\/\d{4}$/.test(valor)) {
    const [dia, mes, ano] = valor.split("/");

    return `${ano}-${mes}-${dia}`;
  }

  if (/^\d{4}-\d{2}-\d{2}$/.test(valor)) {
    return valor;
  }

  return null;
}

/* =========================================================
   VERIFICAR EMPRESA
========================================================= */

async function buscarEmpresa(empresaId) {
  const { rows } = await pool.query(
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
   VERIFICAR FUNCIONÁRIO DA EMPRESA
========================================================= */

async function buscarFuncionarioDaEmpresa(
  funcionarioId,
  empresaId,
  somenteAtivo = false
) {
  let query = `
    SELECT
      id,
      empresa_id,
      nome,
      cpf,
      ativo

    FROM funcionarios

    WHERE id = $1
      AND empresa_id = $2
  `;

  if (somenteAtivo) {
    query += `
      AND ativo = true
    `;
  }

  query += `
    LIMIT 1
  `;

  const { rows } = await pool.query(
    query,
    [funcionarioId, empresaId]
  );

  return rows[0] || null;
}

/* =========================================================
   REMOVER ARQUIVO FÍSICO
========================================================= */

function removerArquivoFisico(arquivo) {
  if (!arquivo) {
    return;
  }

  const nomeSeguro = path.basename(arquivo);

  const caminho = path.join(
    PASTA_UPLOADS,
    nomeSeguro
  );

  if (!fs.existsSync(caminho)) {
    return;
  }

  try {
    fs.unlinkSync(caminho);

  } catch (error) {
    console.error(
      "Erro ao excluir arquivo físico:",
      error
    );
  }
}

/* =========================================================
   SALVAR ATESTADO
========================================================= */

async function salvarAtestado(req, res) {
  let arquivoRecebido = null;

  try {

    const {
      funcionario_id,
      data_inicio,
      data_fim,
      repor_horas,
    } = req.body;

    /* EMPRESA */

    const empresaId =
      obterEmpresaIdDaRequisicao(req);

    if (!empresaId) {
      if (req.file?.filename) {
        removerArquivoFisico(req.file.filename);
      }

      return res.status(400).json({
        error: "Empresa não informada.",
      });
    }

    /* FUNCIONÁRIO */

    const funcionarioId =
      Number(funcionario_id);

    if (
      !Number.isInteger(funcionarioId) ||
      funcionarioId <= 0
    ) {
      if (req.file?.filename) {
        removerArquivoFisico(req.file.filename);
      }

      return res.status(400).json({
        error: "Funcionário inválido.",
      });
    }

    /* DATAS */

    const dataInicioISO =
      converterDataBRparaISO(data_inicio);

    const dataFimISO =
      converterDataBRparaISO(data_fim);

    if (!dataInicioISO || !dataFimISO) {
      if (req.file?.filename) {
        removerArquivoFisico(req.file.filename);
      }

      return res.status(400).json({
        error: "Data de início ou data de fim inválida.",
      });
    }

    if (dataInicioISO > dataFimISO) {
      if (req.file?.filename) {
        removerArquivoFisico(req.file.filename);
      }

      return res.status(400).json({
        error:
          "A data de início não pode ser maior que a data de fim.",
      });
    }

    /* VERIFICAR EMPRESA */

    const empresa =
      await buscarEmpresa(empresaId);

    if (!empresa) {
      if (req.file?.filename) {
        removerArquivoFisico(req.file.filename);
      }

      return res.status(404).json({
        error: "Empresa não encontrada.",
      });
    }

    if (!empresa.ativo) {
      if (req.file?.filename) {
        removerArquivoFisico(req.file.filename);
      }

      return res.status(403).json({
        error: "Empresa desativada.",
      });
    }

    /* VERIFICAR FUNCIONÁRIO */

    const funcionario =
      await buscarFuncionarioDaEmpresa(
        funcionarioId,
        empresaId,
        true
      );

    if (!funcionario) {
      if (req.file?.filename) {
        removerArquivoFisico(req.file.filename);
      }

      return res.status(404).json({
        error: "Funcionário não encontrado nesta empresa.",
      });
    }

    /* ARQUIVO */

    if (!req.file) {
      return res.status(400).json({
        error: "Arquivo PDF é obrigatório.",
      });
    }

    arquivoRecebido =
      path.basename(req.file.filename);

    const caminhoArquivo = path.join(
      PASTA_UPLOADS,
      arquivoRecebido
    );

    if (!fs.existsSync(caminhoArquivo)) {
      return res.status(500).json({
        error: "Arquivo não foi salvo fisicamente.",
      });
    }

    /* REPOR HORAS */

    const reporHoras =
      repor_horas === true ||
      repor_horas === "true" ||
      repor_horas === 1 ||
      repor_horas === "1";

    /* SALVAR NO BANCO */

    const { rows } = await pool.query(
      `
      INSERT INTO atestados (
        empresa_id,
        funcionario_id,
        data_inicio,
        data_fim,
        arquivo,
        repor_horas
      )

      VALUES (
        $1,
        $2,
        $3,
        $4,
        $5,
        $6
      )

      RETURNING
        id,
        empresa_id,
        funcionario_id,
        data_inicio,
        data_fim,
        arquivo,
        repor_horas,
        created_at
      `,
      [
        empresaId,
        funcionarioId,
        dataInicioISO,
        dataFimISO,
        arquivoRecebido,
        reporHoras,
      ]
    );

    const atestado = rows[0];

    return res.status(201).json({
      ok: true,

      message: "Atestado salvo com sucesso.",

      atestado,

      url: `/api/atestado/${atestado.id}/arquivo`,
    });

  } catch (error) {
    console.error(
      "🔥 ERRO AO SALVAR ATESTADO:",
      error
    );

    if (arquivoRecebido) {
      removerArquivoFisico(arquivoRecebido);
    }

    return res.status(500).json({
      error: "Erro ao salvar atestado.",
    });
  }
}

/* =========================================================
   REMOVER ATESTADO
========================================================= */

async function removerAtestado(req, res) {
  try {

    const {
      funcionario_id,
      data,
    } = req.body;

    /* EMPRESA */

    const empresaId =
      obterEmpresaIdDaRequisicao(req);

    if (!empresaId) {
      return res.status(400).json({
        error: "Empresa não informada.",
      });
    }

    /* FUNCIONÁRIO */

    const funcionarioId =
      Number(funcionario_id);

    if (
      !Number.isInteger(funcionarioId) ||
      funcionarioId <= 0
    ) {
      return res.status(400).json({
        error: "Funcionário inválido.",
      });
    }

    /* DATA */

    const dataISO =
      converterDataBRparaISO(data);

    if (!dataISO) {
      return res.status(400).json({
        error: "Data inválida.",
      });
    }

    /* VERIFICAR EMPRESA */

    const empresa =
      await buscarEmpresa(empresaId);

    if (!empresa) {
      return res.status(404).json({
        error: "Empresa não encontrada.",
      });
    }

    if (!empresa.ativo) {
      return res.status(403).json({
        error: "Empresa desativada.",
      });
    }

    /* VERIFICAR FUNCIONÁRIO */

    const funcionario =
      await buscarFuncionarioDaEmpresa(
        funcionarioId,
        empresaId,
        false
      );

    if (!funcionario) {
      return res.status(404).json({
        error: "Funcionário não encontrado nesta empresa.",
      });
    }

    /* BUSCAR ATESTADO */

    const { rows } = await pool.query(
      `
      SELECT
        id,
        empresa_id,
        funcionario_id,
        arquivo

      FROM atestados

      WHERE empresa_id = $1
        AND funcionario_id = $2

        AND $3::date
          BETWEEN data_inicio
          AND data_fim

      ORDER BY id DESC

      LIMIT 1
      `,
      [
        empresaId,
        funcionarioId,
        dataISO,
      ]
    );

    if (rows.length === 0) {
      return res.status(404).json({
        error: "Atestado não encontrado para esta data.",
      });
    }

    const atestado = rows[0];

    /* DELETE PROTEGIDO POR EMPRESA */

    const resultadoDelete = await pool.query(
      `
      DELETE FROM atestados

      WHERE id = $1
        AND empresa_id = $2
        AND funcionario_id = $3
      `,
      [
        atestado.id,
        empresaId,
        funcionarioId,
      ]
    );

    if (resultadoDelete.rowCount === 0) {
      return res.status(404).json({
        error: "Atestado não encontrado.",
      });
    }

    /* REMOVER ARQUIVO */

    removerArquivoFisico(atestado.arquivo);

    return res.json({
      ok: true,

      empresa_id: empresaId,

      funcionario_id: funcionarioId,

      message: "Atestado removido com sucesso.",
    });

  } catch (error) {
    console.error(
      "🔥 ERRO AO REMOVER ATESTADO:",
      error
    );

    return res.status(500).json({
      error: "Erro ao remover atestado.",
    });
  }
}

/* =========================================================
   VISUALIZAR ATESTADO
========================================================= */

async function visualizarAtestado(req, res) {
  try {

    const atestadoId =
      Number(req.params.id);

    if (
      !Number.isInteger(atestadoId) ||
      atestadoId <= 0
    ) {
      return res.status(400).json({
        error: "ID do atestado inválido.",
      });
    }

    /* EMPRESA */

    const empresaId =
      obterEmpresaIdDaRequisicao(req);

    if (
      !Number.isInteger(Number(empresaId)) ||
      Number(empresaId) <= 0
    ) {
      return res.status(400).json({
        error: "Empresa não informada.",
      });
    }

    /* BUSCAR ATESTADO */

    const resultado = await pool.query(
      `
      SELECT
        id,
        empresa_id,
        funcionario_id,
        data_inicio,
        data_fim,
        arquivo,
        repor_horas,
        created_at

      FROM atestados

      WHERE id = $1
        AND empresa_id = $2

      LIMIT 1
      `,
      [
        atestadoId,
        Number(empresaId),
      ]
    );

    if (resultado.rows.length === 0) {
      return res.status(404).json({
        error: "Atestado não encontrado.",
      });
    }

    const atestado = resultado.rows[0];

    if (!atestado.arquivo) {
      return res.status(404).json({
        error: "Arquivo do atestado não encontrado.",
      });
    }

    /* CAMINHO DO ARQUIVO */

    const arquivoBanco =
      String(atestado.arquivo)
        .trim()
        .replace(/\\/g, "/");

    const nomeArquivo =
      path.basename(arquivoBanco);

    const candidatos = [
  path.resolve(PASTA_UPLOADS, nomeArquivo),
  path.resolve(PASTA_UPLOADS, "atestados", nomeArquivo),
];

    let caminhoArquivo = null;

    for (const candidato of candidatos) {
      if (fs.existsSync(candidato)) {
        caminhoArquivo = candidato;
        break;
      }
    }

    /* VERIFICAR ARQUIVO */

    if (!caminhoArquivo) {
      return res.status(404).json({
        error:
          "Arquivo PDF do atestado não foi encontrado no servidor.",
      });
    }

    const stats =
      fs.statSync(caminhoArquivo);

    if (!stats.isFile()) {
      return res.status(404).json({
        error: "Arquivo PDF do atestado não foi encontrado.",
      });
    }

    /* ENVIAR PDF */

    return res.sendFile(
      caminhoArquivo,
      {
        headers: {
          "Content-Type":
            "application/pdf",

          "Content-Disposition":
            `inline; filename="${nomeArquivo}"`,

          "Cache-Control":
            "no-store",
        },
      },
      (erro) => {
        if (erro) {
          console.error(
            "❌ Erro ao enviar PDF do atestado:",
            erro
          );

          if (!res.headersSent) {
            return res.status(500).json({
              error: "Erro ao abrir o arquivo do atestado.",
            });
          }
        }
      }
    );

  } catch (error) {
    console.error(
      "❌ ERRO AO VISUALIZAR ATESTADO:",
      error
    );

    if (!res.headersSent) {
      return res.status(500).json({
        error: "Erro ao visualizar atestado.",
      });
    }
  }
}

/* =========================================================
   EXPORTS
========================================================= */

module.exports = {
  salvarAtestado,
  removerAtestado,
  visualizarAtestado,
};