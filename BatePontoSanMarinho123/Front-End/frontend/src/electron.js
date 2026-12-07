const {
  app,
  BrowserWindow,
  ipcMain,
} = require("electron");

const path = require("path");

const FRONTEND_URL =
  process.env.DEK_FRONTEND_URL ||
  "https://localhost:4173";

const FACE_LOCAL_URL =
  "http://127.0.0.1:8001";

let win = null;

/* =========================================================
   RECONHECIMENTO FACIAL LOCAL
========================================================= */

ipcMain.handle(
  "dek:reconhecer-face",
  async (event, payload) => {

    if (
      !win ||
      event.sender !== win.webContents ||
      event.senderFrame !== win.webContents.mainFrame ||
      new URL(event.senderFrame.url).origin !== FRONTEND_URL
    ) {
      throw new Error("Origem não autorizada.");
    }

    const token =
      process.env.DEK_TERMINAL_TOKEN;

    const empresaId =
      Number(process.env.DEK_EMPRESA_ID);

    if (!token || token.length < 32) {
      throw new Error(
        "Token do terminal não configurado."
      );
    }

    if (
      !empresaId ||
      Number(payload?.empresa_id) !== empresaId
    ) {
      throw new Error(
        "Empresa não autorizada."
      );
    }

    if (
      typeof payload?.image_base64 !== "string" ||
      !payload.image_base64 ||
      payload.image_base64.length > 2000000
    ) {
      throw new Error("Imagem inválida.");
    }

    const response = await fetch(
      `${FACE_LOCAL_URL}/recognize`,
      {
        method: "POST",

        headers: {
          "Content-Type": "application/json",
          "X-Terminal-Token": token,
        },

        body: JSON.stringify({
          empresa_id: empresaId,
          image_base64: payload.image_base64,
        }),

        signal: AbortSignal.timeout(15000),

        redirect: "error",
      }
    );

    if (!response.ok) {
      throw new Error(
        `Erro no reconhecimento local: ${response.status}`
      );
    }

    return await response.json();
  }
);

/* =========================================================
   JANELA PRINCIPAL
========================================================= */

function createWindow() {

  win = new BrowserWindow({

    width: 1200,

    height: 800,

    title: "Ponto DEK",

    autoHideMenuBar: true,

    webPreferences: {

      preload: path.join(
        __dirname,
        "preload.js"
      ),

      nodeIntegration: false,

      contextIsolation: true,

      sandbox: true,

      webSecurity: true,
    },
  });

  win.webContents.on(
    "will-navigate",
    (event, url) => {
      if (
        new URL(url).origin !== FRONTEND_URL
      ) {
        event.preventDefault();
      }
    }
  );

  win.webContents.setWindowOpenHandler(
    () => ({ action: "deny" })
  );

  win.loadURL(FRONTEND_URL);

  win.on("closed", () => {
    win = null;
  });
}

/* =========================================================
   INICIALIZAÇÃO
========================================================= */

app.whenReady().then(() => {

  createWindow();

  app.on("activate", () => {

    if (
      BrowserWindow.getAllWindows().length === 0
    ) {
      createWindow();
    }
  });
});

app.on("window-all-closed", () => {

  if (process.platform !== "darwin") {
    app.quit();
  }
});