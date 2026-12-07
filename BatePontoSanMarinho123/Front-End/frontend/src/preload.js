const {
  contextBridge,
  ipcRenderer,
} = require("electron");

/* =========================================================
   COMUNICAÇÃO ENTRE REACT E ELECTRON
========================================================= */

contextBridge.exposeInMainWorld(
  "dekTerminal",
  {
    reconhecerFace: (payload) =>
      ipcRenderer.invoke(
        "dek:reconhecer-face",
        payload
      ),
  }
);