/* =========================================================
   BANCO LOCAL DO TERMINAL DE PONTO — PONTO DEK
========================================================= */

const DB_NAME = "dek_ponto_offline";
const DB_VERSION = 1;

const STORE_PONTOS = "pontos_pendentes";
const STORE_ESTADOS = "estados_funcionarios";


/* =========================================================
   CONFIGURAÇÕES DA JORNADA
========================================================= */

const LIMITE_JORNADA_HORAS = 36;

const LIMITE_JORNADA_MS =
  LIMITE_JORNADA_HORAS * 60 * 60 * 1000;

const TIPOS_PERMITIDOS = [
  "entrada",
  "intervalo_inicio",
  "intervalo_fim",
  "saida",
];


/* =========================================================
   ABRIR BANCO
========================================================= */

function abrirBanco() {
  return new Promise((resolve, reject) => {

    const request = indexedDB.open(
      DB_NAME,
      DB_VERSION
    );

    request.onupgradeneeded = (event) => {

      const db = event.target.result;


      /* ===================================================
         PONTOS PENDENTES
      =================================================== */

      if (
        !db.objectStoreNames.contains(
          STORE_PONTOS
        )
      ) {

        const store = db.createObjectStore(
          STORE_PONTOS,
          {
            keyPath: "offline_uuid",
          }
        );

        store.createIndex(
          "funcionario_id",
          "funcionario_id",
          { unique: false }
        );

        store.createIndex(
          "status",
          "status",
          { unique: false }
        );

        store.createIndex(
          "horario_dispositivo",
          "horario_dispositivo",
          { unique: false }
        );
      }


      /* ===================================================
         ESTADO LOCAL DO FUNCIONÁRIO
      =================================================== */

      if (
        !db.objectStoreNames.contains(
          STORE_ESTADOS
        )
      ) {

        db.createObjectStore(
          STORE_ESTADOS,
          {
            keyPath: "chave",
          }
        );
      }
    };


    request.onsuccess = () => {

      const db = request.result;

      db.onversionchange = () => {
        db.close();
      };

      resolve(db);
    };


    request.onerror = () => {
      reject(request.error);
    };

  });
}


/* =========================================================
   EXECUTAR TRANSAÇÃO

   Somente confirma depois que o IndexedDB
   realmente concluir a gravação.
========================================================= */

async function executarTransacao(
  stores,
  modo,
  executar
) {

  const db = await abrirBanco();

  return new Promise((resolve, reject) => {

    let resultado;
    let erroOriginal = null;
    let transaction;

    try {

      transaction = db.transaction(
        stores,
        modo
      );

    } catch (error) {

      db.close();
      reject(error);
      return;
    }


    function definirResultado(valor) {
      resultado = valor;
    }


    function cancelar(error) {

      erroOriginal = error;

      try {
        transaction.abort();
      } catch {
        db.close();
        reject(error);
      }
    }


    transaction.oncomplete = () => {

      db.close();

      resolve(resultado);
    };


    transaction.onabort = () => {

      db.close();

      reject(
        erroOriginal ||
        transaction.error ||
        new Error(
          "Transação local cancelada."
        )
      );
    };


    transaction.onerror = () => {

      erroOriginal =
        erroOriginal ||
        transaction.error;
    };


    try {

      executar(
        transaction,
        definirResultado,
        cancelar
      );

    } catch (error) {

      cancelar(error);
    }

  });
}


/* =========================================================
   GERAR UUID
========================================================= */

function gerarUUID() {

  if (
    typeof crypto !== "undefined" &&
    typeof crypto.randomUUID === "function"
  ) {
    return crypto.randomUUID();
  }

  if (
    typeof crypto === "undefined" ||
    typeof crypto.getRandomValues !== "function"
  ) {
    throw new Error(
      "Não foi possível gerar um identificador seguro."
    );
  }

  const bytes = new Uint8Array(16);

  crypto.getRandomValues(bytes);

  bytes[6] =
    (bytes[6] & 0x0f) | 0x40;

  bytes[8] =
    (bytes[8] & 0x3f) | 0x80;

  const hex = Array.from(
    bytes,
    byte => byte.toString(16).padStart(2, "0")
  ).join("");

  return (
    `${hex.slice(0, 8)}-` +
    `${hex.slice(8, 12)}-` +
    `${hex.slice(12, 16)}-` +
    `${hex.slice(16, 20)}-` +
    `${hex.slice(20)}`
  );
}


/* =========================================================
   VALIDAR IDENTIFICADORES
========================================================= */

function validarId(valor, nome) {

  const id = Number(valor);

  if (
    !Number.isSafeInteger(id) ||
    id <= 0
  ) {
    throw new Error(
      `${nome} inválido.`
    );
  }

  return id;
}


/* =========================================================
   CHAVE DO ESTADO

   Separa empresa e funcionário.
========================================================= */

function chaveEstado(
  empresaId,
  funcionarioId
) {

  return (
    `${validarId(empresaId, "Empresa")}:` +
    `${validarId(funcionarioId, "Funcionário")}`
  );
}


/* =========================================================
   DATA/HORA LOCAL COM OFFSET

   Preserva a data e o horário original
   do dispositivo.
========================================================= */

export function criarIdentificacaoBatida() {
  return {
    offline_uuid: gerarUUID(),
    horario_dispositivo: new Date().toISOString(),
  };
}


/* =========================================================
   NORMALIZAR INÍCIO DA JORNADA
========================================================= */

function normalizarInicioJornada(valor) {

  if (
    valor === null ||
    valor === undefined ||
    valor === ""
  ) {
    return null;
  }

  const inicio = Number(valor);

  if (
    !Number.isSafeInteger(inicio) ||
    inicio <= 0
  ) {
    return null;
  }

  return inicio;
}


/* =========================================================
   PERMISSÕES BLOQUEADAS
========================================================= */

function permissoesBloqueadas() {

  return {
    entrada: false,
    intervalo_inicio: false,
    intervalo_fim: false,
    saida: false,
  };
}


/* =========================================================
   CALCULAR PRÓXIMAS PERMISSÕES

   Mesma sequência utilizada pelo backend.
========================================================= */

export function calcularPermissoesLocais(
  ultimaBatida
) {

  const permissoes =
    permissoesBloqueadas();


  if (!ultimaBatida) {

    permissoes.entrada = true;

    return permissoes;
  }


  switch (ultimaBatida) {

    case "entrada":

      permissoes.intervalo_inicio = true;

      permissoes.saida = true;

      break;


    case "intervalo_inicio":

      permissoes.intervalo_fim = true;

      break;


    case "intervalo_fim":

      permissoes.intervalo_inicio = true;

      permissoes.saida = true;

      break;


    case "saida":

      permissoes.entrada = true;

      break;


    default:

      // Estado desconhecido.
      // Não libera batidas automaticamente.

      break;
  }

  return permissoes;
}


/* =========================================================
   VALIDAR ESTADO DA JORNADA PELO HORÁRIO

   IMPORTANTE:

   - Não reinicia à meia-noite.
   - Não utiliza apenas a data atual.
   - Considera até 36 horas desde a entrada.
   - Preserva jornadas noturnas.
========================================================= */

function validarEstadoJornada(
  estado,
  referenciaMs = Date.now()
) {

  if (!estado) {
    return null;
  }

  const ultimaBatida =
    estado.ultima_batida || null;

  const inicioJornada =
    normalizarInicioJornada(
      estado.jornada_inicio_ms
    );


  /* =======================================================
     ESTADO COM TIPO DESCONHECIDO
  ======================================================= */

  if (
    ultimaBatida &&
    !TIPOS_PERMITIDOS.includes(
      ultimaBatida
    )
  ) {

    return {
      ...estado,

      permissoes:
        permissoesBloqueadas(),

      requer_atualizacao: true,

      jornada_expirada: false,

      motivo:
        "Estado da jornada desconhecido.",
    };
  }


  /* =======================================================
     JORNADA ENCERRADA OU SEM ENTRADA
  ======================================================= */

  if (
    !ultimaBatida ||
    ultimaBatida === "saida"
  ) {

    return {
      ...estado,

      jornada_inicio_ms: null,

      permissoes:
        calcularPermissoesLocais(
          ultimaBatida
        ),

      requer_atualizacao: false,

      jornada_expirada: false,

      motivo: null,
    };
  }


  /* =======================================================
     CACHE ANTIGO SEM HORÁRIO DA ENTRADA

     Não inventamos o horário de início.
     É necessário atualizar com o servidor.
  ======================================================= */

  if (inicioJornada === null) {

    return {
      ...estado,

      jornada_inicio_ms: null,

      permissoes:
        permissoesBloqueadas(),

      requer_atualizacao: true,

      jornada_expirada: false,

      motivo:
        "Jornada local sem horário de início. Conecte o terminal para atualizar.",
    };
  }


  /* =======================================================
     CALCULAR DURAÇÃO
  ======================================================= */

  const duracao =
    referenciaMs - inicioJornada;


  /* =======================================================
     HORÁRIO INCONSISTENTE
  ======================================================= */

  if (duracao < 0) {

    return {
      ...estado,

      permissoes:
        permissoesBloqueadas(),

      requer_atualizacao: true,

      jornada_expirada: false,

      motivo:
        "Horário do terminal inconsistente.",
    };
  }


  /* =======================================================
     JORNADA ULTRAPASSOU 36 HORAS

     Libera uma nova entrada.

     Não apaga as batidas pendentes.
     Não cria uma saída automaticamente.
  ======================================================= */

  if (duracao > LIMITE_JORNADA_MS) {

    return {
      ...estado,

      ultima_batida: null,

      jornada_inicio_ms: null,

      permissoes:
        calcularPermissoesLocais(null),

      requer_atualizacao: false,

      jornada_expirada: true,

      motivo:
        "A jornada anterior ultrapassou 36 horas.",
    };
  }


  /* =======================================================
     JORNADA VÁLIDA

     Continua normalmente, inclusive durante
     a madrugada e após a meia-noite.
  ======================================================= */

  return {
    ...estado,

    jornada_inicio_ms:
      inicioJornada,

    permissoes:
      calcularPermissoesLocais(
        ultimaBatida
      ),

    requer_atualizacao: false,

    jornada_expirada: false,

    motivo: null,
  };
}


/* =========================================================
   SALVAR ESTADO OFICIAL DO FUNCIONÁRIO

   Recebe o início da jornada enviado pelo
   backend no campo jornada_inicio_ms.
========================================================= */

export async function salvarEstadoFuncionario({

  empresa_id,

  funcionario_id,

  ultima_batida,

  permissoes,

  jornada_inicio_ms = null,

}) {

  const empresaId =
    validarId(empresa_id, "Empresa");

  const funcionarioId =
    validarId(
      funcionario_id,
      "Funcionário"
    );


  const ultimaBatida =
    ultima_batida || null;


  const jornadaAberta =
    Boolean(
      ultimaBatida &&
      ultimaBatida !== "saida"
    );


  const registro = {

    chave:
      chaveEstado(
        empresaId,
        funcionarioId
      ),

    empresa_id:
      empresaId,

    funcionario_id:
      funcionarioId,

    ultima_batida:
      ultimaBatida,

    permissoes:
      permissoes ||
      calcularPermissoesLocais(
        ultimaBatida
      ),

    jornada_inicio_ms:
      jornadaAberta
        ? normalizarInicioJornada(
            jornada_inicio_ms
          )
        : null,

    origem:
      "servidor",

    atualizado_em:
      new Date().toISOString(),
  };


  return executarTransacao(

    STORE_ESTADOS,

    "readwrite",

    (transaction, resultado) => {

      const store =
        transaction.objectStore(
          STORE_ESTADOS
        );

      store.put(registro);

      resultado(registro);
    }
  );
}


/* =========================================================
   BUSCAR ESTADO LOCAL DO FUNCIONÁRIO
========================================================= */

export async function buscarEstadoFuncionario(

  empresaId,

  funcionarioId

) {

  const chave =
    chaveEstado(
      empresaId,
      funcionarioId
    );


  const estado =
    await executarTransacao(

      STORE_ESTADOS,

      "readonly",

      (transaction, resultado) => {

        const store =
          transaction.objectStore(
            STORE_ESTADOS
          );

        const request =
          store.get(chave);

        request.onsuccess = () => {

          resultado(
            request.result || null
          );
        };
      }
    );


  /* =======================================================
     VALIDAR JORNADA ANTES DE LIBERAR OS BOTÕES
  ======================================================= */

  return validarEstadoJornada(
    estado
  );
}


/* =========================================================
   SALVAR PONTO OFFLINE

   A batida e o estado atualizado da jornada
   são gravados na mesma transação.

   Evita salvar a batida e perder a atualização
   do estado caso o aplicativo seja fechado.
========================================================= */

export async function salvarPontoOffline({
  empresa_id,
  funcionario_id,
  funcionario_nome,
  tipo,
  offline_uuid = null,
  horario_dispositivo = null,
}) {
  const empresaId =
    validarId(empresa_id, "Empresa");

  const funcionarioId =
    validarId(funcionario_id, "Funcionário");

  if (!TIPOS_PERMITIDOS.includes(tipo)) {
    throw new Error("Tipo de batida inválido.");
  }

  /* =====================================
     IDENTIFICAÇÃO COMPARTILHADA
  ===================================== */

  if (
    offline_uuid === null &&
    horario_dispositivo === null
  ) {
    const identificacao =
      criarIdentificacaoBatida();

    offline_uuid =
      identificacao.offline_uuid;

    horario_dispositivo =
      identificacao.horario_dispositivo;
  }

  const uuidRegex =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

  if (
    typeof offline_uuid !== "string" ||
    !uuidRegex.test(offline_uuid)
  ) {
    throw new Error("UUID da batida inválido.");
  }

  if (typeof horario_dispositivo !== "string") {
    throw new Error("Horário da batida inválido.");
  }

  const agora = new Date(horario_dispositivo);
  const agoraMs = agora.getTime();

  if (
    !Number.isFinite(agoraMs) ||
    agora.toISOString() !== horario_dispositivo
  ) {
    throw new Error("Horário da batida inválido.");
  }

  /* =====================================
     MONTAR REGISTRO
  ===================================== */

  const ponto = {
    offline_uuid,
    empresa_id: empresaId,
    funcionario_id: funcionarioId,
    funcionario_nome: funcionario_nome || null,
    tipo,
    horario_dispositivo,
    status: "pendente",
    criado_em: new Date().toISOString(),
  };

  return executarTransacao(
    [
      STORE_PONTOS,
      STORE_ESTADOS,
    ],

    "readwrite",

    (transaction, resultado, cancelar) => {

      const storePontos =
        transaction.objectStore(STORE_PONTOS);

      const storeEstados =
        transaction.objectStore(STORE_ESTADOS);

      const chave = chaveEstado(
        empresaId,
        funcionarioId
      );

      /* =====================================
         VERIFICAR UUID JÁ SALVO
      ===================================== */

      const consultaExistente =
        storePontos.get(offline_uuid);

      consultaExistente.onsuccess = () => {
        try {

          const existente =
            consultaExistente.result;

          if (existente) {
            const mesmoPonto =
              Number(existente.empresa_id) === empresaId &&
              Number(existente.funcionario_id) === funcionarioId &&
              existente.tipo === tipo &&
              new Date(
                existente.horario_dispositivo
              ).getTime() === agoraMs;

            if (!mesmoPonto) {
              cancelar(
                new Error(
                  "Conflito na identificação da batida."
                )
              );

              return;
            }

            resultado(existente);
            return;
          }

          /* =====================================
             BUSCAR ESTADO LOCAL
          ===================================== */

          const request =
            storeEstados.get(chave);

          request.onsuccess = () => {
            try {

              const estadoAnterior =
                validarEstadoJornada(
                  request.result || null,
                  agoraMs
                );

              if (!estadoAnterior) {
                cancelar(
                  new Error(
                    "Funcionário ainda não preparado para o modo offline."
                  )
                );

                return;
              }

              if (estadoAnterior.requer_atualizacao) {
                cancelar(
                  new Error(
                    estadoAnterior.motivo ||
                    "Atualize a jornada com o servidor."
                  )
                );

                return;
              }

              if (!estadoAnterior.permissoes?.[tipo]) {
                cancelar(
                  new Error(
                    "Esta batida não está liberada no estado atual da jornada."
                  )
                );

                return;
              }

              /* =====================================
                 INÍCIO DA JORNADA
              ===================================== */

              let inicioJornada =
                estadoAnterior.jornada_inicio_ms;

              if (tipo === "entrada") {
                inicioJornada = agoraMs;
              }

              if (tipo === "saida") {
                inicioJornada = null;
              }

              /* =====================================
                 ATUALIZAR ESTADO
              ===================================== */

              const novoEstado = {
                chave,
                empresa_id: empresaId,
                funcionario_id: funcionarioId,
                ultima_batida: tipo,

                permissoes:
                  calcularPermissoesLocais(tipo),

                jornada_inicio_ms:
                  inicioJornada,

                ultima_batida_ms:
                  agoraMs,

                ultimo_offline_uuid:
                  ponto.offline_uuid,

                origem: "offline",

                requer_atualizacao: false,

                jornada_expirada: false,

                atualizado_em:
                  new Date().toISOString(),
              };

              /* =====================================
                 GRAVAR PONTO E ESTADO JUNTOS
              ===================================== */

              storePontos.add(ponto);
              storeEstados.put(novoEstado);

              resultado(ponto);

            } catch (error) {
              cancelar(error);
            }
          };

        } catch (error) {
          cancelar(error);
        }
      };
    }
  );
}


/* =========================================================
   LISTAR PONTOS PENDENTES

   Mantém compatibilidade com o código atual.

   Também permite filtrar por empresa.
========================================================= */

export async function listarPontosPendentes(
  empresaId = null
) {

  const filtroEmpresa =
    empresaId === null
      ? null
      : validarId(
          empresaId,
          "Empresa"
        );


  return executarTransacao(

    STORE_PONTOS,

    "readonly",

    (transaction, resultado) => {

      const store =
        transaction.objectStore(
          STORE_PONTOS
        );

      const request =
        store.getAll();


      request.onsuccess = () => {

        const pontos =
          (request.result || [])

            .filter(ponto => {

              if (
                ponto.status !== "pendente"
              ) {

                return false;
              }

              if (
                filtroEmpresa !== null &&
                Number(ponto.empresa_id) !==
                  filtroEmpresa
              ) {

                return false;
              }

              return true;
            })

            .sort((a, b) => {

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


        resultado(pontos);
      };
    }
  );
}


/* =========================================================
   CONTAR PONTOS PENDENTES
========================================================= */

export async function contarPontosPendentes(
  empresaId = null
) {

  const pontos =
    await listarPontosPendentes(
      empresaId
    );

  return pontos.length;
}


/* =========================================================
   REMOVER PONTO JÁ SINCRONIZADO

   Deve ser chamada somente quando o backend
   confirmar o recebimento do UUID.
========================================================= */

export async function removerPontoOffline(
  offlineUuid
) {

  if (!offlineUuid) {

    throw new Error(
      "UUID da batida não informado."
    );
  }


  return executarTransacao(

    STORE_PONTOS,

    "readwrite",

    (transaction, resultado) => {

      const store =
        transaction.objectStore(
          STORE_PONTOS
        );

      store.delete(
        offlineUuid
      );

      resultado(true);
    }
  );
}


/* =========================================================
   ATUALIZAR ESTADO APÓS BATIDA OFFLINE

   Mantido para compatibilidade com o
   EscolherBatida.jsx atual.

   A atualização já acontece dentro de
   salvarPontoOffline, na mesma transação.
========================================================= */

export async function atualizarEstadoAposBatidaOffline({

  empresa_id,

  funcionario_id,

}) {

  return buscarEstadoFuncionario(

    empresa_id,

    funcionario_id

  );
}