const pool = require("../database/pool");

const crypto = require("node:crypto");


/* =========================================================
   CONFIGURAÇÃO DOS TERMINAIS AUTORIZADOS
========================================================= */

function obterTerminais() {

  const configuracao =
    process.env.DEK_FACE_SYNC_TERMINALS_JSON;

  if (!configuracao) {

    throw new Error(
      "Terminais de sincronização não configurados."
    );
  }

  return JSON.parse(configuracao);
}


/* =========================================================
   AUTENTICAR TERMINAL

   A empresa é definida pela configuração do servidor.

   Nunca confiamos em empresa_id enviado pelo notebook.
========================================================= */

function autenticarTerminal(req) {

  const terminalId = String(
    req.get("X-DEK-Terminal-Id") || ""
  ).trim();

  const token = String(
    req.get("X-DEK-Face-Sync-Token") || ""
  ).trim();


  if (

    !/^[a-zA-Z0-9_-]{1,100}$/.test(terminalId) ||

    !/^[a-fA-F0-9]{64}$/.test(token)

  ) {

    return null;
  }


  const terminais = obterTerminais();


  if (
    !Object.prototype.hasOwnProperty.call(
      terminais,
      terminalId
    )
  ) {

    return null;
  }


  const terminal = terminais[terminalId];


  if (!terminal || terminal.ativo !== true) {

    return null;
  }


  const empresaId =
    Number(terminal.empresa_id);


  if (

    !Number.isSafeInteger(empresaId) ||

    empresaId <= 0

  ) {

    return null;
  }


  const hashConfigurado = String(
    terminal.token_sha256 || ""
  );


  if (
    !/^[a-fA-F0-9]{64}$/.test(hashConfigurado)
  ) {

    return null;
  }


  /* =======================================================
     COMPARAR CREDENCIAL COM SEGURANÇA
  ======================================================= */

  const hashRecebido = crypto
    .createHash("sha256")
    .update(token, "utf8")
    .digest();


  const hashEsperado = Buffer.from(
    hashConfigurado,
    "hex"
  );


  const autorizado =
    crypto.timingSafeEqual(
      hashRecebido,
      hashEsperado
    );


  if (!autorizado) {

    return null;
  }


  return {

    terminal_id: terminalId,

    empresa_id: empresaId,
  };
}


/* =========================================================
   VALIDAR EMBEDDING FACIAL

   O modelo utilizado possui 128 dimensões.
========================================================= */

function validarEmbedding(embedding) {

  if (

    !Array.isArray(embedding) ||

    embedding.length !== 128

  ) {

    throw new Error(
      "Embedding facial com formato inválido."
    );
  }


  return embedding.map(valor => {

    if (

      typeof valor !== "number" &&

      (
        typeof valor !== "string" ||
        valor.trim() === ""
      )

    ) {

      throw new Error(
        "Embedding facial com valor inválido."
      );
    }


    const numero = Number(valor);


    if (!Number.isFinite(numero)) {

      throw new Error(
        "Embedding facial com valor não finito."
      );
    }


    return numero;
  });
}


/* =========================================================
   GERAR VERSÃO DO CACHE FACIAL

   Permite identificar alterações nos rostos
   sem precisar substituir o SQLite sempre.
========================================================= */

function gerarVersaoCache({

  empresa_id,

  empresa_ativa,

  faces,

}) {

  return crypto

    .createHash("sha256")

    .update(
      JSON.stringify({
        empresa_id,
        empresa_ativa,
        faces,
      }),
      "utf8"
    )

    .digest("hex");
}


/* =========================================================
   SINCRONIZAR ROSTOS DO TERMINAL

   GET /api/terminal/faces
========================================================= */

exports.sincronizarFaces = async (req, res) => {

  /* =======================================================
     NÃO PERMITIR CACHE HTTP DOS DADOS BIOMÉTRICOS
  ======================================================= */

  res.set({

    "Cache-Control":
      "private, no-store, max-age=0",

    "Pragma":
      "no-cache",

    "Expires":
      "0",
  });


  try {

    /* =====================================================
       AUTENTICAR TERMINAL
    ===================================================== */

    const terminal =
      autenticarTerminal(req);


    if (!terminal) {

      return res.status(401).json({

        ok: false,

        error:
          "Terminal não autorizado.",
      });
    }


    const empresaId =
      terminal.empresa_id;


    /* =====================================================
       CONSULTAR SOMENTE A EMPRESA DO TERMINAL

       - Empresa ativa.
       - Funcionários ativos.
       - Embeddings cadastrados.
       - Nenhuma informação de outras empresas.
    ===================================================== */

    const { rows } = await pool.query(

      `
      SELECT

        e.id AS empresa_id,

        e.ativo AS empresa_ativa,

        fe.id AS foto_id,

        fe.funcionario_id,

        fe.embedding,

        f.nome

      FROM empresas e

      LEFT JOIN funcionarios f

        ON f.empresa_id = e.id

        AND f.ativo = TRUE

        AND e.ativo = TRUE

      LEFT JOIN face_embeddings fe

        ON fe.funcionario_id = f.id

        AND fe.embedding IS NOT NULL

      WHERE e.id = $1

      ORDER BY

        fe.funcionario_id ASC,

        fe.id ASC
      `,

      [empresaId]
    );


    /* =====================================================
       EMPRESA NÃO ENCONTRADA
    ===================================================== */

    if (!rows.length) {

      return res.status(403).json({

        ok: false,

        error:
          "Empresa do terminal não encontrada.",
      });
    }


    const empresaAtiva =
      rows[0].empresa_ativa === true;


    /* =====================================================
       PREPARAR ROSTOS
    ===================================================== */

    const faces = [];


    if (empresaAtiva) {

      for (const row of rows) {

        if (row.foto_id == null) {

          continue;
        }


        const funcionarioId =
          Number(row.funcionario_id);

        const fotoId =
          Number(row.foto_id);


        if (

          !Number.isSafeInteger(funcionarioId) ||

          funcionarioId <= 0 ||

          !Number.isSafeInteger(fotoId) ||

          fotoId <= 0

        ) {

          throw new Error(
            "Identificador facial inválido."
          );
        }


        faces.push({

          foto_id:
            fotoId,

          empresa_id:
            empresaId,

          funcionario_id:
            funcionarioId,

          nome:
            String(
              row.nome || "Funcionário"
            ),

          embedding:
            validarEmbedding(
              row.embedding
            ),

          ativo:
            true,
        });
      }
    }


    /* =====================================================
       CONTAR FUNCIONÁRIOS
    ===================================================== */

    const funcionarios = new Set(

      faces.map(
        face => face.funcionario_id
      )

    );


    /* =====================================================
       GERAR VERSÃO DO CACHE
    ===================================================== */

    const versao = gerarVersaoCache({

      empresa_id:
        empresaId,

      empresa_ativa:
        empresaAtiva,

      faces,
    });


    /* =====================================================
       CONFERIR VERSÃO EXISTENTE NO NOTEBOOK
    ===================================================== */

    const versaoLocal = String(

      req.get("X-DEK-Face-Version") || ""

    ).trim();


    /* =====================================================
       CACHE NÃO FOI ALTERADO

       Não envia novamente todos os embeddings.
    ===================================================== */

    if (versaoLocal === versao) {

      return res.json({

        ok: true,

        alterado: false,

        terminal_id:
          terminal.terminal_id,

        empresa_id:
          empresaId,

        empresa_ativa:
          empresaAtiva,

        versao,

        total_faces:
          faces.length,

        total_funcionarios:
          funcionarios.size,

        consultado_em:
          new Date().toISOString(),
      });
    }


    /* =====================================================
       CACHE NOVO OU ALTERADO

       O notebook receberá uma cópia completa
       dos embeddings autorizados.
    ===================================================== */

    console.log(

      "Sincronização facial autorizada:",

      {
        terminal_id:
          terminal.terminal_id,

        empresa_id:
          empresaId,

        total_faces:
          faces.length,

        total_funcionarios:
          funcionarios.size,
      }
    );


    return res.json({

      ok: true,

      alterado: true,

      terminal_id:
        terminal.terminal_id,

      empresa_id:
        empresaId,

      empresa_ativa:
        empresaAtiva,

      versao,

      total_faces:
        faces.length,

      total_funcionarios:
        funcionarios.size,

      consultado_em:
        new Date().toISOString(),

      faces,
    });


  } catch (error) {

    console.error(

      "Erro na sincronização facial:",

      error.message
    );


    return res.status(500).json({

      ok: false,

      error:
        "Não foi possível sincronizar os rostos.",
    });
  }
};