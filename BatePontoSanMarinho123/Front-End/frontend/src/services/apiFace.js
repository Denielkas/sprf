import axios from "axios";

/* =========================================================
   API FACIAL ONLINE
========================================================= */

export const apiFace = axios.create({

  baseURL: "/apiFace",

  timeout: 30000,

  headers: {
    "Content-Type": "application/json",
  },
});

/* =========================================================
   INTERCEPTOR
========================================================= */

apiFace.interceptors.response.use(

  (response) => {
    return response;
  },

  (error) => {

    console.error(
      "Erro na API facial:",
      error.response?.data ||
        error.message
    );

    return Promise.reject(error);
  }
);

/* =========================================================
   VERIFICAR TERMINAL LOCAL
========================================================= */

export function possuiTerminalLocal() {

  return (
    typeof window !== "undefined" &&
    typeof window.dekTerminal?.reconhecerFace ===
      "function"
  );
}

/* =========================================================
   RECONHECIMENTO LOCAL
========================================================= */

async function reconhecerLocal(payload) {

  if (!possuiTerminalLocal()) {

    throw new Error(
      "Terminal facial local indisponível."
    );
  }

  console.log(
    "📴 Reconhecimento facial pelo SQLite local."
  );

  const data =
    await window.dekTerminal.reconhecerFace(
      payload
    );

  return { data };
}

/* =========================================================
   RECONHECIMENTO HÍBRIDO
========================================================= */

export async function reconhecerFace(payload) {

  const terminalLocal =
    possuiTerminalLocal();

  /* =====================================================
     NAVEGADOR NORMAL

     Continua utilizando o reconhecimento online.
  ===================================================== */

  if (!terminalLocal) {

    return apiFace.post(
      "/recognize",
      payload
    );
  }

  /* =====================================================
     TERMINAL SEM INTERNET
  ===================================================== */

  if (!navigator.onLine) {

    return reconhecerLocal(payload);
  }

  /* =====================================================
     TENTAR RECONHECIMENTO ONLINE
  ===================================================== */

  try {

    return await apiFace.post(

      "/recognize",

      payload,

      {
        timeout: 8000,
      }
    );

  } catch (error) {

    const status =
      error.response?.status;

    const servidorIndisponivel =
      [502, 503, 504].includes(status);

    const falhaDeRede =
      !error.response &&
      [
        "ERR_NETWORK",
        "ECONNABORTED",
        "ETIMEDOUT",
      ].includes(error.code);

    /* ===================================================
       NÃO IGNORAR REJEIÇÕES DO SERVIDOR
    =================================================== */

    if (
      !falhaDeRede &&
      !servidorIndisponivel
    ) {
      throw error;
    }

    /* ===================================================
       ALTERNATIVA OFFLINE
    =================================================== */

    console.warn(
      "Servidor facial indisponível. Utilizando SQLite local."
    );

    return reconhecerLocal(payload);
  }
}

export default apiFace;