const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

const pool = require("./pool");


/* =========================================================
   PASTA DAS MIGRACOES
========================================================= */

const MIGRATIONS_DIR = path.join(
  __dirname,
  "migrations"
);


/* =========================================================
   CARREGAR ARQUIVOS SQL
========================================================= */

function carregarMigracoes() {

  if (!fs.existsSync(MIGRATIONS_DIR)) {

    throw new Error(
      "Pasta de migracoes nao encontrada."
    );
  }

  const arquivos = fs
    .readdirSync(MIGRATIONS_DIR)
    .filter(arquivo =>
      /^\d{3}_[a-z0-9_]+\.sql$/.test(arquivo)
    )
    .sort();


  if (arquivos.length === 0) {

    throw new Error(
      "Nenhuma migracao SQL encontrada."
    );
  }


  const numeros = new Set();


  return arquivos.map(arquivo => {

    const numero = arquivo.slice(0, 3);

    if (numeros.has(numero)) {

      throw new Error(
        `Numero de migracao duplicado: ${numero}`
      );
    }

    numeros.add(numero);


    const caminho = path.join(
      MIGRATIONS_DIR,
      arquivo
    );


    const sql = fs
      .readFileSync(caminho, "utf8")
      .replace(/\r\n/g, "\n");


    if (!sql.trim()) {

      throw new Error(
        `Migracao vazia: ${arquivo}`
      );
    }


    const checksum = crypto
      .createHash("sha256")
      .update(sql, "utf8")
      .digest("hex");


    return {

      arquivo,

      sql,

      checksum,
    };
  });
}


/* =========================================================
   EXECUTAR MIGRACOES DO BANCO
========================================================= */

async function executarMigracoes() {

  const migracoes = carregarMigracoes();

  const client = await pool.connect();

  let descartarConexao = false;


  try {

    console.log(
      "=========================================="
    );

    console.log(
      "INICIANDO MIGRACOES DO POSTGRESQL"
    );

    console.log(
      "=========================================="
    );


    /* =====================================================
       INICIAR TRANSACAO
    ===================================================== */

    await client.query("BEGIN");


    /* =====================================================
       BLOQUEIO DE MIGRACOES SIMULTANEAS

       Evita que dois servidores executem as mesmas
       migracoes ao mesmo tempo.
    ===================================================== */

    await client.query(`
      SELECT pg_advisory_xact_lock(
        2026,
        1201
      )
    `);


    await client.query(`
      SET LOCAL search_path TO public
    `);


    /* =====================================================
       TABELA DE CONTROLE DAS MIGRACOES
    ===================================================== */

    await client.query(`
      CREATE TABLE IF NOT EXISTS
      public.schema_migrations (

        id BIGSERIAL PRIMARY KEY,

        version VARCHAR(255)
          NOT NULL UNIQUE,

        checksum VARCHAR(64)
          NOT NULL,

        applied_at TIMESTAMPTZ
          NOT NULL DEFAULT NOW()

      )
    `);


    /* =====================================================
       CONSULTAR MIGRACOES JA EXECUTADAS
    ===================================================== */

    const resultado = await client.query(`
      SELECT
        version,
        checksum
      FROM public.schema_migrations
      ORDER BY version ASC
    `);


    const executadas = new Map(

      resultado.rows.map(item => [

        item.version,

        item.checksum,
      ])
    );


    /* =====================================================
       VALIDAR HISTORICO DAS MIGRACOES

       Impede que arquivos antigos sejam modificados
       ou removidos depois de executados.
    ===================================================== */

    const arquivosLocais = new Map(

      migracoes.map(item => [

        item.arquivo,

        item.checksum,
      ])
    );


    for (const [arquivo, checksum] of executadas) {

      if (!arquivosLocais.has(arquivo)) {

        throw new Error(
          `Migracao executada nao encontrada: ${arquivo}`
        );
      }


      if (arquivosLocais.get(arquivo) !== checksum) {

        throw new Error(
          `Migracao antiga foi modificada: ${arquivo}`
        );
      }
    }


    /* =====================================================
       VALIDAR ORDEM DO HISTORICO
    ===================================================== */

    let encontrouPendente = false;


    for (const migracao of migracoes) {

      if (!executadas.has(migracao.arquivo)) {

        encontrouPendente = true;

      } else if (encontrouPendente) {

        throw new Error(
          "Existe uma migracao pendente anterior " +
          `a uma migracao executada: ${migracao.arquivo}`
        );
      }
    }


    /* =====================================================
       EXECUTAR MIGRACOES PENDENTES
    ===================================================== */

    let totalExecutadas = 0;

    let totalIgnoradas = 0;


    for (const migracao of migracoes) {

      if (executadas.has(migracao.arquivo)) {

        console.log(
          `Ja executada: ${migracao.arquivo}`
        );

        totalIgnoradas++;

        continue;
      }


      console.log(
        `Executando: ${migracao.arquivo}`
      );


      await client.query(
        migracao.sql
      );


      /* ===================================================
         REGISTRAR MIGRACAO
      =================================================== */

      await client.query(

        `
        INSERT INTO public.schema_migrations (

          version,

          checksum

        )

        VALUES ($1, $2)
        `,

        [
          migracao.arquivo,
          migracao.checksum,
        ]
      );


      totalExecutadas++;
    }


    /* =====================================================
       CONFIRMAR ALTERACOES
    ===================================================== */

    await client.query("COMMIT");


    console.log(
      "=========================================="
    );

    console.log(
      "MIGRACOES CONCLUIDAS COM SUCESSO"
    );

    console.log(
      "Novas migracoes:",
      totalExecutadas
    );

    console.log(
      "Migracoes anteriores:",
      totalIgnoradas
    );

    console.log(
      "=========================================="
    );


    return {

      ok: true,

      executadas: totalExecutadas,

      ignoradas: totalIgnoradas,
    };


  } catch (error) {

    /* =====================================================
       DESFAZER ALTERACOES EM CASO DE ERRO
    ===================================================== */

    try {

      await client.query("ROLLBACK");

    } catch (rollbackError) {

      descartarConexao = true;

      console.error(
        "Erro no rollback:",
        rollbackError.message
      );
    }


    console.error(
      "ERRO NAS MIGRACOES:",
      error.message
    );


    throw error;


  } finally {

    client.release(descartarConexao);
  }
}


/* =========================================================
   EXPORTAR
========================================================= */

module.exports = {
  executarMigracoes,
};