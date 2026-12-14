
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";
import fs from "node:fs";

export default defineConfig(({ command }) => {

  /* =====================================================
     MODO DE TESTE
  ===================================================== */

  const modoTeste =
    process.env.DEK_TEST_MODE === "true";


  /* =====================================================
     CERTIFICADOS HTTPS
  ===================================================== */

  const httpsLocal =
    command === "serve"
      ? {
          key: fs.readFileSync(
            new URL(
              "./certs/dev-key.pem",
              import.meta.url
            )
          ),

          cert: fs.readFileSync(
            new URL(
              "./certs/dev-cert.pem",
              import.meta.url
            )
          ),
        }
      : undefined;


  /* =====================================================
     PROXIES DO BACKEND
  ===================================================== */

  const proxy = {

    /* PYTHON / FASTAPI */

    "/apiFace": {

      target: modoTeste
        ? "http://127.0.0.1:8001"
        : "http://127.0.0.1:8000",

      changeOrigin: true,

      secure: false,

      rewrite: (path) =>
        path.replace(/^\/apiFace/, ""),
    },


    /* NODE.JS */

    "/api": {

      target: modoTeste
        ? "http://127.0.0.1:4001"
        : "http://127.0.0.1:4000",

      changeOrigin: true,

      secure: false,


      /* ===============================================
         IDENTIFICAR BACKEND INDISPONÍVEL
      =============================================== */

      configure: (proxy) => {

        proxy.on("error", (err, req, res) => {

          if (
            err.code === "ECONNREFUSED" &&
            !res.headersSent &&
            !res.writableEnded
          ) {

            res.writeHead(503, {
              "Content-Type": "application/json",
            });

            res.end(
              JSON.stringify({
                code: "BACKEND_UNAVAILABLE",
                error: "Servidor indisponível.",
              })
            );
          }
        });
      },
    },
  };


  return {

    plugins: [

      react(),

      /* =================================================
         PWA - FUNCIONAMENTO OFFLINE
      ================================================= */

      VitePWA({

        registerType: "prompt",

        injectRegister: "script",

        manifest: false,

        /* ===============================================
           CONFIGURAÇÃO DO CACHE
        =============================================== */

        workbox: {

          cleanupOutdatedCaches: true,

          clientsClaim: true,

          /* ARQUIVOS SALVOS NO CACHE */

          globPatterns: [
            "**/*.{js,css,html,ico,png,jpg,jpeg,svg,webp,woff,woff2,ttf}",
          ],

          /* LIMITE POR ARQUIVO: 10 MB */

          maximumFileSizeToCacheInBytes:
            10 * 1024 * 1024,

          /* PERMITIR NAVEGAÇÃO OFFLINE */

          navigateFallback: "index.html",

          /* NÃO INTERCEPTAR ROTAS DAS APIS */

          navigateFallbackDenylist: [
            /^\/api(?:[/?]|$)/,
            /^\/apiFace(?:[/?]|$)/,
          ],

          /* NÃO ARMAZENAR RESPOSTAS SENSÍVEIS */

          runtimeCaching: [],
        },

        /* ===============================================
           DESENVOLVIMENTO
        =============================================== */

        devOptions: {
          enabled: false,
        },
      }),
    ],


    /* ===================================================
       BASE DA APLICAÇÃO WEB
    =================================================== */

    base: "/",


    /* ===================================================
       SERVIDOR DE DESENVOLVIMENTO
    =================================================== */

    server: {

      host: modoTeste
        ? "127.0.0.1"
        : "0.0.0.0",

      port: modoTeste
        ? 5175
        : 5174,

      strictPort: true,

      https: httpsLocal,

      proxy,
    },


    /* ===================================================
       SERVIDOR PARA TESTAR A VERSÃO DE PRODUÇÃO
    =================================================== */

    preview: {

      host: modoTeste
        ? "127.0.0.1"
        : "0.0.0.0",

      port: modoTeste
        ? 4175
        : 4173,

      strictPort: true,

      https: httpsLocal,

      proxy,
    },


    /* ===================================================
       BUILD
    =================================================== */

    build: {

      outDir: "dist",

      emptyOutDir: true,
    },
  };
});
