import { api } from "./api";

import {
  listarPontosPendentes,
  removerPontoOffline,
  contarPontosPendentes,
} from "./offlinePonto";


/* =========================================================
   CONFIGURAÇÕES
========================================================= */

const LIMITE_POR_LOTE = 100;

const TIMEOUT_SINCRONIZACAO = 15000;

let sincronizacaoAtual = null;


/* =========================================================
   RECUPERAR SESSÃO DO TERMINAL
========================================================= */

function recuperarSessao() {

  try {

    const token =
      localStorage.getItem("token");

    const usuario = JSON.parse(
      localStorage.getItem("usuario") ||
      "null"
    );

    const empresaId =
      Number(usuario?.empresa_id);

    if (
      !token ||

      !usuario ||

      usuario.role !== "ponto_empresa" ||

      !Number.isSafeInteger(empresaId) ||

      empresaId <= 0
    ) {

      return null;
    }

    return {
      token,
      empresaId,
    };

  } catch {

    return null;
  }
}


/* =========================================================
   CONFERIR SE A SESSÃO CONTINUA A MESMA
========================================================= */

function mesmaSessao(sessao) {

  const atual =
    recuperarSessao();

  return Boolean(

    atual &&

    atual.token === sessao.token &&

    atual.empresaId === sessao.empresaId

  );
}


/* =========================================================
   RESULTADO INICIAL
========================================================= */

function criarResultado(empresaId = null) {

  return {

    ok: true,

    empresa_id: empresaId,

    recebidos: 0,

    sincronizados: 0,

    ja_sincronizados: 0,

    rejeitados: 0,

    erros: 0,

    pendentes: 0,

    parcial: false,

    resultados: [],
  };
}


/* =========================================================
   IDENTIFICAR TIPO DE ERRO
========================================================= */

function identificarErro(error) {

  const status =
    error?.response?.status;

  if (status === 401) {

    return "sessao_expirada";
  }

  if (status === 403) {

    return "sem_autorizacao";
  }

  if (status === 404) {

    return "rota_nao_encontrada";
  }

  if (status >= 500) {

    return "erro_servidor";
  }

  if (
    error?.code === "ECONNABORTED" ||

    error?.code === "ETIMEDOUT"
  ) {

    return "tempo_esgotado";
  }

  if (
    error?.isAxiosError &&
    !error.response
  ) {

    return "erro_rede";
  }

  if (status) {

    return "erro_http";
  }

  return "erro_local";
}


/* =========================================================
   VALIDAR RESPOSTA DO SERVIDOR

   Somente aceitamos confirmações referentes
   aos UUIDs enviados neste lote.
========================================================= */

function validarResposta(data, lote, empresaId) {
  if (
    data?.ok !== true ||
    Number(data.empresa_id) !== empresaId ||
    !Array.isArray(data.resultados)
  ) {
    throw new Error(
      "Resposta de sincronização inválida."
    );
  }

  const pontosEnviados = new Map(
    lote.map(ponto => [
      ponto.offline_uuid,
      ponto,
    ])
  );

  const uuidsRecebidos = new Set();

  const statusPermitidos = new Set([
    "sincronizado",
    "ja_sincronizado",
    "rejeitado",
    "erro",
  ]);

  for (const resultado of data.resultados) {
    const uuid = resultado?.offline_uuid;

    const pontoOriginal =
      pontosEnviados.get(uuid);

    if (
      !pontoOriginal ||
      uuidsRecebidos.has(uuid) ||
      !statusPermitidos.has(resultado.status)
    ) {
      throw new Error(
        "O servidor retornou uma confirmação inválida."
      );
    }

    const confirmado =
      resultado.status === "sincronizado" ||
      resultado.status === "ja_sincronizado";

    if (confirmado) {
      const pontoId = Number(resultado.ponto_id);

      if (
        !Number.isSafeInteger(pontoId) ||
        pontoId <= 0
      ) {
        throw new Error(
          "Confirmação sem identificação válida do ponto."
        );
      }

      if (
        resultado.funcionario_id != null &&
        Number(resultado.funcionario_id) !==
          Number(pontoOriginal.funcionario_id)
      ) {
        throw new Error(
          "Funcionário da confirmação inválido."
        );
      }

      if (
        resultado.tipo != null &&
        resultado.tipo !== pontoOriginal.tipo
      ) {
        throw new Error(
          "Tipo de batida da confirmação inválido."
        );
      }
    }

    uuidsRecebidos.add(uuid);
  }

  if (
    uuidsRecebidos.size !==
    pontosEnviados.size
  ) {
    throw new Error(
      "O servidor não confirmou todos os registros enviados."
    );
  }

  return data.resultados;
}


/* =========================================================
   EXECUTAR SINCRONIZAÇÃO

   - Filtra pela empresa autenticada.
   - Envia os pontos em ordem cronológica.
   - Divide em lotes de até 100 registros.
   - Preserva os horários originais.
========================================================= */

async function executarSincronizacao(sessao) {

  const empresaId =
    sessao.empresaId;

  const retorno =
    criarResultado(empresaId);


  try {

    /* =====================================================
       VERIFICAR CONEXÃO
    ===================================================== */

    if (!navigator.onLine) {

      return {

        ...retorno,

        ok: false,

        motivo: "offline",
      };
    }


    /* =====================================================
       BUSCAR SOMENTE OS PONTOS DA EMPRESA
    ===================================================== */

    const pontos =
      await listarPontosPendentes(
        empresaId
      );


    retorno.pendentes =
      pontos.length;


    if (!pontos.length) {

      return retorno;
    }


    console.log(
      "Iniciando sincronização:",
      {
        empresa_id: empresaId,
        total: pontos.length,
      }
    );


    /* =====================================================
       ORDENAR CRONOLOGICAMENTE
    ===================================================== */

    pontos.sort((a, b) => {

      return (

        new Date(
          a.horario_dispositivo
        ).getTime()

        -

        new Date(
          b.horario_dispositivo
        ).getTime()

      );
    });


    /* =====================================================
       PROCESSAR LOTES
    ===================================================== */

    for (

      let i = 0;

      i < pontos.length;

      i += LIMITE_POR_LOTE

    ) {

      /* ===================================================
         INTERNET CAIU DURANTE A SINCRONIZAÇÃO
      =================================================== */

      if (!navigator.onLine) {

        retorno.ok = false;

        retorno.motivo = "offline";

        break;
      }


      /* ===================================================
         SESSÃO FOI ALTERADA
      =================================================== */

      if (!mesmaSessao(sessao)) {

        retorno.ok = false;

        retorno.motivo =
          "sessao_alterada";

        break;
      }


      const lote = pontos.slice(

        i,

        i + LIMITE_POR_LOTE

      );


      /* ===================================================
         MONTAR PAYLOAD

         A empresa oficial continua vindo
         exclusivamente do JWT no backend.
      =================================================== */

      const payload = {

        pontos: lote.map(ponto => ({

          offline_uuid:
            ponto.offline_uuid,

          funcionario_id:
            ponto.funcionario_id,

          tipo:
            ponto.tipo,

          horario_dispositivo:
            ponto.horario_dispositivo,

        })),

      };


      /* ===================================================
         ENVIAR PARA O BACKEND
      =================================================== */

      const { data } = await api.post(

        "/ponto/sincronizar-offline",

        payload,

        {
          timeout:
            TIMEOUT_SINCRONIZACAO,
        }

      );


      /* ===================================================
         CONFERIR SESSÃO NOVAMENTE
      =================================================== */

      if (!mesmaSessao(sessao)) {

        retorno.ok = false;

        retorno.motivo =
          "sessao_alterada";

        break;
      }


      /* ===================================================
         VALIDAR RESPOSTA
      =================================================== */

      const resultados =
        validarResposta(

          data,

          lote,

          empresaId

        );


      retorno.recebidos +=
        resultados.length;


      /* ===================================================
         PROCESSAR RESULTADOS INDIVIDUAIS
      =================================================== */

      for (
        const resultado of resultados
      ) {

        retorno.resultados.push(
          resultado
        );


        /* ===============================================
           PONTO SINCRONIZADO COM SUCESSO
        =============================================== */

        if (
          resultado.status ===
          "sincronizado"
        ) {

          await removerPontoOffline(
            resultado.offline_uuid
          );

          retorno.sincronizados++;

          continue;
        }


        /* ===============================================
           PONTO JÁ EXISTE NO POSTGRESQL

           Evita duplicação.
        =============================================== */

        if (
          resultado.status ===
          "ja_sincronizado"
        ) {

          await removerPontoOffline(
            resultado.offline_uuid
          );

          retorno.ja_sincronizados++;

          continue;
        }


        /* ===============================================
           PONTO REJEITADO

           NÃO APAGAR.

           Preservamos o registro original
           para conferência e tratamento.
        =============================================== */

        if (
          resultado.status ===
          "rejeitado"
        ) {

          retorno.rejeitados++;


          console.warn(
            "Batida rejeitada:",
            {
              offline_uuid:
                resultado.offline_uuid,

              motivo:
                resultado.error,

              tipo:
                resultado.tipo_solicitado,

              ultima_batida:
                resultado.ultima_batida,
            }
          );

          continue;
        }


        /* ===============================================
           ERRO NO PROCESSAMENTO

           Mantém o ponto no IndexedDB
           para uma próxima tentativa.
        =============================================== */

        if (
          resultado.status ===
          "erro"
        ) {

          retorno.erros++;


          console.error(
            "Erro ao processar batida:",
            {
              offline_uuid:
                resultado.offline_uuid,

              motivo:
                resultado.error,
            }
          );
        }
      }
    }


  } catch (error) {

    retorno.ok = false;

    retorno.motivo =
      identificarErro(error);


    retorno.mensagem =

      error?.response?.data?.error ||

      error?.response?.data?.message ||

      error?.message ||

      "Não foi possível sincronizar os pontos.";


    console.error(
      "Falha na sincronização offline:",
      {
        motivo: retorno.motivo,
        mensagem: retorno.mensagem,
        status: error?.response?.status,
      }
    );


  } finally {

    /* =====================================================
       ATUALIZAR QUANTIDADE REAL DE PENDÊNCIAS
    ===================================================== */

    try {

      retorno.pendentes =
        await contarPontosPendentes(
          empresaId
        );

    } catch (error) {

      console.warn(
        "Não foi possível contar os pontos pendentes."
      );

      retorno.pendentes = null;

      retorno.ok = false;

      retorno.motivo =
        retorno.motivo ||
        "erro_contagem_local";
    }


    retorno.parcial = Boolean(

      retorno.rejeitados > 0 ||

      retorno.erros > 0 ||

      retorno.pendentes > 0 ||

      !retorno.ok

    );
  }


  /* =======================================================
     RESULTADO FINAL
  ======================================================= */

  console.log(
    "Resultado da sincronização offline:",
    {
      empresa_id: retorno.empresa_id,

      recebidos: retorno.recebidos,

      sincronizados:
        retorno.sincronizados,

      ja_sincronizados:
        retorno.ja_sincronizados,

      rejeitados:
        retorno.rejeitados,

      erros:
        retorno.erros,

      pendentes:
        retorno.pendentes,

      parcial:
        retorno.parcial,
    }
  );


  return retorno;
}


/* =========================================================
   SINCRONIZAR PONTOS OFFLINE

   Chamadas simultâneas da mesma sessão
   aguardam a mesma sincronização.

   Evita conflitos entre:

   - AppRouter;
   - EscolherBatida;
   - evento online;
   - intervalo de 30 segundos.
========================================================= */

export async function sincronizarPontosOffline() {

  const sessao =
    recuperarSessao();


  /* =======================================================
     TERMINAL SEM SESSÃO VÁLIDA
  ======================================================= */

  if (!sessao) {

    return {

      ...criarResultado(),

      ok: false,

      motivo: "sem_sessao",
    };
  }


  /* =======================================================
     JÁ EXISTE UMA SINCRONIZAÇÃO
  ======================================================= */

  if (sincronizacaoAtual) {

    const anterior =
      sincronizacaoAtual.sessao;


    if (

      anterior.token === sessao.token &&

      anterior.empresaId ===
        sessao.empresaId

    ) {

      return sincronizacaoAtual.promise;
    }


    return {

      ...criarResultado(
        sessao.empresaId
      ),

      ok: false,

      motivo:
        "outra_sessao_sincronizando",
    };
  }


  /* =======================================================
     INICIAR NOVA SINCRONIZAÇÃO
  ======================================================= */

  const operacao = {

    sessao,

    promise:
      executarSincronizacao(sessao),
  };


  sincronizacaoAtual =
    operacao;


  try {

    return await operacao.promise;

  } finally {

    if (
      sincronizacaoAtual === operacao
    ) {

      sincronizacaoAtual = null;
    }
  }
}