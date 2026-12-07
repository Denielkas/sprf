const express = require("express");

const router = express.Router();

const {
  sincronizarFaces,
} = require("../controllers/faceSync.controller");


/* =========================================================
   SINCRONIZAÇÃO FACIAL DOS TERMINAIS

   GET /api/terminal/faces

   A autenticação é realizada pelo próprio controller,
   utilizando a credencial exclusiva do terminal.

   A empresa é identificada pelo servidor.
========================================================= */

router.get(
  "/faces",
  sincronizarFaces
);


/* =========================================================
   EXPORTAR ROTAS
========================================================= */

module.exports = router;