const express = require("express");
const cors = require("cors");
const path = require("path");
const fs = require("fs");
const helmet = require("helmet");
const { rateLimit } = require("express-rate-limit");

require("dotenv").config();


/* =========================================================
   BANCO DE DADOS E MIGRACOES
========================================================= */

const {
  executarMigracoes,
} = require("./database/migrate");


/* =========================================================
   INICIALIZAR SERVIDOR
========================================================= */

async function iniciarServidor() {

  if (
    !process.env.JWT_SECRET ||
    Buffer.byteLength(process.env.JWT_SECRET, "utf8") < 32
  ) {
    throw new Error(
      "JWT_SECRET deve possuir pelo menos 32 bytes."
    );
  }

  await executarMigracoes();


  /* =======================================================
     ROTAS
  ======================================================= */

  const authRoutes =
    require("./routes/auth.routes");

  const funcionariosRoutes =
    require("./routes/funcionarios.routes");

  const pontoRoutes =
    require("./routes/ponto.routes");

  const relatorioRoutes =
    require("./routes/relatorio.routes");

  const funcaoRoutes =
    require("./routes/funcao.routes");

  const atestadoRoutes =
    require("./routes/atestado.routes");

  const bancoHorasRoutes =
    require("./routes/bancoHoras.routes");

  const empresaRoutes =
    require("./routes/empresa.routes");


  /* =======================================================
     CNPJS DAS EMPRESAS
  ======================================================= */

  const empresaCnpjRoutes =
    require("./routes/empresaCnpj.routes");


  /* =======================================================
     UPLOADS DAS EMPRESAS
  ======================================================= */

  const empresaUploadRoutes =
    require("./routes/empresaUpload.routes");


  /* =======================================================
     LOGS DO SISTEMA

     Painel de logs acessivel pelo Super Admin.
  ======================================================= */

  const logRoutes =
    require("./routes/log.routes");


  /* =======================================================
     SINCRONIZACAO FACIAL DOS TERMINAIS
  ======================================================= */

  const faceSyncRoutes =
    require("./routes/faceSync.routes");


  /* =======================================================
     APP
  ======================================================= */

  const app = express();


  /* =======================================================
     MIDDLEWARES
  ======================================================= */

  /* =======================================================
     SEGURANÇA HTTP
  ======================================================= */

  app.disable("x-powered-by");

  app.set("trust proxy", false);

  app.use(
    helmet({
      strictTransportSecurity:
        process.env.NODE_ENV === "production",
    })
  );


  /* =======================================================
     CORS - ORIGENS AUTORIZADAS
  ======================================================= */

  const origensLocais = [
    "https://localhost:5174",
    "https://localhost:5175",
    "https://localhost:4173",
    "https://localhost:4175",
    "https://127.0.0.1:5174",
    "https://127.0.0.1:5175",
    "https://127.0.0.1:4173",
    "https://127.0.0.1:4175",
  ];

  const origensPermitidas = new Set([
    ...(
      process.env.NODE_ENV === "production"
        ? []
        : origensLocais
    ),

    ...(process.env.CORS_ORIGINS || "")
      .split(",")
      .map(origem => origem.trim())
      .filter(Boolean),
  ]);

  app.use(
    cors({
      origin: (origin, callback) => {

        if (!origin || origensPermitidas.has(origin)) {
          return callback(null, true);
        }

        const erro = new Error("Origem não autorizada.");
        erro.code = "CORS_NOT_ALLOWED";

        return callback(erro);
      },

      credentials: true,
    })
  );


  /* =======================================================
     PROTEÇÃO DO LOGIN
  ======================================================= */

  const limiteLogin = rateLimit({
    windowMs: 15 * 60 * 1000,

    limit: 10,

    standardHeaders: "draft-7",

    legacyHeaders: false,

    message: {
      error:
        "Muitas tentativas de login. Tente novamente em 15 minutos.",
    },
  });

  app.post(
    "/api/auth/login",
    limiteLogin,

    express.json({
      limit: "16kb",
    }),

    express.urlencoded({
      extended: false,
      limit: "16kb",
    })
  );

  /* =======================================================
   MIDDLEWARES GERAIS
======================================================= */

app.use(
  express.json({
    limit: "15mb",
  })
);

app.use(
  express.urlencoded({
    extended: true,
    limit: "15mb",
  })
);

  /* =======================================================
     PASTA DE UPLOADS

     Se UPLOADS_DIR nao estiver definido:

     Back-End/
        uploads/
           empresas/
  ======================================================= */

  const uploadsPath =
    process.env.UPLOADS_DIR
      ? path.resolve(
        process.env.UPLOADS_DIR
      )
      : path.resolve(
        __dirname,
        "../uploads"
      );


  /* =======================================================
     PASTA EMPRESAS
  ======================================================= */

  const empresasUploadsPath =
    path.join(
      uploadsPath,
      "empresas"
    );


  /* =======================================================
     RELATORIOS
  ======================================================= */

  const relatoriosPath = process.env.RELATORIOS_DIR
    ? path.resolve(process.env.RELATORIOS_DIR)
    : path.resolve(__dirname, "relatorios");


  /* =======================================================
     CRIAR PASTAS
  ======================================================= */

  if (
    !fs.existsSync(
      uploadsPath
    )
  ) {

    fs.mkdirSync(
      uploadsPath,
      {
        recursive: true,
      }
    );
  }


  if (
    !fs.existsSync(
      empresasUploadsPath
    )
  ) {

    fs.mkdirSync(
      empresasUploadsPath,
      {
        recursive: true,
      }
    );
  }


  if (
    !fs.existsSync(
      relatoriosPath
    )
  ) {

    fs.mkdirSync(
      relatoriosPath,
      {
        recursive: true,
      }
    );
  }

  /* =======================================================
     ARQUIVOS ESTATICOS
  ======================================================= */

  app.use(
    "/uploads",
    express.static(
      uploadsPath
    )
  );


  /* =======================================================
     RELATORIOS ESTATICOS
  ======================================================= */

  app.use(
    "/relatorios",
    express.static(
      relatoriosPath
    )
  );


  /* =======================================================
     ROTA DE TESTE
  ======================================================= */

  app.get(
    "/",
    (_req, res) => {

      return res.send(
        "API Ponto DEK rodando com sucesso 🚀"
      );
    }
  );

  /* =======================================================
     AUTH
  ======================================================= */

  app.use(
    "/api/auth",
    authRoutes
  );


  /* =======================================================
     EMPRESAS
  ======================================================= */

  app.use(
    "/api/empresas",
    empresaUploadRoutes
  );


  app.use(
    "/api/empresas",
    empresaRoutes
  );


  /* =======================================================
     CNPJS DAS EMPRESAS

     GET
     /api/empresa-cnpjs

     POST
     /api/empresa-cnpjs

     PUT
     /api/empresa-cnpjs/:id

     PATCH
     /api/empresa-cnpjs/:id/principal

     DELETE
     /api/empresa-cnpjs/:id
  ======================================================= */

  app.use(
    "/api/empresa-cnpjs",
    empresaCnpjRoutes
  );


  /* =======================================================
     FUNCIONARIOS
  ======================================================= */

  app.use(
    "/api/funcionarios",
    funcionariosRoutes
  );


  /* =======================================================
     PONTO
  ======================================================= */

  app.use(
    "/api/ponto",
    pontoRoutes
  );


  /* =======================================================
     RELATORIO
  ======================================================= */

  app.use(
    "/api/relatorio",
    relatorioRoutes
  );


  /* =======================================================
     FUNCOES
  ======================================================= */

  app.use(
    "/api/funcoes",
    funcaoRoutes
  );


  /* =======================================================
     ATESTADOS
  ======================================================= */

  app.use(
    "/api/atestado",
    atestadoRoutes
  );


  /* =======================================================
     BANCO DE HORAS
  ======================================================= */

  app.use(
    "/api/banco-horas",
    bancoHorasRoutes
  );


  /* =======================================================
     LOGS DO SISTEMA

     GET /api/logs
     GET /api/logs/tipos

     IMPORTANTE:
     A protecao de Super Admin fica dentro de log.routes.js.
  ======================================================= */

  app.use(
    "/api/logs",
    logRoutes
  );


  /* =======================================================
     SINCRONIZACAO FACIAL OFFLINE

     GET /api/terminal/faces
  ======================================================= */

  app.use(
    "/api/terminal",
    faceSyncRoutes
  );


  /* =======================================================
     404

     SEMPRE DEVE FICAR DEPOIS DE TODAS AS ROTAS
  ======================================================= */

  app.use(
    (req, res) => {

      return res
        .status(404)
        .json({

          error:
            "Rota não encontrada.",

          method:
            req.method,

          path:
            req.originalUrl,
        });
    }
  );


  /* =======================================================
     TRATAMENTO GLOBAL DE ERROS
  ======================================================= */

  app.use(
    (
      err,
      req,
      res,
      next
    ) => {

      if (res.headersSent) {

        return next(err);
      }

      if (err?.code === "CORS_NOT_ALLOWED") {
        return res.status(403).json({
          error: "Origem não autorizada.",
        });
      }

      if (err?.type === "entity.too.large") {
        return res.status(413).json({
          error: "Requisição excede o tamanho permitido.",
        });
      }

      if (err?.type === "entity.parse.failed") {
        return res.status(400).json({
          error: "Formato de requisição inválido.",
        });
      }

      console.error(
        "Erro global:",
        err?.code || err?.type || err?.name
      );


      /* ===================================================
         ERRO DE PDF
      =================================================== */

      if (
        err?.message ===
        "Somente arquivos PDF são permitidos."
      ) {

        return res
          .status(400)
          .json({

            error:
              err.message,
          });
      }


      /* ===================================================
         ERRO DE IMAGEM
      =================================================== */

      if (
        err?.message ===
        "Somente imagens JPG, JPEG, PNG ou WEBP são permitidas."
      ) {

        return res
          .status(400)
          .json({

            error:
              err.message,
          });
      }


      /* ===================================================
         ARQUIVO MUITO GRANDE
      =================================================== */

      if (
        err?.code ===
        "LIMIT_FILE_SIZE"
      ) {

        return res
          .status(400)
          .json({

            error:
              "O arquivo excede o limite de 10MB.",
          });
      }


      /* ===================================================
         MUITOS ARQUIVOS
      =================================================== */

      if (
        err?.code ===
        "LIMIT_FILE_COUNT"
      ) {

        return res
          .status(400)
          .json({

            error:
              "Quantidade máxima de arquivos excedida.",
          });
      }


      /* ===================================================
         CAMPO DE UPLOAD ERRADO
      =================================================== */

      if (
        err?.code ===
        "LIMIT_UNEXPECTED_FILE"
      ) {

        return res
          .status(400)
          .json({

            error:
              "Campo de arquivo inválido.",
          });
      }


      /* ===================================================
         ERRO GENERICO
      =================================================== */

      return res
        .status(500)
        .json({

          error:
            "Erro interno do servidor.",
        });
    }
  );


  /* =======================================================
     PORTA
  ======================================================= */

  const PORT =
    Number(
      process.env.PORT
    ) ||
    4000;


  /* =======================================================
     INICIAR SERVIDOR

     Somente apos a conclusao das migracoes.
  ======================================================= */

  const server = app.listen(
  PORT,
  "0.0.0.0",
  () => {
    console.log("==========================================");
    console.log("✅ Banco de dados preparado");
    console.log("✅ Migrações verificadas");
    console.log("✅ Proteções HTTP ativadas");
    console.log(`🚀 API Ponto DEK rodando na porta ${PORT}`);
    console.log(`🔗 Local: http://127.0.0.1:${PORT}`);
    console.log("==========================================");
  }
);


  /* =======================================================
     ERROS DE INICIALIZACAO DO SERVIDOR
  ======================================================= */

  server.on(
    "error",
    (error) => {

      console.error(
        "❌ ERRO NO SERVIDOR:",
        error.message
      );

      process.exit(1);
    }
  );

}


/* =========================================================
   EXECUTAR INICIALIZACAO SEGURA
========================================================= */

iniciarServidor().catch(error => {

  console.error(
    "=========================================="
  );

  console.error(
    "❌ FALHA AO INICIAR O PONTO DEK"
  );

  console.error(
    error
  );

  console.error(
    "=========================================="
  );

  process.exit(1);

});