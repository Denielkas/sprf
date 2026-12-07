const { Pool } = require("pg");
const fs = require("node:fs");

require("dotenv").config();


/* =========================================================
   CONFIGURAÇÃO SSL
   POSTGRESQL LOCAL / AWS
========================================================= */

const usarSSL =
  process.env.DB_SSL === "true";

let ssl = false;

if (usarSSL) {

  const certificado =
    process.env.DB_SSL_CA_FILE;

  ssl = {
    rejectUnauthorized: true,
  };

  if (certificado) {

    ssl.ca = fs.readFileSync(
      certificado,
      "utf8"
    );
  }
}


/* =========================================================
   CONEXÃO COM POSTGRESQL
========================================================= */

const pool = new Pool({

  host: process.env.DB_HOST,

  port: Number(process.env.DB_PORT || 5432),

  user: process.env.DB_USER,

  password: process.env.DB_PASSWORD,

  database: process.env.DB_NAME,

  ssl,

  max: Number(process.env.DB_POOL_MAX || 10),

  idleTimeoutMillis: 30000,

  connectionTimeoutMillis: 10000,

});


/* =========================================================
   TRATAMENTO DE ERROS DE CONEXÃO
========================================================= */

pool.on("error", (error) => {

  console.error(
    "Erro na conexão PostgreSQL:",
    error.message
  );

});


/* =========================================================
   EXPORTAR POOL
========================================================= */

module.exports = pool;