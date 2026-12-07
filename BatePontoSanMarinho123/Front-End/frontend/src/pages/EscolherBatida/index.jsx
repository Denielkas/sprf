import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import {
  useLocation,
  useNavigate,
} from "react-router-dom";

import {
  FaSignInAlt,
  FaCoffee,
  FaUndoAlt,
  FaSignOutAlt,
  FaCheckCircle,
  FaExclamationCircle,
  FaWifi,
} from "react-icons/fa";

import { api } from "../../services/api";

import {
  salvarPontoOffline,
  salvarEstadoFuncionario,
  buscarEstadoFuncionario,
  listarPontosPendentes,
  contarPontosPendentes,
} from "../../services/offlinePonto";

import {
  sincronizarPontosOffline,
} from "../../services/sincronizacaoOffline";

import fundoPadrao from "../../assets/logo/hotel.jpg";

import "./EscolherBatida.css";


/* =========================================================
   PERMISSÕES INICIAIS
========================================================= */

const permissoesIniciais = {
  entrada: false,
  intervalo_inicio: false,
  intervalo_fim: false,
  saida: false,
};


/* =========================================================
   NOMES DAS BATIDAS
========================================================= */

const nomesBatidas = {
  entrada: "Entrada",
  intervalo_inicio: "Início do intervalo",
  intervalo_fim: "Retorno do intervalo",
  saida: "Saída",
};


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
    valor.startsWith("blob:") ||
    valor.startsWith("/")
  ) {
    return valor;
  }

  return `/${valor}`;
}


/* =========================================================
   NORMALIZAR PERMISSÕES DO BACKEND
========================================================= */

function normalizarPermissoes(data) {

  const p = data?.permissoes;

  return {
    entrada: p?.entrada === true,

    intervalo_inicio:
      p?.intervalo_inicio === true,

    intervalo_fim:
      p?.intervalo_fim === true,

    saida: p?.saida === true,
  };
}


/* =========================================================
   IDENTIFICAR FALHA DE CONEXÃO

   Utilizado nas consultas de status.
========================================================= */

function erroDeConexao(error) {

  if (!error?.isAxiosError) {
    return false;
  }

  return (
    !error.response ||
    [502, 503, 504].includes(
      error.response.status
    )
  );
}


/* =========================================================
   MENSAGEM DE ERRO
========================================================= */

function mensagemErro(error, fallback) {

  return (
    error?.response?.data?.error ||
    error?.response?.data?.erro ||
    error?.response?.data?.message ||
    error?.message ||
    fallback
  );
}


/* =========================================================
   COMPONENTE
========================================================= */

export default function EscolherBatida() {

  const navigate = useNavigate();

  const location = useLocation();


  /* =======================================================
     FUNCIONÁRIO
  ======================================================= */

  const funcionario =
    location.state?.funcionario || null;

  const funcionarioId =
    Number(funcionario?.id) || null;


  /* =======================================================
     EMPRESA DO TERMINAL
  ======================================================= */

  const usuario = useMemo(() => {

    try {

      return JSON.parse(
        localStorage.getItem("usuario") ||
        "null"
      );

    } catch {

      return null;
    }

  }, []);


  const empresaUsuario =
    Number(usuario?.empresa_id) || null;

  const empresaFuncionario =
    Number(funcionario?.empresa_id) || null;

  const empresaId =

    usuario?.role === "ponto_empresa" &&

    empresaUsuario &&

    empresaUsuario === empresaFuncionario

      ? empresaUsuario
      : null;


  /* =======================================================
     IDENTIDADE DA EMPRESA
  ======================================================= */

  const identidadeEmpresa = useMemo(() => {

    try {

      const salvo =
        localStorage.getItem(
          "identidade_empresa"
        ) ||

        localStorage.getItem("empresa");

      if (!salvo) return null;

      const identidade =
        JSON.parse(salvo);

      const idIdentidade = Number(
        identidade?.id ||
        identidade?.empresa_id
      );

      if (
        idIdentidade &&
        idIdentidade !== empresaId
      ) {

        return null;
      }

      return identidade;

    } catch (error) {

      console.error(
        "Erro ao carregar identidade:",
        error
      );

      return null;
    }

  }, [empresaId]);


  /* =======================================================
     CORES
  ======================================================= */

  const corPrimaria =
    identidadeEmpresa?.cor_primaria ||
    "#ff8c00";

  const corSecundaria =
    identidadeEmpresa?.cor_secundaria ||
    "#b85f00";


  /* =======================================================
     FUNDO
  ======================================================= */

  const fundoEmpresa =

    normalizarUrlImagem(
      identidadeEmpresa?.fundo_url ||
      identidadeEmpresa?.dashboard_background_url
    ) ||

    (
      empresaId
        ? `/api/empresas/${empresaId}/fundo`
        : null
    );


  const [fundoOffline, setFundoOffline] =
    useState(null);


  /* =======================================================
     RECUPERAR FUNDO DO CACHE DA HOME
  ======================================================= */

  useEffect(() => {

    let ativo = true;

    async function carregarFundo() {

      if (!empresaId) return;

      try {

        const cache = await caches.open(
          "dek-identidade-visual-v1"
        );

        const chave = new URL(
          `/__dek_cache_identidade__/${empresaId}/fundo`,
          window.location.origin
        ).href;

        const resposta =
          await cache.match(chave);

        if (!resposta) return;

        const blob =
          await resposta.blob();

        const reader = new FileReader();

        reader.onload = () => {

          if (ativo) {

            setFundoOffline(
              reader.result
            );
          }
        };

        reader.readAsDataURL(blob);

      } catch (error) {

        console.warn(
          "Fundo offline indisponível:",
          error
        );
      }
    }

    setFundoOffline(null);

    carregarFundo();

    return () => {

      ativo = false;
    };

  }, [empresaId]);


  const fundo =
    fundoOffline ||
    fundoEmpresa ||
    fundoPadrao;


  const estiloBatida = {

    "--cor-primaria":
      corPrimaria,

    "--cor-secundaria":
      corSecundaria,

    "--batida-background":
      `url("${fundo}")`,
  };


  /* =======================================================
     ESTADOS
  ======================================================= */

  const [
    loadingStatus,
    setLoadingStatus,
  ] = useState(true);


  const [
    registrando,
    setRegistrando,
  ] = useState(false);


  const [
    permissoes,
    setPermissoes,
  ] = useState({
    ...permissoesIniciais,
  });


  const [
    online,
    setOnline,
  ] = useState(
    navigator.onLine
  );


  const [
    pontosPendentes,
    setPontosPendentes,
  ] = useState(0);


  const [
    modoOfflinePreparado,
    setModoOfflinePreparado,
  ] = useState(false);


  const [
    conflitoPendente,
    setConflitoPendente,
  ] = useState(false);


  const [
    mensagemOffline,
    setMensagemOffline,
  ] = useState("");


  /* =======================================================
     PROTEÇÃO CONTRA DUPLO CLIQUE
  ======================================================= */

  const registrandoRef =
    useRef(false);

  const timerVoltar =
    useRef(null);


  /* =======================================================
     MODAL
  ======================================================= */

  const [
    modalOpen,
    setModalOpen,
  ] = useState(false);


  const [
    modalTitulo,
    setModalTitulo,
  ] = useState("");


  const [
    modalTexto,
    setModalTexto,
  ] = useState("");


  const [
    modalErro,
    setModalErro,
  ] = useState(false);


  const abrirModal = useCallback((

    titulo,

    texto,

    erro = false

  ) => {

    setModalTitulo(titulo);

    setModalTexto(texto);

    setModalErro(erro);

    setModalOpen(true);

  }, []);


  function fecharModal() {

    setModalOpen(false);
  }


  /* =======================================================
     VOLTAR AUTOMATICAMENTE APÓS A BATIDA
  ======================================================= */

  function voltarAposBatida() {

    clearTimeout(
      timerVoltar.current
    );

    timerVoltar.current = setTimeout(

      () => {

        navigate("/ponto", {

          replace: true,

        });

      },

      1400
    );
  }


  useEffect(() => {

    return () => {

      clearTimeout(
        timerVoltar.current
      );
    };

  }, []);


  /* =======================================================
     CONTAR PONTOS PENDENTES

     Somente da empresa atual.
  ======================================================= */

  const atualizarContadorPendentes =
    useCallback(async () => {

      if (!empresaId) return 0;

      try {

        const quantidade =
          await contarPontosPendentes(
            empresaId
          );

        setPontosPendentes(
          quantidade
        );

        return quantidade;

      } catch (error) {

        console.error(
          "Erro ao contar pontos pendentes:",
          error
        );

        return null;
      }

    }, [empresaId]);


  /* =======================================================
     SALVAR ESTADO OFICIAL

     Agora salvamos também o horário real
     de início da jornada.
  ======================================================= */

  const salvarEstadoOficialLocal =
    useCallback(async (data) => {

      if (
        !empresaId ||
        !funcionarioId
      ) {

        return false;
      }


      /* ===================================================
         VERIFICAR RESPOSTA DO BACKEND
      =================================================== */

      if (
        !data?.permissoes ||

        !Object.prototype.hasOwnProperty.call(
          data,
          "ultima_batida"
        ) ||

        !Object.prototype.hasOwnProperty.call(
          data,
          "jornada_inicio_ms"
        )
      ) {

        console.warn(
          "Backend não retornou o estado completo da jornada."
        );

        setModoOfflinePreparado(
          false
        );

        return false;
      }


      try {

        await salvarEstadoFuncionario({

          empresa_id:
            empresaId,

          funcionario_id:
            funcionarioId,

          ultima_batida:
            data.ultima_batida,

          permissoes:
            normalizarPermissoes(data),

          jornada_inicio_ms:
            data.jornada_inicio_ms,

        });


        /* =================================================
           CONFERIR ESTADO GRAVADO
        ================================================= */

        const estado =
          await buscarEstadoFuncionario(
            empresaId,
            funcionarioId
          );


        const preparado = Boolean(

          estado &&

          !estado.requer_atualizacao

        );


        setModoOfflinePreparado(
          preparado
        );


        console.log(
          "Estado oficial salvo:",
          {
            empresa_id: empresaId,
            funcionario_id: funcionarioId,
            ultima_batida:
              estado?.ultima_batida,

            jornada_inicio_ms:
              estado?.jornada_inicio_ms,

            preparado,
          }
        );

        return preparado;

      } catch (error) {

        console.error(
          "Erro ao salvar estado oficial:",
          error
        );

        setModoOfflinePreparado(
          false
        );

        return false;
      }

    }, [
      empresaId,
      funcionarioId,
    ]);


  /* =======================================================
     CARREGAR ESTADO OFFLINE

     O offlinePonto.js agora verifica:

     - início real da jornada;
     - limite de 36 horas;
     - jornada noturna;
     - estados antigos sem horário.
  ======================================================= */

  const carregarEstadoOffline =
    useCallback(async () => {

      if (
        !empresaId ||
        !funcionarioId
      ) {

        setPermissoes({
          ...permissoesIniciais,
        });

        setModoOfflinePreparado(
          false
        );

        return false;
      }


      try {

        const estado =
          await buscarEstadoFuncionario(
            empresaId,
            funcionarioId
          );


        /* =================================================
           FUNCIONÁRIO NÃO PREPARADO
        ================================================= */

        if (!estado) {

          setPermissoes({
            ...permissoesIniciais,
          });

          setModoOfflinePreparado(
            false
          );

          setMensagemOffline(
            "Funcionário ainda não preparado para o modo offline."
          );

          return false;
        }


        /* =================================================
           ESTADO ANTIGO OU INCONSISTENTE
        ================================================= */

        if (
          estado.requer_atualizacao
        ) {

          setPermissoes({
            ...permissoesIniciais,
          });

          setModoOfflinePreparado(
            false
          );

          setMensagemOffline(

            estado.motivo ||

            "É necessário atualizar a jornada com o servidor."

          );

          return false;
        }


        /* =================================================
           ESTADO VÁLIDO
        ================================================= */

        setPermissoes(

          estado.permissoes || {
            ...permissoesIniciais,
          }

        );


        setModoOfflinePreparado(
          true
        );


        setMensagemOffline(

          estado.jornada_expirada

            ? "A jornada anterior ultrapassou 36 horas. Uma nova entrada está disponível."

            : ""

        );


        console.log(
          "Estado offline carregado:",
          {
            ultima_batida:
              estado.ultima_batida,

            jornada_inicio_ms:
              estado.jornada_inicio_ms,

            jornada_expirada:
              estado.jornada_expirada,

            permissoes:
              estado.permissoes,
          }
        );

        return true;

      } catch (error) {

        console.error(
          "Erro ao carregar estado offline:",
          error
        );

        setPermissoes({
          ...permissoesIniciais,
        });

        setModoOfflinePreparado(
          false
        );

        setMensagemOffline(
          "Não foi possível consultar a jornada local."
        );

        return false;
      }

    }, [
      empresaId,
      funcionarioId,
    ]);


  /* =======================================================
     SINCRONIZAR FILA OFFLINE
  ======================================================= */

  const tentarSincronizar =
    useCallback(async () => {

      if (!navigator.onLine) {

        return {

          ok: false,

          motivo: "offline",

        };
      }


      try {

        const resultado =
          await sincronizarPontosOffline();


        await atualizarContadorPendentes();


        console.log(
          "Resultado da sincronização:",
          resultado
        );


        return resultado;

      } catch (error) {

        console.error(
          "Erro na sincronização:",
          error
        );

        return {

          ok: false,

          motivo: "erro",

        };
      }

    }, [
      atualizarContadorPendentes,
    ]);


  /* =======================================================
     SEM FUNCIONÁRIO OU EMPRESA
  ======================================================= */

  useEffect(() => {

    if (
      !funcionarioId ||
      !empresaId
    ) {

      navigate("/ponto", {

        replace: true,

      });
    }

  }, [
    funcionarioId,
    empresaId,
    navigate,
  ]);


  /* =======================================================
     CARREGAR STATUS DA JORNADA

     ONLINE:
       1. Sincroniza batidas pendentes.
       2. Consulta estado oficial.
       3. Salva início da jornada.

     OFFLINE:
       1. Consulta IndexedDB.
       2. Valida início da jornada.
       3. Libera permissões válidas.
  ======================================================= */

  useEffect(() => {

    let ativo = true;

    let revisao = 0;


    async function carregarStatus() {

      if (
        !funcionarioId ||
        !empresaId ||
        registrandoRef.current
      ) {

        return;
      }


      const revisaoAtual =
        ++revisao;


      const aindaAtivo = () =>

        ativo &&

        revisaoAtual === revisao;


      setLoadingStatus(true);

      setConflitoPendente(false);

      setMensagemOffline("");

      setPermissoes({
        ...permissoesIniciais,
      });


      try {

        await atualizarContadorPendentes();

        if (!aindaAtivo()) return;


        /* =================================================
           TERMINAL SEM INTERNET
        ================================================= */

        if (!navigator.onLine) {

          setOnline(false);

          await carregarEstadoOffline();

          return;
        }


        /* =================================================
           PRIMEIRO SINCRONIZAR
        ================================================= */

        setOnline(true);

        await tentarSincronizar();

        if (!aindaAtivo()) return;


        /* =================================================
           CONSULTAR ESTADO OFICIAL
        ================================================= */

        const { data } = await api.get(

          `/ponto/status-batidas/${funcionarioId}`,

          {
            timeout: 8000,
          }

        );


        if (!aindaAtivo()) return;


        if (data?.ok !== true) {

          throw new Error(
            "O servidor não retornou o estado da jornada."
          );
        }


        /* =================================================
           VERIFICAR EMPRESA E FUNCIONÁRIO
        ================================================= */

        if (

          Number(data.empresa_id) !==
            empresaId ||

          Number(data.funcionario_id) !==
            funcionarioId

        ) {

          throw new Error(
            "Estado retornado não pertence a este funcionário."
          );
        }


        /* =================================================
           VERIFICAR PENDÊNCIAS DO FUNCIONÁRIO

           Não substituir a jornada local se ainda
           existem registros sem confirmação.
        ================================================= */

        const pendentes =
          await listarPontosPendentes(
            empresaId
          );


        const pendentesFuncionario =
          pendentes.filter(

            ponto =>

              Number(
                ponto.funcionario_id
              ) === funcionarioId

          );


        if (!aindaAtivo()) return;


        if (
          pendentesFuncionario.length > 0
        ) {

          setConflitoPendente(
            true
          );

          setModoOfflinePreparado(
            false
          );

          setPermissoes({
            ...permissoesIniciais,
          });


          abrirModal(

            "Pontos pendentes",

            "Existem batidas deste funcionário que ainda não foram confirmadas pelo servidor. Os registros foram preservados e precisam ser conferidos.",

            true

          );

          return;
        }


        /* =================================================
           ESTADO CONFIRMADO PELO SERVIDOR
        ================================================= */

        const novasPermissoes =
          normalizarPermissoes(data);


        await salvarEstadoOficialLocal(
          data
        );


        if (!aindaAtivo()) return;


        setPermissoes(
          novasPermissoes
        );

        setOnline(true);


      } catch (error) {

        if (!aindaAtivo()) return;


        console.error(
          "Erro ao consultar jornada:",
          error
        );


        /* =================================================
           SERVIDOR INDISPONÍVEL

           A consulta de status não altera o banco.
           Podemos usar o estado local.
        ================================================= */

        if (
          erroDeConexao(error)
        ) {

          setOnline(false);

          await carregarEstadoOffline();

          return;
        }


        /* =================================================
           ERRO DE AUTORIZAÇÃO OU VALIDAÇÃO
        ================================================= */

        setPermissoes({
          ...permissoesIniciais,
        });

        setModoOfflinePreparado(
          false
        );


        abrirModal(

          "Atenção",

          mensagemErro(
            error,
            "Não foi possível consultar as batidas."
          ),

          true

        );


      } finally {

        if (aindaAtivo()) {

          setLoadingStatus(false);
        }
      }
    }


    /* =====================================================
       EXECUTAR AO ABRIR A TELA
    ===================================================== */

    carregarStatus();


    /* =====================================================
       EXECUTAR QUANDO A CONEXÃO MUDAR
    ===================================================== */

    function conexaoAlterada() {

      setOnline(
        navigator.onLine
      );

      carregarStatus();
    }


    window.addEventListener(
      "online",
      conexaoAlterada
    );

    window.addEventListener(
      "offline",
      conexaoAlterada
    );


    /* =====================================================
       ATUALIZAR PERMISSÕES OFFLINE

       Verifica se a jornada expirou enquanto
       a tela permaneceu aberta.
    ===================================================== */

    const intervalo = setInterval(

      () => {

        if (

          ativo &&

          !navigator.onLine &&

          !registrandoRef.current

        ) {

          carregarEstadoOffline();
        }

      },

      30000
    );


    return () => {

      ativo = false;

      revisao++;

      clearInterval(intervalo);


      window.removeEventListener(
        "online",
        conexaoAlterada
      );


      window.removeEventListener(
        "offline",
        conexaoAlterada
      );
    };

  }, [

    funcionarioId,

    empresaId,

    atualizarContadorPendentes,

    carregarEstadoOffline,

    salvarEstadoOficialLocal,

    tentarSincronizar,

    abrirModal,

  ]);


  /* =======================================================
     REGISTRAR PONTO OFFLINE

     O novo offlinePonto.js grava a batida
     e atualiza a jornada na mesma transação.
  ======================================================= */

  async function baterPontoOffline(tipo) {

    if (
      !empresaId ||
      !funcionarioId
    ) {

      throw new Error(
        "Empresa ou funcionário não identificado."
      );
    }


    /* =====================================================
       CONSULTAR ESTADO ATUAL DO INDEXEDDB

       Não depender somente do state do React.
    ===================================================== */

    const estado =
      await buscarEstadoFuncionario(

        empresaId,

        funcionarioId

      );


    if (!estado) {

      throw new Error(
        "Funcionário ainda não preparado para o modo offline."
      );
    }


    if (
      estado.requer_atualizacao
    ) {

      throw new Error(

        estado.motivo ||

        "Atualize a jornada com o servidor."

      );
    }


    if (
      estado.permissoes?.[tipo] !== true
    ) {

      setPermissoes(

        estado.permissoes || {
          ...permissoesIniciais,
        }

      );

      throw new Error(
        "Esta batida não está liberada na jornada atual."
      );
    }


    /* =====================================================
       GRAVAR PONTO

       Só retorna após a transação ser concluída.
    ===================================================== */

    const ponto =
      await salvarPontoOffline({

        empresa_id:
          empresaId,

        funcionario_id:
          funcionarioId,

        funcionario_nome:
          funcionario.nome ||
          "Funcionário",

        tipo,

      });


    console.log(
      "Ponto gravado no IndexedDB:",
      ponto
    );


    /* =====================================================
       RECUPERAR NOVO ESTADO

       Não precisamos gravar novamente.
    ===================================================== */

    try {

      const novoEstado =
        await buscarEstadoFuncionario(

          empresaId,

          funcionarioId

        );


      setPermissoes(

        novoEstado?.permissoes || {

          ...permissoesIniciais,

        }

      );


      setModoOfflinePreparado(

        Boolean(

          novoEstado &&

          !novoEstado.requer_atualizacao

        )

      );

    } catch (error) {

      /*
        O ponto já foi gravado.
        Não transformar a falha de leitura
        posterior em falha da marcação.
      */

      console.warn(
        "Ponto salvo, mas não foi possível atualizar a tela:",
        error
      );

      setPermissoes({
        ...permissoesIniciais,
      });
    }


    await atualizarContadorPendentes();


    return ponto;
  }


  /* =======================================================
     REGISTRAR PONTO
  ======================================================= */

  async function baterPonto(tipo) {

    if (

      registrandoRef.current ||

      loadingStatus ||

      conflitoPendente

    ) {

      return;
    }


    if (
      permissoes[tipo] !== true
    ) {

      return;
    }


    if (
      !empresaId ||
      !funcionarioId
    ) {

      abrirModal(

        "Atenção",

        "Empresa ou funcionário não identificado.",

        true

      );

      return;
    }


    registrandoRef.current = true;

    setRegistrando(true);


    let registrado = false;

    let respostaOnlineRecebida = false;


    try {

      /* ===================================================
         REGISTRAR OFFLINE
      =================================================== */

      if (
        !navigator.onLine ||
        !online
      ) {

        setOnline(false);


        await baterPontoOffline(
          tipo
        );


        registrado = true;


        abrirModal(

          "Ponto salvo offline!",

          `${nomesBatidas[tipo]} registrada neste dispositivo. O ponto será enviado quando a conexão voltar.`,

          false

        );


        voltarAposBatida();

        return;
      }


      /* ===================================================
         REGISTRAR ONLINE
      =================================================== */

      let data;


      try {

        const resposta =
          await api.post(

            "/ponto/bater",

            {
              funcionario_id:
                funcionarioId,

              tipo,
            },

            {
              timeout: 10000,
            }

          );

        data = resposta.data;

        respostaOnlineRecebida = true;


      } catch (errorOnline) {

        /* =================================================
           RESPOSTA PERDIDA OU TEMPO ESGOTADO

           O servidor pode ter recebido a batida.

           Não criar automaticamente outra marcação
           sem a proteção de UUID compartilhado.
        ================================================= */

        if (
          erroDeConexao(errorOnline)
        ) {

          setOnline(false);

          throw new Error(

            "Não foi possível confirmar o registro no servidor. Confira a batida antes de tentar novamente, para evitar duplicidade."

          );
        }


        throw errorOnline;
      }


      /* ===================================================
         CONFERIR RESPOSTA
      =================================================== */

      if (
        data?.ok !== true
      ) {

        throw new Error(

          data?.error ||

          "O servidor não confirmou a marcação."

        );
      }


      registrado = true;

      setOnline(true);


      /* ===================================================
         SALVAR ESTADO OFICIAL

         Incluindo jornada_inicio_ms.
      =================================================== */

      const novasPermissoes =
        normalizarPermissoes(data);


      setPermissoes(
        novasPermissoes
      );


      await salvarEstadoOficialLocal(
        data
      );


      abrirModal(

        "Ponto registrado!",

        data?.message ||

        data?.mensagem ||

        `${nomesBatidas[tipo]} registrada com sucesso.`,

        false

      );


      voltarAposBatida();


    } catch (error) {

      console.error(
        "Erro ao registrar ponto:",
        error
      );


      if (
        error?.response?.data?.permissoes
      ) {

        setPermissoes(

          normalizarPermissoes(
            error.response.data
          )

        );
      }


      if (registrado) {

        abrirModal(

          "Ponto registrado!",

          "A batida foi registrada, mas não foi possível atualizar todas as informações da tela.",

          false

        );

        voltarAposBatida();

        return;
      }


      /*
        Quando não há confirmação de uma
        tentativa online, bloqueamos uma
        repetição imediata na mesma tela.
      */

      if (
        !respostaOnlineRecebida &&
        online
      ) {

        setPermissoes({
          ...permissoesIniciais,
        });
      }


      abrirModal(

        "Não foi possível confirmar",

        mensagemErro(

          error,

          "Erro ao registrar ponto."

        ),

        true

      );


    } finally {

      /*
        Após uma batida bem-sucedida,
        mantém os botões bloqueados até
        voltar à tela inicial.
      */

      if (!registrado) {

        registrandoRef.current = false;

        setRegistrando(false);
      }
    }
  }


  /* =======================================================
     CANCELAR
  ======================================================= */

  function voltar() {

    if (
      registrandoRef.current
    ) {

      return;
    }

    navigate("/ponto", {

      replace: true,

    });
  }


  /* =======================================================
     SEM FUNCIONÁRIO
  ======================================================= */

  if (
    !funcionarioId ||
    !empresaId
  ) {

    return null;
  }


  /* =======================================================
     CONFIGURAÇÃO DOS BOTÕES
  ======================================================= */

  const botoes = [

    {
      tipo: "entrada",
      classe: "entrada",
      texto: "Entrada",
      Icone: FaSignInAlt,
    },

    {
      tipo: "intervalo_inicio",
      classe: "intervalo",
      texto: "Intervalo",
      Icone: FaCoffee,
    },

    {
      tipo: "intervalo_fim",
      classe: "retorno",
      texto: "Retorno",
      Icone: FaUndoAlt,
    },

    {
      tipo: "saida",
      classe: "saida",
      texto: "Saída",
      Icone: FaSignOutAlt,
    },

  ];


  /* =======================================================
     JSX
  ======================================================= */

  return (

    <div
      className="batida"
      style={estiloBatida}
    >

      <main className="batida-container">


        {/* ================================================
            STATUS DA CONEXÃO
        ================================================ */}

        <div
          style={{
            width: "100%",
            display: "flex",
            justifyContent: "center",
            marginBottom: "14px",
          }}
        >

          <div
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "7px",
              padding: "7px 13px",
              borderRadius: "999px",
              fontSize: "13px",
              fontWeight: "700",

              background:

                online

                  ? "rgba(30, 150, 80, 0.15)"

                  : "rgba(220, 60, 60, 0.18)",

              color:

                online

                  ? "#1f8f50"

                  : "#c73535",

              border:

                online

                  ? "1px solid rgba(30, 150, 80, 0.25)"

                  : "1px solid rgba(220, 60, 60, 0.30)",
            }}
          >

            <FaWifi />

            {
              online
                ? "Online"
                : "Sem conexão com o servidor"
            }

          </div>

        </div>


        {/* ================================================
            PONTOS PENDENTES
        ================================================ */}

        {pontosPendentes > 0 && (

          <div
            style={{
              width: "100%",
              boxSizing: "border-box",
              marginBottom: "14px",
              padding: "10px 14px",
              borderRadius: "10px",
              textAlign: "center",
              fontSize: "13px",
              fontWeight: "700",
              background:
                "rgba(255, 193, 7, 0.15)",
              border:
                "1px solid rgba(255, 193, 7, 0.30)",
              color: "#8a6500",
            }}
          >

            {
              pontosPendentes === 1

                ? "1 ponto aguardando sincronização"

                : `${pontosPendentes} pontos aguardando sincronização`
            }

          </div>

        )}


        {/* ================================================
            CONFLITO DE SINCRONIZAÇÃO
        ================================================ */}

        {conflitoPendente && (

          <div
            style={{
              width: "100%",
              boxSizing: "border-box",
              padding: "12px",
              marginBottom: "14px",
              borderRadius: "10px",
              textAlign: "center",
              background:
                "rgba(220, 60, 60, 0.15)",
              color: "#c73535",
              fontSize: "13px",
              fontWeight: "700",
            }}
          >

            Existem registros pendentes que
            precisam ser conferidos.

          </div>

        )}


        {/* ================================================
            AVISO SOBRE JORNADA OFFLINE
        ================================================ */}

        {!online && mensagemOffline && (

          <div
            style={{
              width: "100%",
              boxSizing: "border-box",
              padding: "12px",
              marginBottom: "14px",
              borderRadius: "10px",
              textAlign: "center",
              background:
                "rgba(255, 193, 7, 0.15)",
              color: "#8a6500",
              fontSize: "13px",
              fontWeight: "700",
            }}
          >

            {mensagemOffline}

          </div>

        )}


        {/* ================================================
            CABEÇALHO
        ================================================ */}

        <div className="batida-cabecalho">

          <h2>

            Olá,{" "}

            <span>

              {
                funcionario.nome ||
                "Funcionário"
              }

            </span>

          </h2>


          <p>

            {

              loadingStatus

                ? "Verificando batidas disponíveis..."

                : conflitoPendente

                  ? "Aguardando conferência da sincronização."

                  : online

                    ? "Qual ponto deseja registrar?"

                    : modoOfflinePreparado

                      ? "Modo offline: escolha o ponto que deseja registrar."

                      : "Modo offline indisponível para este funcionário."

            }

          </p>

        </div>


        {/* ================================================
            BOTÕES DE BATIDA
        ================================================ */}

        <div className="botoes">

          {botoes.map(({

            tipo,

            classe,

            texto,

            Icone,

          }) => {

            const desabilitado =

              permissoes[tipo] !== true ||

              loadingStatus ||

              registrando ||

              conflitoPendente;


            return (

              <button

                key={tipo}

                type="button"

                className={

                  `btn ${classe} ${
                    desabilitado
                      ? "disabled"
                      : ""
                  }`

                }

                disabled={desabilitado}

                onClick={() =>
                  baterPonto(tipo)
                }

              >

                <Icone className="icon" />

                <span>
                  {texto}
                </span>

              </button>

            );
          })}

        </div>


        {/* ================================================
            CANCELAR
        ================================================ */}

        <button

          type="button"

          className="btn-voltar-batida"

          disabled={registrando}

          onClick={voltar}

        >

          Cancelar

        </button>

      </main>


      {/* ==================================================
          MODAL
      ================================================== */}

      {modalOpen && (

        <div

          className="modal-ponto"

          onClick={

            modalErro

              ? fecharModal

              : undefined

          }

        >

          <div

            className={

              `modal-box ${
                modalErro

                  ? "modal-box-erro"

                  : "modal-box-sucesso"
              }`

            }

            onClick={
              event =>
                event.stopPropagation()
            }

          >

            {modalErro ? (

              <FaExclamationCircle

                className="
                  modal-icon
                  modal-icon-erro
                "

              />

            ) : (

              <FaCheckCircle

                className="
                  modal-icon
                  modal-icon-sucesso
                "

              />

            )}


            <h3>
              {modalTitulo}
            </h3>


            <p>
              {modalTexto}
            </p>


            {modalErro && (

              <button

                type="button"

                className="modal-fechar"

                onClick={fecharModal}

              >

                Entendi

              </button>

            )}

          </div>

        </div>

      )}

    </div>

  );
}