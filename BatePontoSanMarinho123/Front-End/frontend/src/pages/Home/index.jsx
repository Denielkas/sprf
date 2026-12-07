import {
  useEffect,
  useMemo,
  useState,
} from "react";

import {
  useNavigate,
} from "react-router-dom";

import relogio from "../../assets/logo/relogio.png";
import fundoPadrao from "../../assets/logo/hotel.jpg";

import "./home.css";


/* =========================================================
   CACHE DA IDENTIDADE VISUAL
========================================================= */

const CACHE_IDENTIDADE = "dek-identidade-visual-v1";


/* =========================================================
   NORMALIZAR URL
========================================================= */

function normalizarUrlImagem(url) {
  if (!url) return null;

  const valor = String(url).trim();

  if (!valor) return null;

  if (
    valor.startsWith("http://") ||
    valor.startsWith("https://") ||
    valor.startsWith("data:") ||
    valor.startsWith("blob:")
  ) {
    return valor;
  }

  if (valor.startsWith("/")) {
    return valor;
  }

  return `/${valor}`;
}


/* =========================================================
   LER LOCALSTORAGE
========================================================= */

function lerLocalStorage(chave) {
  try {
    const salvo = localStorage.getItem(chave);

    return salvo ? JSON.parse(salvo) : null;

  } catch (error) {
    console.warn(
      `Erro ao carregar ${chave}:`,
      error
    );

    return null;
  }
}


/* =========================================================
   GERAR CHAVE DO CACHE POR EMPRESA
========================================================= */

function chaveImagem(empresaId, tipo) {
  return new URL(
    `/__dek_cache_identidade__/${encodeURIComponent(
      empresaId
    )}/${tipo}`,
    window.location.origin
  ).href;
}


/* =========================================================
   CONVERTER IMAGEM PARA DATA URL
========================================================= */

function blobParaDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();

    reader.onload = () => resolve(reader.result);

    reader.onerror = () => reject(
      reader.error
    );

    reader.readAsDataURL(blob);
  });
}


/* =========================================================
   CARREGAR IMAGEM SALVA OFFLINE
========================================================= */

async function carregarImagemOffline(
  empresaId,
  tipo
) {
  if (!empresaId) return null;

  try {
    const cache = await caches.open(
      CACHE_IDENTIDADE
    );

    const resposta = await cache.match(
      chaveImagem(empresaId, tipo)
    );

    if (!resposta) return null;

    const blob = await resposta.blob();

    return await blobParaDataUrl(blob);

  } catch (error) {
    console.warn(
      `Erro ao carregar ${tipo} offline:`,
      error
    );

    return null;
  }
}


/* =========================================================
   BAIXAR E SALVAR IMAGEM LOCALMENTE
========================================================= */

async function salvarImagemOffline(
  empresaId,
  tipo,
  url,
  signal
) {
  if (!url) return null;

  const resposta = await fetch(url, {
    method: "GET",
    cache: "no-store",
    signal,
  });

  if (!resposta.ok) {
    throw new Error(
      `Erro HTTP ${resposta.status}`
    );
  }

  const blob = await resposta.blob();

  if (
    !blob.size ||
    !blob.type.startsWith("image/")
  ) {
    throw new Error(
      "O arquivo recebido não é uma imagem válida."
    );
  }

  /*
    Salva a imagem no cache exclusivo
    da empresa.
  */

  if (empresaId && !signal.aborted) {
    try {
      const cache = await caches.open(
        CACHE_IDENTIDADE
      );

      await cache.put(
        chaveImagem(empresaId, tipo),

        new Response(blob, {
          headers: {
            "Content-Type": blob.type,
          },
        })
      );

      console.log(
        `${tipo} salva offline para empresa ${empresaId}.`
      );

    } catch (error) {
      console.warn(
        `Não foi possível salvar ${tipo} no cache:`,
        error
      );
    }
  }

  return await blobParaDataUrl(blob);
}


/* =========================================================
   FORMATAÇÃO DO RELÓGIO
========================================================= */

function horarioAtual() {
  return new Date().toLocaleTimeString(
    "pt-BR",
    {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false,
    }
  );
}


/* =========================================================
   HOME
========================================================= */

export default function Home() {

  const navigate = useNavigate();


  /* =======================================================
     USUÁRIO
  ======================================================= */

  const usuario = useMemo(() => {
    return lerLocalStorage("usuario");
  }, []);


  /* =======================================================
     EMPRESA SALVA NO LOGIN
  ======================================================= */

  const empresaSalva = useMemo(() => {

    const empresa =
      lerLocalStorage("identidade_empresa") ||
      lerLocalStorage("empresa");

    if (!empresa) return null;

    const idEmpresaSalva =
      empresa.id ||
      empresa.empresa_id;

    /*
      Evita utilizar a identidade visual
      de outra empresa.
    */

    if (
      usuario?.empresa_id &&
      idEmpresaSalva &&
      String(usuario.empresa_id) !==
        String(idEmpresaSalva)
    ) {
      return null;
    }

    return empresa;

  }, [usuario]);


  /* =======================================================
     EMPRESA ID
  ======================================================= */

  const empresaId =
    usuario?.empresa_id ||
    empresaSalva?.id ||
    empresaSalva?.empresa_id ||
    null;


  /* =======================================================
     IDENTIDADE VISUAL DA EMPRESA
  ======================================================= */

  const identidade = useMemo(() => {

    const nome =
      empresaSalva?.nome ||
      empresaSalva?.nome_fantasia ||
      usuario?.empresa_nome ||
      "Empresa";


    /* =====================================================
       LOGO
    ===================================================== */

    let logoEmpresa = normalizarUrlImagem(
      empresaSalva?.logo_url
    );

    if (!logoEmpresa && empresaId) {
      logoEmpresa =
        `/api/empresas/${empresaId}/logo`;
    }


    /* =====================================================
       FUNDO
    ===================================================== */

    let fundoEmpresa = normalizarUrlImagem(
      empresaSalva?.fundo_url ||
      empresaSalva?.dashboard_background_url
    );

    if (!fundoEmpresa && empresaId) {
      fundoEmpresa =
        `/api/empresas/${empresaId}/fundo`;
    }


    return {
      id: empresaId,

      nome,

      logo: logoEmpresa,

      fundo: fundoEmpresa,

      corPrimaria:
        empresaSalva?.cor_primaria ||
        "#0d6efd",

      corSecundaria:
        empresaSalva?.cor_secundaria ||
        "#084298",
    };

  }, [
    empresaSalva,
    empresaId,
    usuario,
  ]);


  /* =======================================================
     ESTADO DAS IMAGENS
  ======================================================= */

  const [logoAtual, setLogoAtual] =
    useState(null);

  const [fundoAtual, setFundoAtual] =
    useState(null);


  /* =======================================================
     CARREGAR IDENTIDADE ONLINE E OFFLINE
  ======================================================= */

  useEffect(() => {

    let ativo = true;

    let controller = null;


    async function carregarImagem(
      tipo,
      url,
      atualizarEstado,
      signal
    ) {

      /* ===================================================
         1. CARREGA PRIMEIRO A IMAGEM OFFLINE
      =================================================== */

      const imagemOffline =
        await carregarImagemOffline(
          empresaId,
          tipo
        );

      if (!ativo || signal.aborted) {
        return;
      }

      if (imagemOffline) {

        atualizarEstado(imagemOffline);

        console.log(
          `${tipo} carregada do cache local.`
        );
      }


      /* ===================================================
         2. SE ESTIVER OFFLINE, MANTÉM O CACHE
      =================================================== */

      if (!navigator.onLine || !url) {
        return;
      }


      /* ===================================================
         3. SE ESTIVER ONLINE, ATUALIZA A IMAGEM
      =================================================== */

      try {

        const imagemAtualizada =
          await salvarImagemOffline(
            empresaId,
            tipo,
            url,
            signal
          );

        if (
          ativo &&
          !signal.aborted &&
          imagemAtualizada
        ) {
          atualizarEstado(imagemAtualizada);
        }

      } catch (error) {

        if (!ativo || signal.aborted) {
          return;
        }

        console.warn(
          `Não foi possível atualizar ${tipo}.`,
          error
        );

        /*
          Se já existe cache, mantém a
          imagem salva localmente.

          Se não existe, tenta carregar
          diretamente pela URL online.
        */

        if (
          !imagemOffline &&
          navigator.onLine
        ) {

          atualizarEstado(
            atual => atual || url
          );
        }
      }
    }


    /* =====================================================
       ATUALIZAR LOGO E FUNDO
    ===================================================== */

    function carregarIdentidade() {

      if (controller) {
        controller.abort();
      }

      controller = new AbortController();

      const signal = controller.signal;

      Promise.all([

        carregarImagem(
          "logo",
          identidade.logo,
          setLogoAtual,
          signal
        ),

        carregarImagem(
          "fundo",
          identidade.fundo,
          setFundoAtual,
          signal
        ),

      ]).catch(error => {

        if (ativo && !signal.aborted) {

          console.warn(
            "Erro ao atualizar identidade visual:",
            error
          );
        }

      });
    }


    /* =====================================================
       CARREGAR AO ABRIR A TELA
    ===================================================== */

    carregarIdentidade();


    /* =====================================================
       ATUALIZAR QUANDO A INTERNET VOLTAR
    ===================================================== */

    window.addEventListener(
      "online",
      carregarIdentidade
    );


    /* =====================================================
       LIMPAR EVENTOS
    ===================================================== */

    return () => {

      ativo = false;

      if (controller) {
        controller.abort();
      }

      window.removeEventListener(
        "online",
        carregarIdentidade
      );
    };

  }, [
    empresaId,
    identidade.logo,
    identidade.fundo,
  ]);


  /* =======================================================
     RELÓGIO
  ======================================================= */

  const [time, setTime] = useState(
    horarioAtual
  );


  /* =======================================================
     ATUALIZAR RELÓGIO
  ======================================================= */

  useEffect(() => {

    const id = setInterval(() => {

      setTime(horarioAtual());

    }, 1000);

    return () => clearInterval(id);

  }, []);


  /* =======================================================
     ESTILO DINÂMICO
  ======================================================= */

  const estiloHome = {

    "--home-cor-primaria":
      identidade.corPrimaria,

    "--home-cor-secundaria":
      identidade.corSecundaria,

    backgroundImage:
      `url("${fundoAtual || fundoPadrao}")`,

  };


  /* =======================================================
     ERRO NA LOGO

     NÃO VOLTA MAIS PARA A LOGO DO HOTEL.
  ======================================================= */

  async function erroLogo(event) {

    const logoComErro =
      event.currentTarget.getAttribute("src");

    console.warn(
      "Não foi possível carregar a logo."
    );

    const logoOffline =
      await carregarImagemOffline(
        empresaId,
        "logo"
      );

    setLogoAtual(atual => {

      /*
        Evita substituir uma imagem que
        já tenha sido atualizada.
      */

      if (atual !== logoComErro) {
        return atual;
      }

      if (
        logoOffline &&
        logoOffline !== logoComErro
      ) {
        return logoOffline;
      }

      /*
        Caso não exista uma imagem válida,
        mostra o nome da própria empresa.
      */

      return null;

    });
  }


  /* =======================================================
     VOLTAR PARA O LOGIN
  ======================================================= */

  function voltarLogin() {

    localStorage.removeItem("token");

    localStorage.removeItem("usuario");

    localStorage.removeItem("role");


    /* =====================================================
       REMOVER IDENTIDADE DA SESSÃO

       Não removemos o cache das imagens,
       pois ele é separado por empresa.
    ===================================================== */

    localStorage.removeItem(
      "identidade_empresa"
    );

    localStorage.removeItem(
      "empresa"
    );


    /* =====================================================
       LIMPAR TEMA
    ===================================================== */

    const root =
      document.documentElement;

    root.style.removeProperty(
      "--empresa-cor-primaria"
    );

    root.style.removeProperty(
      "--empresa-cor-secundaria"
    );

    root.style.removeProperty(
      "--cor-primaria"
    );

    root.style.removeProperty(
      "--cor-secundaria"
    );

    root.style.removeProperty(
      "--empresa-dashboard-background"
    );


    /* =====================================================
       VOLTAR PARA O LOGIN
    ===================================================== */

    navigate("/", {
      replace: true,
    });
  }


  /* =======================================================
     JSX
  ======================================================= */

  return (

    <div
      className="homeScreen"
      style={estiloHome}
    >

      {/* ===================================================
          BOTÃO SAIR
      =================================================== */}

      <button
        type="button"
        className="homeLogoutButton"
        onClick={voltarLogin}
        title="Voltar para o login"
        aria-label="Voltar para o login"
      >

        <span
          className="homeLogoutIcon"
          aria-hidden="true"
        >
          ←
        </span>

        <span
          className="homeLogoutText"
        >
          Sair
        </span>

      </button>


      {/* ===================================================
          LOGO DA EMPRESA
      =================================================== */}

      <header className="homeHeader">

        <div className="brand">

          {logoAtual ? (

            <img
              key={logoAtual}
              src={logoAtual}
              className="brandLogo"
              alt={identidade.nome}
              onError={erroLogo}
            />

          ) : (

            <span
              style={{
                color: "#ffffff",
                fontSize: "28px",
                fontWeight: "bold",
                textShadow:
                  "0 2px 8px rgba(0,0,0,0.6)",
              }}
            >
              {identidade.nome}
            </span>

          )}

        </div>

      </header>


      {/* ===================================================
          CONTEÚDO
      =================================================== */}

      <main className="homeMain">


        {/* =================================================
            BATER PONTO
        ================================================= */}

        <button
          type="button"
          className="clockButton"
          onClick={() =>
            navigate("/reconhecimento")
          }
        >

          <img
            src={relogio}
            className="clockIcon"
            alt="Relógio"
          />

          <span className="clockTime">
            {time}
          </span>

          <span className="clockLabel">
            Bater ponto
          </span>

        </button>


        {/* =================================================
            VER PONTOS
        ================================================= */}

        <button
          type="button"
          className="viewPointsButton"
          onClick={() =>
            navigate("/buscar-pontos")
          }
        >

          <span
            className="viewPointsEmoji"
            aria-hidden="true"
          >
            📋
          </span>

          <span
            className="viewPointsLabel"
          >
            Ver pontos batidos
          </span>

        </button>

      </main>

    </div>

  );
}