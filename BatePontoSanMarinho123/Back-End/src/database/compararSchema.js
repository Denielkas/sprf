const { Pool } = require("pg");

require("dotenv").config();


/* =========================================================
   BANCOS PARA COMPARACAO
========================================================= */

const BANCO_ORIGINAL = "bateponto_multiempresa";

const BANCO_TESTE = "bateponto_teste_migracoes";


function criarPool(database) {

  return new Pool({

    host: process.env.DB_HOST,

    port: Number(process.env.DB_PORT || 5432),

    user: process.env.DB_USER,

    password: process.env.DB_PASSWORD,

    database,

    ssl: false,

    max: 2,

    connectionTimeoutMillis: 10000,
  });
}


const original = criarPool(BANCO_ORIGINAL);

const teste = criarPool(BANCO_TESTE);


/* =========================================================
   TABELAS EXISTENTES NO SISTEMA ORIGINAL
========================================================= */

const tabelas = [

  "admins",

  "atestados",

  "empresa_cnpjs",

  "empresas",

  "face_embeddings",

  "faltas_ajustes",

  "funcionarios",

  "funcoes",

  "logs_sistema",

  "pontos",
];


/* =========================================================
   CONSULTAS DE ESTRUTURA
========================================================= */

const consultas = {

  tabelas: `
    SELECT
      table_name
    FROM information_schema.tables
    WHERE table_schema = 'public'
      AND table_type = 'BASE TABLE'
      AND table_name = ANY($1::text[])
    ORDER BY table_name
  `,


  colunas: `
    SELECT

      table_name,

      ordinal_position,

      column_name,

      data_type,

      udt_name,

      character_maximum_length,

      numeric_precision,

      numeric_scale,

      datetime_precision,

      is_nullable,

      column_default,

      is_identity,

      identity_generation

    FROM information_schema.columns

    WHERE table_schema = 'public'

      AND table_name = ANY($1::text[])

    ORDER BY
      table_name,
      ordinal_position
  `,


  restricoes: `
    SELECT

      t.relname AS tabela,

      c.conname AS restricao,

      pg_get_constraintdef(c.oid) AS definicao

    FROM pg_constraint c

    JOIN pg_class t
      ON t.oid = c.conrelid

    JOIN pg_namespace n
      ON n.oid = t.relnamespace

    WHERE n.nspname = 'public'

      AND t.relname = ANY($1::text[])

    ORDER BY
      t.relname,
      c.conname
  `,


  indices: `
    SELECT

      tablename,

      indexname,

      indexdef

    FROM pg_indexes

    WHERE schemaname = 'public'

      AND tablename = ANY($1::text[])

    ORDER BY
      tablename,
      indexname
  `,


  sequencias: `
    SELECT

      sequencename,

      data_type::text,

      start_value,

      min_value,

      max_value,

      increment_by,

      cycle,

      cache_size

    FROM pg_sequences

    WHERE schemaname = 'public'

      AND sequencename = ANY(
        ARRAY(
          SELECT nome || '_id_seq'
          FROM unnest($1::text[]) AS nomes(nome)
        )
      )

    ORDER BY sequencename
  `,


  vinculos_sequencias: `
    SELECT

      table_name,

      column_name,

      pg_get_serial_sequence(
        format(
          '%I.%I',
          table_schema,
          table_name
        ),
        column_name
      ) AS sequencia

    FROM information_schema.columns

    WHERE table_schema = 'public'

      AND table_name = ANY($1::text[])

      AND column_name = 'id'

    ORDER BY table_name
  `,


  triggers: `
    SELECT

      t.relname AS tabela,

      tr.tgname AS trigger,

      pg_get_triggerdef(tr.oid) AS definicao

    FROM pg_trigger tr

    JOIN pg_class t
      ON t.oid = tr.tgrelid

    JOIN pg_namespace n
      ON n.oid = t.relnamespace

    WHERE n.nspname = 'public'

      AND t.relname = ANY($1::text[])

      AND NOT tr.tgisinternal

    ORDER BY
      t.relname,
      tr.tgname
  `,
};


/* =========================================================
   COMPARAR RESULTADOS
========================================================= */

function comparar(nome, dadosOriginal, dadosTeste) {

  const conjuntoOriginal = new Set(

    dadosOriginal.map(item =>
      JSON.stringify(item)
    )
  );

  const conjuntoTeste = new Set(

    dadosTeste.map(item =>
      JSON.stringify(item)
    )
  );


  const somenteOriginal = [

    ...conjuntoOriginal

  ].filter(item =>
    !conjuntoTeste.has(item)
  );


  const somenteTeste = [

    ...conjuntoTeste

  ].filter(item =>
    !conjuntoOriginal.has(item)
  );


  if (

    somenteOriginal.length === 0 &&

    somenteTeste.length === 0

  ) {

    console.log(
      `OK - ${nome}: ${dadosOriginal.length} registros identicos`
    );

    return true;
  }


  console.log(
    `DIVERGENCIA - ${nome}`
  );


  if (somenteOriginal.length > 0) {

    console.log(
      "\nSomente no banco original:"
    );

    somenteOriginal.forEach(item =>
      console.log(
        JSON.parse(item)
      )
    );
  }


  if (somenteTeste.length > 0) {

    console.log(
      "\nSomente no banco de teste:"
    );

    somenteTeste.forEach(item =>
      console.log(
        JSON.parse(item)
      )
    );
  }


  return false;
}


/* =========================================================
   EXECUTAR COMPARACAO
========================================================= */

async function executarComparacao() {

  try {

    console.log(
      "=========================================="
    );

    console.log(
      "COMPARACAO DA ESTRUTURA DO POSTGRESQL"
    );

    console.log(
      "=========================================="
    );


    const bancoOriginal = await original.query(
      "SELECT current_database() AS banco"
    );


    const bancoTeste = await teste.query(
      "SELECT current_database() AS banco"
    );


    if (

      bancoOriginal.rows[0].banco !== BANCO_ORIGINAL ||

      bancoTeste.rows[0].banco !== BANCO_TESTE

    ) {

      throw new Error(
        "Bancos de comparacao incorretos."
      );
    }


    console.log(
      "Original:",
      bancoOriginal.rows[0].banco
    );

    console.log(
      "Teste:",
      bancoTeste.rows[0].banco
    );

    console.log(
      "------------------------------------------"
    );


    let totalOk = 0;

    let totalDivergencias = 0;


    for (const [nome, sql] of Object.entries(consultas)) {

      const resultadoOriginal =
        await original.query(sql, [tabelas]);


      const resultadoTeste =
        await teste.query(sql, [tabelas]);


      const iguais = comparar(

        nome,

        resultadoOriginal.rows,

        resultadoTeste.rows
      );


      if (iguais) {

        totalOk++;

      } else {

        totalDivergencias++;
      }
    }


    console.log(
      "=========================================="
    );

    console.log(
      "Comparacoes corretas:",
      totalOk
    );

    console.log(
      "Comparacoes com divergencias:",
      totalDivergencias
    );


    if (totalDivergencias === 0) {

      console.log(
        "ESTRUTURAS COMPATIVEIS NOS ITENS VERIFICADOS!"
      );

    } else {

      console.log(
        "EXISTEM DIFERENCAS PARA CORRIGIR."
      );

      process.exitCode = 1;
    }


    console.log(
      "=========================================="
    );


  } catch (error) {

    console.error(
      "Erro na comparacao:",
      error.message
    );

    process.exitCode = 1;


  } finally {

    await Promise.all([

      original.end(),

      teste.end(),
    ]);
  }
}


executarComparacao();