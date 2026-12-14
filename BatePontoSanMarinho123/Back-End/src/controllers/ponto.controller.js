const pool = require("../database/pool");
const { onlyDigits } = require("../utils/cpf");

const {
  registrarLog,
} = require("../services/log.service");

/* =========================================
   VALIDAR EMPRESA DO PONTO
========================================= */
async function buscarEmpresaAtiva(empresaId) {
  const id = Number(empresaId);

  if (!Number.isInteger(id) || id <= 0) {
    return null;
  }

  const { rows } = await pool.query(
    `
    SELECT
      id,
      nome,
      nome_fantasia,
      ativo
    FROM empresas
    WHERE id = $1
      AND ativo = true
    LIMIT 1
    `,
    [id]
  );

  return rows[0] || null;
}


/* =========================================
   BUSCAR FUNCIONÁRIO DA EMPRESA
========================================= */
async function buscarFuncionarioDaEmpresa(
  funcionarioId,
  empresaId
) {
  const { rows } = await pool.query(
    `
    SELECT
      id,
      nome,
      cpf,
      empresa_id,
      ativo
    FROM funcionarios
    WHERE id = $1
      AND empresa_id = $2
      AND ativo = TRUE
    LIMIT 1
    `,
    [
      funcionarioId,
      empresaId,
    ]
  );

  return rows[0] || null;
}

/* =========================================
   TIMEZONE
========================================= */
function agoraSP() {
  return new Date(
    new Date().toLocaleString(
      "en-US",
      {
        timeZone: "America/Sao_Paulo",
      }
    )
  );
}

function dataHojeISO() {
  const agora = agoraSP();

  const ano = agora.getFullYear();

  const mes = String(
    agora.getMonth() + 1
  ).padStart(2, "0");

  const dia = String(
    agora.getDate()
  ).padStart(2, "0");

  return `${ano}-${mes}-${dia}`;
}

function dataHoraAgoraSQL() {
  const agora = agoraSP();

  const data = dataHojeISO();

  const hora = String(
    agora.getHours()
  ).padStart(2, "0");

  const minuto = String(
    agora.getMinutes()
  ).padStart(2, "0");

  const segundo = String(
    agora.getSeconds()
  ).padStart(2, "0");

  return `${data} ${hora}:${minuto}:${segundo}`;
}


function montarDataHoraComDia(
  data,
  hora,
  adicionarDias = 0
) {
  if (!data || !hora) {
    return null;
  }

  let ano;
  let mes;
  let dia;

  if (String(data).includes("/")) {
    const partes =
      String(data).split("/");

    dia = Number(partes[0]);
    mes = Number(partes[1]);
    ano = Number(partes[2]);
  } else if (
    String(data).includes("-")
  ) {
    const partes =
      String(data).split("-");

    ano = Number(partes[0]);
    mes = Number(partes[1]);
    dia = Number(partes[2]);
  } else {
    return null;
  }

  if (
    !Number.isInteger(ano) ||
    !Number.isInteger(mes) ||
    !Number.isInteger(dia)
  ) {
    return null;
  }

  const dataObj = new Date(
    ano,
    mes - 1,
    dia,
    12,
    0,
    0
  );

  dataObj.setDate(
    dataObj.getDate() +
    adicionarDias
  );

  const anoFinal =
    dataObj.getFullYear();

  const mesFinal =
    String(
      dataObj.getMonth() + 1
    ).padStart(2, "0");

  const diaFinal =
    String(
      dataObj.getDate()
    ).padStart(2, "0");

  return (
    `${anoFinal}-${mesFinal}-${diaFinal} ` +
    `${hora}:00`
  );
}


function dataBRparaISO(dataBR) {
  if (!dataBR) {
    return null;
  }

  const [d, m, a] =
    String(dataBR).split("/");

  if (!d || !m || !a) {
    return null;
  }

  return (
    `${a}-` +
    `${String(m).padStart(2, "0")}-` +
    `${String(d).padStart(2, "0")}`
  );
}

function dataISOValida(valor) {
  if (
    typeof valor !== "string" ||
    !/^\d{4}-\d{2}-\d{2}$/.test(valor) ||
    valor.startsWith("0000-")
  ) {
    return false;
  }

  const data = new Date(
    `${valor}T00:00:00.000Z`
  );

  return (
    Number.isFinite(data.getTime()) &&
    data.toISOString().slice(0, 10) === valor
  );
}

function normalizarHora(valor) {
  if (!valor) return null;

  const texto = String(valor).trim();

  if (
    !/^([01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(texto)
  ) {
    return null;
  }

  return texto.slice(0, 5);
}


/* =========================================================
   BUSCAR TURNO ABERTO

   Regra compartilhada entre ONLINE e OFFLINE.

   - Limite de 36 horas desde a entrada.
   - Permite jornadas noturnas.
   - Permite múltiplos intervalos.
   - Considera o horário original da batida.
========================================================= */

async function buscarTurnoAberto(
  funcionarioId,
  empresaId,
  {
    referencia = dataHoraAgoraSQL(),
    executor = pool,
    incluirReferencia = true,
  } = {}
) {

  const { rows } = await executor.query(
    `
    WITH ultima_entrada AS (

      SELECT
        id,
        marcado_em

      FROM pontos

      WHERE funcionario_id = $1
        AND empresa_id = $2
        AND tipo = 'entrada'

        AND marcado_em >= (
          $3::timestamp -
          INTERVAL '36 hours'
        )

        AND (
          marcado_em < $3::timestamp

          OR (
            $4::boolean
            AND marcado_em = $3::timestamp
          )
        )

      ORDER BY
        marcado_em DESC,
        id DESC

      LIMIT 1

    )

    SELECT
      p.id,
      p.empresa_id,
      p.funcionario_id,
      p.tipo,
      p.marcado_em,

      (
        EXTRACT(
          EPOCH FROM (
            e.marcado_em
            AT TIME ZONE 'America/Sao_Paulo'
          )
        ) * 1000
      )::bigint AS jornada_inicio_ms

    FROM ultima_entrada e

    JOIN pontos p

      ON p.funcionario_id = $1
      AND p.empresa_id = $2

      AND (
        p.marcado_em,
        p.id
      ) >= (
        e.marcado_em,
        e.id
      )

      AND (
        p.marcado_em < $3::timestamp

        OR (
          $4::boolean
          AND p.marcado_em = $3::timestamp
        )
      )

    ORDER BY
      p.marcado_em ASC,
      p.id ASC
    `,
    [
      funcionarioId,
      empresaId,
      referencia,
      incluirReferencia,
    ]
  );


  /* =======================================================
     NENHUMA JORNADA ENCONTRADA
  ======================================================= */

  if (!rows.length) {
    return null;
  }


  /* =======================================================
     JORNADA JÁ ENCERRADA
  ======================================================= */

  const possuiSaida = rows.some(
    ponto => ponto.tipo === "saida"
  );

  if (possuiSaida) {
    return null;
  }


  /* =======================================================
     INÍCIO REAL DA JORNADA
  ======================================================= */

  const jornadaInicioMs = Number(
    rows[0].jornada_inicio_ms
  );


  /* =======================================================
     ORGANIZAR BATIDAS
  ======================================================= */

  const batidas = rows.map(
    ({
      jornada_inicio_ms,
      ...ponto
    }) => ponto
  );


  /* =======================================================
     RETORNAR JORNADA ABERTA
  ======================================================= */

  return {
    entrada: batidas[0],

    batidas,

    jornada_aberta: true,

    jornada_inicio_ms: jornadaInicioMs,
  };
}

/* =========================================
   PEGAR ÚLTIMA BATIDA
========================================= */
function obterUltimaBatidaDoTurno(
  turno
) {
  if (
    !turno ||
    !Array.isArray(turno.batidas) ||
    turno.batidas.length === 0
  ) {
    return null;
  }

  return turno.batidas[
    turno.batidas.length - 1
  ];
}/* =========================================================
   PERMISSÕES
========================================================= */
function getPermissoesPorUltimaBatida(
  ultimaBatida
) {
  const permissoes = {
    entrada: false,
    intervalo_inicio: false,
    intervalo_fim: false,
    saida: false,
  };

  if (!ultimaBatida) {
    permissoes.entrada = true;
    return permissoes;
  }

  switch (ultimaBatida) {
    case "entrada":
      permissoes.intervalo_inicio =
        true;

      permissoes.saida =
        true;
      break;

    case "intervalo_inicio":
      permissoes.intervalo_fim =
        true;
      break;

    case "intervalo_fim":
      permissoes.intervalo_inicio =
        true;

      permissoes.saida =
        true;
      break;

    case "saida":
      permissoes.entrada =
        true;
      break;

    default:
      permissoes.entrada =
        true;
  }

  return permissoes;
}


/* =========================================
   RESUMO PARA FRONTEND
========================================= */
function montarResumoBatidas(turno) {
  const resumo = {
    entrada: null,
    intervalo_inicio: null,
    intervalo_fim: null,
    saida: null,
  };

  if (
    !turno ||
    !Array.isArray(turno.batidas)
  ) {
    return resumo;
  }

  for (
    const ponto of turno.batidas
  ) {
    switch (ponto.tipo) {
      case "entrada":
        resumo.entrada =
          ponto.marcado_em;
        break;

      case "intervalo_inicio":
        resumo.intervalo_inicio =
          ponto.marcado_em;
        break;

      case "intervalo_fim":
        resumo.intervalo_fim =
          ponto.marcado_em;
        break;

      case "saida":
        resumo.saida =
          ponto.marcado_em;
        break;

      default:
        break;
    }
  }

  return resumo;
}

/* =========================================================
   STATUS DAS BATIDAS
========================================================= */
exports.statusBatidas =
  async (req, res) => {
    try {

      const funcionarioId =
        Number(
          req.params.funcionario_id
        );

      /*
        IMPORTANTE:
        empresa vem SEMPRE do JWT.
      */
      const empresaId =
        Number(
          req.user?.empresa_id
        );

      console.log(
        "========== STATUS BATIDAS =========="
      );

      console.log({
        funcionarioId,
        empresaId,
        user: req.user,
      });

      /* =====================================
         VALIDAÇÕES
      ===================================== */

      if (
        !Number.isInteger(
          funcionarioId
        ) ||
        funcionarioId <= 0
      ) {
        return res
          .status(400)
          .json({
            error:
              "Funcionário inválido.",
          });
      }

      if (
        !Number.isInteger(
          empresaId
        ) ||
        empresaId <= 0
      ) {
        return res
          .status(400)
          .json({
            error:
              "Empresa não informada.",
          });
      }

      /* =====================================
         EMPRESA
      ===================================== */

      const empresa =
        await buscarEmpresaAtiva(
          empresaId
        );

      if (!empresa) {
        return res
          .status(404)
          .json({
            error:
              "Empresa não encontrada ou desativada.",
          });
      }

      /* =====================================
         FUNCIONÁRIO
      ===================================== */

      const funcionario =
        await buscarFuncionarioDaEmpresa(
          funcionarioId,
          empresaId
        );

      if (!funcionario) {
        return res
          .status(404)
          .json({
            error:
              "Funcionário não encontrado.",
          });
      }

      /* =====================================
         TURNO
      ===================================== */

      const turno =
        await buscarTurnoAberto(
          funcionarioId,
          empresaId
        );

      const ultimaBatidaRegistro =
        obterUltimaBatidaDoTurno(
          turno
        );

      const ultimaBatida =
        ultimaBatidaRegistro?.tipo ||
        null;

      /* =====================================
         PERMISSÕES
      ===================================== */

      const permissoes =
        getPermissoesPorUltimaBatida(
          ultimaBatida
        );

      /* =====================================
         PRÓXIMA BATIDA
      ===================================== */

      let proximaBatida = null;

      if (permissoes.entrada) {
        proximaBatida =
          "entrada";
      } else if (
        permissoes.intervalo_fim
      ) {
        proximaBatida =
          "intervalo_fim";
      } else if (
        permissoes.intervalo_inicio
      ) {
        proximaBatida =
          "intervalo_inicio";
      } else if (
        permissoes.saida
      ) {
        proximaBatida =
          "saida";
      }

      const resumoBatidas =
        montarResumoBatidas(
          turno
        );

      console.log(
        "STATUS CALCULADO =>",
        {
          funcionario_id:
            funcionarioId,

          empresa_id:
            empresaId,

          turno_aberto:
            Boolean(turno),

          ultima_batida:
            ultimaBatida,

          permissoes,
        }
      );

      console.log(
        "====================================="
      );

      return res.json({
        ok: true,

        funcionario_id:
          funcionario.id,

        funcionario_nome:
          funcionario.nome,

        empresa_id:
          empresa.id,

        empresa_nome:
          empresa.nome_fantasia ||
          empresa.nome,

        turno_aberto:
          Boolean(turno),

        jornada_inicio_ms:
          turno?.jornada_inicio_ms ?? null,

        ultima_batida:
          ultimaBatida,

        proxima_batida:
          proximaBatida,

        permissoes,

        batidas:
          resumoBatidas,

        historico_turno:
          turno?.batidas || [],
      });

    } catch (err) {
      console.error(
        "Erro ao consultar status das batidas:",
        err
      );

      return res
        .status(500)
        .json({
          error:
            "Erro ao consultar status das batidas.",
        });
    }
  };

async function registrarBatidaOnline(
  funcionarioId,
  empresaId,
  tipoSolicitado = null,
  offlineUuid = null,
  horarioDispositivo = null
) {
  let dataHora = null;

  if (offlineUuid !== null || horarioDispositivo !== null) {
    const uuidRegex =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

    if (
      typeof offlineUuid !== "string" ||
      !uuidRegex.test(offlineUuid) ||
      typeof horarioDispositivo !== "string"
    ) {
      return {
        ok: false,
        status: 400,
        error: "Identificação da batida inválida.",
      };
    }

    dataHora = new Date(horarioDispositivo);

    if (
      !Number.isFinite(dataHora.getTime()) ||
      dataHora.toISOString() !== horarioDispositivo
    ) {
      return {
        ok: false,
        status: 400,
        error: "Horário do dispositivo inválido.",
      };
    }
  }

  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    const bloqueado = await bloquearFuncionario(
      client,
      funcionarioId,
      empresaId
    );

    if (!bloqueado) {
      await client.query("ROLLBACK");

      return {
        ok: false,
        status: 404,
        error: "Funcionário não encontrado nesta empresa.",
      };
    }

    const marcadoEm = dataHoraAgoraSQL();

    if (offlineUuid) {
      const confirmado =
        await buscarPontoOfflineConfirmado(
          client,
          offlineUuid,
          empresaId,
          funcionarioId,
          tipoSolicitado,
          dataHora
        );

      if (confirmado) {
        const turnoAtualizado =
          await buscarTurnoAberto(
            funcionarioId,
            empresaId,
            {
              executor: client,
              referencia: marcadoEm,
            }
          );

        await client.query("COMMIT");

        return {
          ok: true,
          repetido: true,
          tipo: confirmado.tipo,
          ponto: confirmado,
          turnoAtualizado,
        };
      }
    }

    const turno = await buscarTurnoAberto(
      funcionarioId,
      empresaId,
      {
        executor: client,
        referencia: marcadoEm,
      }
    );

    const ultimaBatida =
      obterUltimaBatidaDoTurno(turno)?.tipo || null;

    const permissoes =
      getPermissoesPorUltimaBatida(ultimaBatida);

    let tipo = tipoSolicitado;

    if (!tipo) {
      const sequencia = {
        entrada: "intervalo_inicio",
        intervalo_inicio: "intervalo_fim",
        intervalo_fim: "saida",
        saida: "entrada",
      };

      tipo = sequencia[ultimaBatida] || "entrada";
    }

    if (!permissoes[tipo]) {
      await client.query("ROLLBACK");

      return {
        ok: false,
        status: 403,
        error: "Esta batida não está liberada agora.",
        tipo_solicitado: tipo,
        ultima_batida: ultimaBatida,
        permissoes,
      };
    }

    const { rows } = await client.query(
      `
      INSERT INTO pontos (
        empresa_id,
        funcionario_id,
        tipo,
        marcado_em,
        offline_uuid,
        horario_dispositivo,
        origem,
        marcado_offline
      )

      VALUES (
        $1,
        $2,
        $3,
        $4::timestamp,
        $5::uuid,
        date_trunc(
          'second',
          $6::timestamptz AT TIME ZONE 'America/Sao_Paulo'
        ),
        'online',
        FALSE
      )

      ON CONFLICT (offline_uuid)
      WHERE offline_uuid IS NOT NULL
      DO NOTHING

      RETURNING
        id,
        empresa_id,
        funcionario_id,
        tipo,
        marcado_em
      `,
      [
        empresaId,
        funcionarioId,
        tipo,
        marcadoEm,
        offlineUuid,
        dataHora?.toISOString() || null,
      ]
    );

    if (!rows.length) {
      await client.query("ROLLBACK");

      return {
        ok: false,
        status: 409,
        error: "Conflito na identificação da batida.",
      };
    }

    const turnoAtualizado =
      await buscarTurnoAberto(
        funcionarioId,
        empresaId,
        {
          executor: client,
          referencia: marcadoEm,
        }
      );

    await client.query("COMMIT");

    return {
      ok: true,
      tipo,
      ponto: rows[0],
      turnoAtualizado,
    };

  } catch (err) {
    await client.query("ROLLBACK").catch(() => { });
    throw err;

  } finally {
    client.release();
  }
}
/* =========================================================
   BATER PONTO PELOS BOTÕES
========================================================= */
exports.bater =
  async (req, res) => {
    try {

      const funcionarioId =
        Number(
          req.body.funcionario_id
        );

      /*
        SEGURANÇA:

        empresa NÃO vem do body.
        Vem exclusivamente do JWT.
      */
      const empresaId =
        Number(
          req.user?.empresa_id
        );

      const tipo =
        String(
          req.body.tipo || ""
        )
          .trim()
          .toLowerCase();

      console.log(
        "========== BATER PONTO =========="
      );

      console.log({
        funcionarioId,
        empresaId,
        tipo,
        body: req.body,
        user: req.user,
      });

      /* =====================================
         VALIDAÇÕES
      ===================================== */

      if (
        !Number.isInteger(
          funcionarioId
        ) ||
        funcionarioId <= 0
      ) {
        return res
          .status(400)
          .json({
            error:
              "Funcionário inválido.",
          });
      }

      if (
        !Number.isInteger(
          empresaId
        ) ||
        empresaId <= 0
      ) {
        return res
          .status(400)
          .json({
            error:
              "Empresa não informada.",
          });
      }

      const tiposPermitidos = [
        "entrada",
        "intervalo_inicio",
        "intervalo_fim",
        "saida",
      ];

      if (
        !tiposPermitidos.includes(
          tipo
        )
      ) {
        return res
          .status(400)
          .json({
            error:
              "Tipo de ponto inválido.",
          });
      }

      /* =====================================
         EMPRESA
      ===================================== */

      const empresa =
        await buscarEmpresaAtiva(
          empresaId
        );

      if (!empresa) {
        return res
          .status(404)
          .json({
            error:
              "Empresa não encontrada ou desativada.",
          });
      }

      /* =====================================
         FUNCIONÁRIO

         Aqui garantimos também que o
         funcionário pertence à empresa
         do terminal autenticado.
      ===================================== */

      const funcionario =
        await buscarFuncionarioDaEmpresa(
          funcionarioId,
          empresaId
        );

      if (!funcionario) {
        return res
          .status(404)
          .json({
            error:
              "Funcionário não encontrado nesta empresa.",
          });
      }

      const resultado = await registrarBatidaOnline(
  funcionarioId,
  empresaId,
  tipo,
  req.body.offline_uuid,
  req.body.horario_dispositivo
);

if (!resultado.ok) {
  return res.status(resultado.status).json(resultado);
}

const ponto = resultado.ponto;

const nomesBatidas = {
  entrada: "Entrada",
  intervalo_inicio: "Início do intervalo",
  intervalo_fim: "Retorno do intervalo",
  saida: "Saída",
};

if (!resultado.repetido) {
  await registrarLog({
    req,
    empresa_id: empresaId,
    funcionario_id: funcionario.id,
    tipo: "PONTO",
    acao: `PONTO_${tipo.toUpperCase()}`,
    descricao:
      `${funcionario.nome} registrou ${nomesBatidas[tipo]}.`,

    dados: {
      ponto_id: ponto.id,
      funcionario_id: funcionario.id,
      funcionario_nome: funcionario.nome,
      tipo: ponto.tipo,
      marcado_em: ponto.marcado_em,
      origem: "terminal_botoes",
    },
  });
}
      /* =====================================
         RECALCULAR PELO BANCO
      ===================================== */

      const turnoAtualizado = resultado.turnoAtualizado;

      const ultimaAtualizadaRegistro =
        obterUltimaBatidaDoTurno(
          turnoAtualizado
        );

      const ultimaAtualizada =
        ultimaAtualizadaRegistro?.tipo ||
        null;

      const novasPermissoes =
        getPermissoesPorUltimaBatida(
          ultimaAtualizada
        );

      const novasBatidas =
        montarResumoBatidas(
          turnoAtualizado
        );

      console.log(
        "✅ PONTO REGISTRADO =>",
        {
          ponto,

          ultima_batida:
            ultimaAtualizada,

          permissoes:
            novasPermissoes,
        }
      );

      console.log(
        "================================="
      );

      return res
        .status(201)
        .json({
          ok: true,

          message:
            "Ponto registrado com sucesso.",

          empresa: {
            id:
              empresa.id,

            nome:
              empresa.nome_fantasia ||
              empresa.nome,
          },

          funcionario: {
            id:
              funcionario.id,

            nome:
              funcionario.nome,
          },

          ponto,

          ultima_batida:
            ultimaAtualizada,

          permissoes:
            novasPermissoes,

          batidas:
            novasBatidas,

          turno_aberto:
            Boolean(
              turnoAtualizado
            ),

          jornada_inicio_ms:
            turnoAtualizado?.jornada_inicio_ms ?? null,
        });

    } catch (err) {
      console.error(
        "Erro ao lançar ponto:",
        err
      );

      return res
        .status(500)
        .json({
          error:
            "Erro ao lançar ponto.",
        });
    }
  };


/* =========================================================
   BATER AUTOMATICAMENTE
========================================================= */
exports.auto =
  async (req, res) => {
    try {

      const funcionarioId =
        Number(
          req.body.funcionario_id
        );

      /*
        SEGURANÇA:

        empresa vem exclusivamente do JWT.
      */
      const empresaId =
        Number(
          req.user?.empresa_id
        );

      /* =====================================
         VALIDAÇÕES
      ===================================== */

      if (
        !Number.isInteger(
          funcionarioId
        ) ||
        funcionarioId <= 0
      ) {
        return res
          .status(400)
          .json({
            error:
              "Funcionário inválido.",
          });
      }

      if (
        !Number.isInteger(
          empresaId
        ) ||
        empresaId <= 0
      ) {
        return res
          .status(400)
          .json({
            error:
              "Empresa não informada.",
          });
      }

      /* =====================================
         EMPRESA
      ===================================== */

      const empresa =
        await buscarEmpresaAtiva(
          empresaId
        );

      if (!empresa) {
        return res
          .status(404)
          .json({
            error:
              "Empresa não encontrada ou desativada.",
          });
      }

      /* =====================================
         FUNCIONÁRIO
      ===================================== */

      const funcionario =
        await buscarFuncionarioDaEmpresa(
          funcionarioId,
          empresaId
        );

      if (!funcionario) {
        return res
          .status(404)
          .json({
            error:
              "Funcionário não encontrado nesta empresa.",
          });
      }

      const resultado = await registrarBatidaOnline(
  funcionarioId,
  empresaId,
  null,
  req.body.offline_uuid,
  req.body.horario_dispositivo
);

if (!resultado.ok) {
  return res.status(resultado.status).json(resultado);
}

const tipo = resultado.tipo;
const ponto = resultado.ponto;

const nomesBatidas = {
  entrada: "Entrada",
  intervalo_inicio: "Início do intervalo",
  intervalo_fim: "Retorno do intervalo",
  saida: "Saída",
};

if (!resultado.repetido) {
  await registrarLog({
    req,
    empresa_id: empresaId,
    funcionario_id: funcionario.id,
    tipo: "PONTO",
    acao: `PONTO_${tipo.toUpperCase()}`,
    descricao:
      `${funcionario.nome} registrou ${nomesBatidas[tipo]} automaticamente.`,

    dados: {
      ponto_id: ponto.id,
      funcionario_id: funcionario.id,
      funcionario_nome: funcionario.nome,
      tipo: ponto.tipo,
      marcado_em: ponto.marcado_em,
      origem: "automatico",
    },
  });
}
      /* =====================================
         RESPOSTA
      ===================================== */

      return res
        .status(201)
        .json({
          ok: true,

          message:
            "Ponto registrado com sucesso.",

          empresa: {
            id:
              empresa.id,

            nome:
              empresa.nome_fantasia ||
              empresa.nome,
          },

          funcionario: {
            id:
              funcionario.id,

            nome:
              funcionario.nome,
          },

          ponto,
        });

    } catch (err) {
      console.error(
        "Erro ao registrar ponto automático:",
        err
      );

      return res
        .status(500)
        .json({
          error:
            "Erro ao registrar ponto.",
        });
    }
  };

async function bloquearFuncionario(
  executor,
  funcionarioId,
  empresaId
) {
  const { rows } = await executor.query(
    `
    SELECT id
    FROM funcionarios
    WHERE id = $1
      AND empresa_id = $2
      AND ativo = TRUE
    FOR UPDATE
    `,
    [funcionarioId, empresaId]
  );

  return rows.length > 0;
}

async function executarComBloqueioFuncionario(
  funcionarioId,
  empresaId,
  operacao
) {
  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    const bloqueado = await bloquearFuncionario(
      client,
      funcionarioId,
      empresaId
    );

    if (!bloqueado) {
      await client.query("ROLLBACK");
      return null;
    }

    const resultado = await operacao(client);

    await client.query("COMMIT");

    return resultado;

  } catch (err) {
    await client.query("ROLLBACK").catch(() => { });
    throw err;

  } finally {
    client.release();
  }
}

/* =========================================================
   INSERIR PONTO MANUAL
========================================================= */
exports.inserirManual =
  async (req, res) => {
    try {

      const funcionarioId =
        Number(
          req.body.funcionario_id
        );

      /*
        SEGURANÇA:

        Como esta rota é do RH da empresa,
        NÃO usamos empresa_id enviado pelo frontend.

        A empresa vem exclusivamente do JWT.
      */
      const empresaId =
        Number(
          req.user?.empresa_id
        );

      const tipo =
        String(
          req.body.tipo || ""
        )
          .trim()
          .toLowerCase();

      let data =
        String(
          req.body.data || ""
        ).trim();

      const hora =
        String(
          req.body.hora || ""
        ).trim();

      /* =====================================
         ACEITAR DATA YYYY-MM-DD OU DD/MM/YYYY
      ===================================== */

      if (
        /^\d{2}\/\d{2}\/\d{4}$/.test(
          data
        )
      ) {
        data =
          dataBRparaISO(data);
      }

      /* =====================================
         VALIDAR FUNCIONÁRIO
      ===================================== */

      if (
        !Number.isInteger(
          funcionarioId
        ) ||
        funcionarioId <= 0
      ) {
        return res
          .status(400)
          .json({
            error:
              "Funcionário inválido.",
          });
      }

      /* =====================================
         VALIDAR EMPRESA
      ===================================== */

      if (
        !Number.isInteger(
          empresaId
        ) ||
        empresaId <= 0
      ) {
        return res
          .status(400)
          .json({
            error:
              "Empresa não informada.",
          });
      }

      /* =====================================
         VALIDAR TIPO
      ===================================== */

      const tiposPermitidos = [
        "entrada",
        "intervalo_inicio",
        "intervalo_fim",
        "saida",
      ];

      if (
        !tiposPermitidos.includes(
          tipo
        )
      ) {
        return res
          .status(400)
          .json({
            error:
              "Tipo de ponto inválido.",
          });
      }

      /* =====================================
    VALIDAR DATA
 ===================================== */

      if (!dataISOValida(data)) {
        return res.status(400).json({
          error: "Data inválida. Use YYYY-MM-DD.",
        });
      }
      /* =====================================
         VALIDAR HORA
      ===================================== */

      if (
        !/^([01]\d|2[0-3]):[0-5]\d$/.test(
          hora
        )
      ) {
        return res
          .status(400)
          .json({
            error:
              "Hora inválida. Use HH:MM.",
          });
      }

      /* =====================================
         EMPRESA
      ===================================== */

      const empresa =
        await buscarEmpresaAtiva(
          empresaId
        );

      if (!empresa) {
        return res
          .status(404)
          .json({
            error:
              "Empresa não encontrada ou desativada.",
          });
      }

      /* =====================================
         FUNCIONÁRIO DA EMPRESA
      ===================================== */

      const funcionario =
        await buscarFuncionarioDaEmpresa(
          funcionarioId,
          empresaId
        );

      if (!funcionario) {
        return res
          .status(404)
          .json({
            error:
              "Funcionário não encontrado nesta empresa.",
          });
      }

      /* =====================================
         MONTAR DATA/HORA
      ===================================== */

      const marcadoEm = `${data} ${hora}:00`;

      /* =====================================
         INSERIR PONTO
      ===================================== */

      const resultado = await executarComBloqueioFuncionario(
        funcionarioId,
        empresaId,

        client => client.query(
          `
    INSERT INTO pontos (
      empresa_id,
      funcionario_id,
      tipo,
      marcado_em,
      origem
    )

    VALUES (
      $1,
      $2,
      $3,
      $4::timestamp,
      'manual'
    )

    RETURNING
      id,
      empresa_id,
      funcionario_id,
      tipo,
      marcado_em
    `,
          [
            empresaId,
            funcionarioId,
            tipo,
            marcadoEm,
          ]
        )
      );

      if (!resultado) {
        return res.status(404).json({
          error: "Funcionário inativo ou não encontrado.",
        });
      }

      const ponto = resultado.rows[0];

      /* =====================================
         REGISTRAR LOG
      ===================================== */

      const nomesBatidas = {
        entrada:
          "Entrada",

        intervalo_inicio:
          "Início do intervalo",

        intervalo_fim:
          "Retorno do intervalo",

        saida:
          "Saída",
      };

      await registrarLog({
        req,

        empresa_id:
          empresaId,

        funcionario_id:
          funcionario.id,

        tipo:
          "PONTO",

        acao:
          "PONTO_MANUAL",

        descricao:
          `Ponto manual de ${funcionario.nome}: ${nomesBatidas[tipo]}.`,

        dados: {
          ponto_id:
            ponto.id,

          funcionario_id:
            funcionario.id,

          funcionario_nome:
            funcionario.nome,

          tipo:
            ponto.tipo,

          tipo_descricao:
            nomesBatidas[tipo],

          data,

          hora,

          marcado_em:
            ponto.marcado_em,

          origem:
            "manual_rh",
        },
      });

      /* =====================================
         RESPOSTA
      ===================================== */

      return res
        .status(201)
        .json({
          ok: true,

          message:
            "Ponto manual registrado com sucesso.",

          empresa: {
            id:
              empresa.id,

            nome:
              empresa.nome_fantasia ||
              empresa.nome,
          },

          funcionario: {
            id:
              funcionario.id,

            nome:
              funcionario.nome,
          },

          ponto,
        });

    } catch (err) {
      console.error(
        "Erro ao inserir ponto manual:",
        err
      );

      return res
        .status(500)
        .json({
          error:
            "Erro ao inserir ponto manual.",
        });
    }
  };

const SQL_PONTOS_DA_JORNADA = `
  SELECT
    p.id,
    p.tipo,
    p.marcado_em

  FROM pontos p

  LEFT JOIN LATERAL (
    SELECT
      a.tipo,
      a.marcado_em,
      a.data_referencia

    FROM pontos a

    WHERE a.empresa_id = p.empresa_id
      AND a.funcionario_id = p.funcionario_id
      AND a.tipo IN ('entrada', 'saida')

      AND a.marcado_em >= (
        p.marcado_em - INTERVAL '36 hours'
      )

      AND (a.marcado_em, a.id) <
          (p.marcado_em, p.id)

    ORDER BY
      a.marcado_em DESC,
      a.id DESC

    LIMIT 1

  ) anterior ON p.data_referencia IS NULL
    AND p.tipo IN (
    'intervalo_inicio',
    'intervalo_fim',
    'saida'
  )

  WHERE p.funcionario_id = $1
    AND p.empresa_id = $2

    AND COALESCE(
      p.data_referencia,

      CASE
        WHEN p.tipo = 'auto'
          THEN NULL::date

        WHEN anterior.tipo = 'entrada'
          THEN COALESCE(
            anterior.data_referencia,
            anterior.marcado_em::date
          )

        ELSE p.marcado_em::date
      END

    ) = $3::date
`;


async function excluirPontosDaJornada(
  executor,
  funcionarioId,
  empresaId,
  dataISO
) {
  return executor.query(
    `
    DELETE FROM pontos p

    USING (
      ${SQL_PONTOS_DA_JORNADA}
    ) jornada

    WHERE p.id = jornada.id
      AND p.funcionario_id = $1
      AND p.empresa_id = $2
    `,
    [
      funcionarioId,
      empresaId,
      dataISO,
    ]
  );
}

/* =========================================================
   AJUSTAR PONTO
========================================================= */
exports.ajustar =
  async (req, res) => {
    const client =
      await pool.connect();

    try {

      await client.query(
        "BEGIN"
      );

      const {
        funcionario_id,

        /*
          empresa_id não é mais utilizado
          como fonte de segurança.

          Mesmo que venha no body,
          a empresa verdadeira será a do JWT.
        */
        data,

        ids_originais = {},

        entrada,
        intervalo,
        retorno,
        saida,

        falta = false,
        folga = false,
        ferias = false,

        falta_justificada =
        false,

        justificativa_falta =
        "",

        feriado = false,
      } = req.body;

      /* =====================================
         IDs
      ===================================== */

      const funcionarioId = Number(funcionario_id);
      const empresaId = Number(req.user?.empresa_id);

      /* =====================================
         VALIDAR FUNCIONÁRIO
      ===================================== */

      if (
        !Number.isSafeInteger(funcionarioId) ||
        funcionarioId <= 0
      ) {
        await client.query("ROLLBACK");

        return res.status(400).json({
          error: "Funcionário inválido.",
        });
      }

      /* =====================================
         VALIDAR EMPRESA
      ===================================== */

      if (
        !Number.isSafeInteger(empresaId) ||
        empresaId <= 0
      ) {
        await client.query("ROLLBACK");

        return res.status(403).json({
          error: "Empresa não informada.",
        });
      }

      /* =====================================
         VALIDAR DATA
      ===================================== */

      const dataISO =
        /^\d{4}-\d{2}-\d{2}$/.test(String(data))
          ? String(data)
          : dataBRparaISO(data);

      if (!dataISOValida(dataISO)) {
        await client.query("ROLLBACK");

        return res.status(400).json({
          error: "Data inválida.",
        });
      }

      /* =====================================
         EMPRESA ATIVA
      ===================================== */

      const empresaResult = await client.query(
        `
  SELECT id, nome, nome_fantasia, ativo
  FROM empresas
  WHERE id = $1
    AND ativo = TRUE
  LIMIT 1
  `,
        [empresaId]
      );

      const empresa = empresaResult.rows[0];

      if (!empresa) {
        await client.query("ROLLBACK");

        return res.status(404).json({
          error: "Empresa não encontrada ou desativada.",
        });
      }

      /* =====================================
         VALIDAR E BLOQUEAR FUNCIONÁRIO
      ===================================== */

      const funcionarioResult = await client.query(
        `
  SELECT id, nome, cpf, empresa_id, ativo
  FROM funcionarios
  WHERE id = $1
    AND empresa_id = $2
    AND ativo = TRUE
  FOR UPDATE
  `,
        [funcionarioId, empresaId]
      );

      const funcionario = funcionarioResult.rows[0];

      if (!funcionario) {
        await client.query("ROLLBACK");

        return res.status(404).json({
          error: "Funcionário não encontrado nesta empresa.",
        });
      }

      /* =====================================
         NORMALIZAR BOOLEANOS
      ===================================== */

      const faltaBool =
        falta === true ||
        falta === "true" ||
        falta === 1 ||
        falta === "1";

      const folgaBool =
        folga === true ||
        folga === "true" ||
        folga === 1 ||
        folga === "1";

      const feriasBool =
        ferias === true ||
        ferias === "true" ||
        ferias === 1 ||
        ferias === "1";

      const faltaJustificadaBool =
        falta_justificada === true ||
        falta_justificada === "true" ||
        falta_justificada === 1 ||
        falta_justificada === "1";

      const feriadoBool =
        feriado === true ||
        feriado === "true" ||
        feriado === 1 ||
        feriado === "1";

      /* =====================================
         NÃO PERMITIR VÁRIAS SITUAÇÕES
         AO MESMO TEMPO
      ===================================== */

      const totalSituacoes =
        [
          faltaBool,
          folgaBool,
          feriasBool,
          faltaJustificadaBool,
        ].filter(Boolean).length;

      if (totalSituacoes > 1) {
        await client.query(
          "ROLLBACK"
        );

        return res
          .status(400)
          .json({
            error:
              "Marque apenas uma opção entre falta, folga, férias e falta justificada.",
          });
      }

      /* =====================================
         FALTA JUSTIFICADA PRECISA
         DE JUSTIFICATIVA
      ===================================== */

      if (
        faltaJustificadaBool &&
        !String(
          justificativa_falta || ""
        ).trim()
      ) {
        await client.query(
          "ROLLBACK"
        );

        return res
          .status(400)
          .json({
            error:
              "Informe a justificativa da falta.",
          });
      }

      /* =====================================
         HORÁRIOS
      ===================================== */

      const horas = {
        entrada:
          normalizarHora(
            entrada
          ),

        intervalo:
          normalizarHora(
            intervalo
          ),

        retorno:
          normalizarHora(
            retorno
          ),

        saida:
          normalizarHora(
            saida
          ),
      };

      const horariosRecebidos = [
        entrada,
        intervalo,
        retorno,
        saida,
      ];

      const possuiHorarioInvalido =
        horariosRecebidos.some(valor =>
          valor !== null &&
          valor !== undefined &&
          String(valor).trim() !== "" &&
          !normalizarHora(valor)
        );

      if (possuiHorarioInvalido) {
        await client.query("ROLLBACK");

        return res.status(400).json({
          error: "Um ou mais horários são inválidos.",
        });
      }

      /* =====================================
         IDS ORIGINAIS
      ===================================== */

      const entrada_id =
        Number(
          ids_originais?.entrada_id ||
          ids_originais?.entrada ||
          0
        ) || null;

      const intervalo_inicio_id =
        Number(
          ids_originais
            ?.intervalo_inicio_id ||
          ids_originais
            ?.intervalo_inicio ||
          0
        ) || null;

      const intervalo_fim_id =
        Number(
          ids_originais
            ?.intervalo_fim_id ||
          ids_originais
            ?.intervalo_fim ||
          0
        ) || null;

      const saida_id =
        Number(
          ids_originais?.saida_id ||
          ids_originais?.saida ||
          0
        ) || null;

      /* =====================================
         FUNÇÃO PARA VALIDAR SE O ID
         REALMENTE PERTENCE AO FUNCIONÁRIO
         E À EMPRESA
      ===================================== */

      async function validarPontoOriginal(
        pontoId,
        tipo
      ) {
        if (
          !Number.isSafeInteger(pontoId) ||
          pontoId <= 0
        ) {
          return null;
        }

        const { rows } = await client.query(
          `
    SELECT jornada.*

    FROM (
      ${SQL_PONTOS_DA_JORNADA}
    ) jornada

    WHERE jornada.id = $4
      AND jornada.tipo = $5

    LIMIT 1
    `,
          [
            funcionarioId,
            empresaId,
            dataISO,
            pontoId,
            tipo,
          ]
        );

        return rows[0] || null;
      }

      /* =====================================
         VALIDAR IDS RECEBIDOS
      ===================================== */

      const pontosOriginais = {
        entrada: await validarPontoOriginal(
          entrada_id,
          "entrada"
        ),

        intervalo_inicio: await validarPontoOriginal(
          intervalo_inicio_id,
          "intervalo_inicio"
        ),

        intervalo_fim: await validarPontoOriginal(
          intervalo_fim_id,
          "intervalo_fim"
        ),

        saida: await validarPontoOriginal(
          saida_id,
          "saida"
        ),
      };

      if (
        entrada_id &&
        !pontosOriginais.entrada
      ) {
        await client.query(
          "ROLLBACK"
        );

        return res
          .status(403)
          .json({
            error:
              "A entrada informada não pertence a este funcionário/empresa.",
          });
      }

      if (
        intervalo_inicio_id &&
        !pontosOriginais.intervalo_inicio
      ) {
        await client.query(
          "ROLLBACK"
        );

        return res
          .status(403)
          .json({
            error:
              "O intervalo informado não pertence a este funcionário/empresa.",
          });
      }

      if (
        intervalo_fim_id &&
        !pontosOriginais.intervalo_fim
      ) {
        await client.query(
          "ROLLBACK"
        );

        return res
          .status(403)
          .json({
            error:
              "O retorno informado não pertence a este funcionário/empresa.",
          });
      }

      if (
        saida_id &&
        !pontosOriginais.saida
      ) {
        await client.query(
          "ROLLBACK"
        );

        return res
          .status(403)
          .json({
            error:
              "A saída informada não pertence a este funcionário/empresa.",
          });
      }

      /* =====================================
         CASO SEJA:
         FALTA
         FOLGA
         FÉRIAS
         FALTA JUSTIFICADA
      ===================================== */

      if (
        faltaBool ||
        folgaBool ||
        feriasBool ||
        faltaJustificadaBool
      ) {
        /*
          Removemos somente as batidas que
          pertencem à jornada/data que está
          sendo ajustada.

          Janela de 36 horas mantém suporte
          aos funcionários da madrugada.
        */

        await excluirPontosDaJornada(
          client,
          funcionarioId,
          empresaId,
          dataISO
        );

        /* ===================================
           SALVAR SITUAÇÃO DO DIA
        =================================== */

        await client.query(
          `
          INSERT INTO faltas_ajustes (
            empresa_id,
            funcionario_id,
            data,

            falta,
            folga,
            ferias,

            falta_justificada,
            justificativa_falta,

            feriado,

            created_at,
            updated_at
          )

          VALUES (
            $1,
            $2,
            $3,

            $4,
            $5,
            $6,

            $7,
            $8,

            $9,

            NOW(),
            NOW()
          )

          ON CONFLICT (
            funcionario_id,
            data
          )

          DO UPDATE SET

            empresa_id =
              EXCLUDED.empresa_id,

            falta =
              EXCLUDED.falta,

            folga =
              EXCLUDED.folga,

            ferias =
              EXCLUDED.ferias,

            falta_justificada =
              EXCLUDED.falta_justificada,

            justificativa_falta =
              EXCLUDED.justificativa_falta,

            feriado =
              EXCLUDED.feriado,

            updated_at =
              NOW()
          `,
          [
            empresaId,
            funcionarioId,
            dataISO,

            faltaBool,
            folgaBool,
            feriasBool,

            faltaJustificadaBool,

            faltaJustificadaBool
              ? String(
                justificativa_falta
              ).trim()
              : null,

            feriadoBool,
          ]
        );

        await client.query(
          "COMMIT"
        );

        /* ===================================
           LOG
        =================================== */

        let situacao =
          "ajuste";

        if (faltaBool) {
          situacao = "falta";
        } else if (folgaBool) {
          situacao = "folga";
        } else if (feriasBool) {
          situacao = "férias";
        } else if (
          faltaJustificadaBool
        ) {
          situacao =
            "falta justificada";
        }

        await registrarLog({
          req,

          empresa_id:
            empresaId,

          funcionario_id:
            funcionario.id,

          tipo:
            "AJUSTE",

          acao:
            "AJUSTE_SITUACAO_DIA",

          descricao:
            `${funcionario.nome} teve o dia ${dataISO} marcado como ${situacao}.`,

          dados: {
            funcionario_id:
              funcionario.id,

            funcionario_nome:
              funcionario.nome,

            data:
              dataISO,

            falta:
              faltaBool,

            folga:
              folgaBool,

            ferias:
              feriasBool,

            falta_justificada:
              faltaJustificadaBool,

            justificativa_falta:
              faltaJustificadaBool
                ? String(
                  justificativa_falta
                ).trim()
                : null,

            feriado:
              feriadoBool,

            origem:
              "ajuste_rh",
          },
        });

        return res.json({
          ok: true,

          message:
            "Situação do dia atualizada com sucesso.",

          empresa: {
            id:
              empresa.id,

            nome:
              empresa.nome_fantasia ||
              empresa.nome,
          },

          funcionario: {
            id:
              funcionario.id,

            nome:
              funcionario.nome,
          },

          data:
            dataISO,

          situacao: {
            falta:
              faltaBool,

            folga:
              folgaBool,

            ferias:
              feriasBool,

            falta_justificada:
              faltaJustificadaBool,

            justificativa_falta:
              faltaJustificadaBool
                ? String(
                  justificativa_falta
                ).trim()
                : null,

            feriado:
              feriadoBool,
          },
        });
      }      /* =====================================
         AJUSTE NORMAL DOS HORÁRIOS
      ===================================== */

      /*
        Quando chegamos aqui, o dia não está
        marcado como:

        - falta
        - folga
        - férias
        - falta justificada

        Portanto podemos trabalhar com as
        batidas normalmente.
      */

      /* =====================================
         LIMPAR SITUAÇÕES ANTERIORES
      ===================================== */

      await client.query(
        `
        INSERT INTO faltas_ajustes (
          empresa_id,
          funcionario_id,
          data,

          falta,
          folga,
          ferias,

          falta_justificada,
          justificativa_falta,

          feriado,

          created_at,
          updated_at
        )

        VALUES (
          $1,
          $2,
          $3,

          false,
          false,
          false,

          false,
          NULL,

          $4,

          NOW(),
          NOW()
        )

        ON CONFLICT (
          funcionario_id,
          data
        )

        DO UPDATE SET

          empresa_id =
            EXCLUDED.empresa_id,

          falta =
            false,

          folga =
            false,

          ferias =
            false,

          falta_justificada =
            false,

          justificativa_falta =
            NULL,

          feriado =
            EXCLUDED.feriado,

          updated_at =
            NOW()
        `,
        [
          empresaId,
          funcionarioId,
          dataISO,
          feriadoBool,
        ]
      );

      /* =====================================
         FUNÇÃO PARA MONTAR DATA/HORA
         DO AJUSTE
      ===================================== */

      function montarDataHoraAjuste(
        hora,
        adicionarDia = false
      ) {
        if (!hora) {
          return null;
        }

        return montarDataHoraComDia(
          dataISO,
          hora,
          adicionarDia ? 1 : 0
        );
      }

      /* =====================================
         IDENTIFICAR VIRADA DE DIA

         Exemplo noturno:

         entrada   17:30
         intervalo 23:30
         retorno   00:30
         saída     05:30

         retorno e saída pertencem ao
         dia seguinte fisicamente, mas
         continuam na mesma jornada.
      ===================================== */

      function horaParaMinutos(
        hora
      ) {
        if (!hora) {
          return null;
        }

        const [
          h,
          m,
        ] =
          hora
            .split(":")
            .map(Number);

        if (
          !Number.isInteger(h) ||
          !Number.isInteger(m)
        ) {
          return null;
        }

        return (
          h * 60 +
          m
        );
      }

      const ordemHorarios = [
        {
          chave:
            "entrada",

          hora:
            horas.entrada,
        },

        {
          chave:
            "intervalo_inicio",

          hora:
            horas.intervalo,
        },

        {
          chave:
            "intervalo_fim",

          hora:
            horas.retorno,
        },

        {
          chave:
            "saida",

          hora:
            horas.saida,
        },
      ];

      let diaAtual = 0;
      let ultimoMinuto = null;

      const diasAdicionais = {
        entrada: 0,
        intervalo_inicio: 0,
        intervalo_fim: 0,
        saida: 0,
      };

      for (
        const item of ordemHorarios
      ) {
        if (!item.hora) {
          continue;
        }

        const minutoAtual =
          horaParaMinutos(
            item.hora
          );

        if (
          minutoAtual === null
        ) {
          continue;
        }

        /*
          Se o horário ficou menor que o
          anterior, significa que ocorreu
          uma virada de meia-noite.

          Exemplo:

          23:30 -> 00:30

          Nesse caso avançamos um dia.
        */

        if (
          ultimoMinuto !== null &&
          minutoAtual < ultimoMinuto
        ) {
          diaAtual++;
        }

        diasAdicionais[
          item.chave
        ] = diaAtual;

        ultimoMinuto =
          minutoAtual;
      }

      /* =====================================
         DATAS/HORAS FINAIS
      ===================================== */

      const dataHoraEntrada =
        horas.entrada
          ? montarDataHoraComDia(
            dataISO,
            horas.entrada,
            diasAdicionais.entrada
          )
          : null;

      const dataHoraIntervalo =
        horas.intervalo
          ? montarDataHoraComDia(
            dataISO,
            horas.intervalo,
            diasAdicionais
              .intervalo_inicio
          )
          : null;

      const dataHoraRetorno =
        horas.retorno
          ? montarDataHoraComDia(
            dataISO,
            horas.retorno,
            diasAdicionais
              .intervalo_fim
          )
          : null;

      const dataHoraSaida =
        horas.saida
          ? montarDataHoraComDia(
            dataISO,
            horas.saida,
            diasAdicionais.saida
          )
          : null;

      /* =====================================
         ATUALIZAR OU INSERIR UMA BATIDA
      ===================================== */

      async function salvarBatida({
        pontoOriginal,
        tipo,
        dataHora,
      }) {
        /* =================================
           SE NÃO HÁ HORÁRIO

           Se existia uma batida original,
           removemos.

           Se não existia, não fazemos nada.
        ================================= */

        if (!dataHora) {
          if (pontoOriginal?.id) {
            await client.query(
              `
              DELETE FROM pontos

              WHERE id = $1
                AND funcionario_id = $2
                AND empresa_id = $3
              `,
              [
                pontoOriginal.id,
                funcionarioId,
                empresaId,
              ]
            );
          }

          return null;
        }

        /* =================================
           ATUALIZAR BATIDA EXISTENTE
        ================================= */

        if (pontoOriginal?.id) {
          const { rows } =
            await client.query(
              `
              UPDATE pontos

              SET
                tipo = $1,
                marcado_em =
                  $2::timestamp

              WHERE id = $3
                AND funcionario_id = $4
                AND empresa_id = $5

              RETURNING
                id,
                empresa_id,
                funcionario_id,
                tipo,
                marcado_em
              `,
              [
                tipo,
                dataHora,
                pontoOriginal.id,
                funcionarioId,
                empresaId,
              ]
            );

          return rows[0] || null;
        }

        /* =================================
           INSERIR NOVA BATIDA
        ================================= */

        const { rows } =
          await client.query(
            `
            INSERT INTO pontos (
              empresa_id,
              funcionario_id,
              tipo,
              marcado_em,
              origem
            )

            VALUES (
              $1,
              $2,
              $3,
              $4::timestamp,
              'manual'
            )

            RETURNING
              id,
              empresa_id,
              funcionario_id,
              tipo,
              marcado_em
            `,
            [
              empresaId,
              funcionarioId,
              tipo,
              dataHora,
            ]
          );

        return rows[0] || null;
      }

      /* =====================================
         SALVAR AS QUATRO BATIDAS
      ===================================== */

      const pontoEntrada =
        await salvarBatida({
          pontoOriginal:
            pontosOriginais.entrada,

          tipo:
            "entrada",

          dataHora:
            dataHoraEntrada,
        });

      const pontoIntervalo =
        await salvarBatida({
          pontoOriginal:
            pontosOriginais
              .intervalo_inicio,

          tipo:
            "intervalo_inicio",

          dataHora:
            dataHoraIntervalo,
        });

      const pontoRetorno =
        await salvarBatida({
          pontoOriginal:
            pontosOriginais
              .intervalo_fim,

          tipo:
            "intervalo_fim",

          dataHora:
            dataHoraRetorno,
        });

      const pontoSaida =
        await salvarBatida({
          pontoOriginal:
            pontosOriginais.saida,

          tipo:
            "saida",

          dataHora:
            dataHoraSaida,
        });

      /* =====================================
         COMMIT
      ===================================== */

      await client.query(
        "COMMIT"
      );

      /* =====================================
         LOG DO AJUSTE
      ===================================== */

      await registrarLog({
        req,

        empresa_id:
          empresaId,

        funcionario_id:
          funcionario.id,

        tipo:
          "AJUSTE",

        acao:
          "AJUSTE_PONTO",

        descricao:
          `Ponto de ${funcionario.nome} ajustado em ${dataISO}.`,

        dados: {
          funcionario_id:
            funcionario.id,

          funcionario_nome:
            funcionario.nome,

          data:
            dataISO,

          entrada:
            dataHoraEntrada,

          intervalo_inicio:
            dataHoraIntervalo,

          intervalo_fim:
            dataHoraRetorno,

          saida:
            dataHoraSaida,

          feriado:
            feriadoBool,

          origem:
            "ajuste_rh",
        },
      });

      /* =====================================
         RESPOSTA
      ===================================== */

      return res.json({
        ok: true,

        message:
          "Ponto ajustado com sucesso.",

        empresa: {
          id:
            empresa.id,

          nome:
            empresa.nome_fantasia ||
            empresa.nome,
        },

        funcionario: {
          id:
            funcionario.id,

          nome:
            funcionario.nome,
        },

        data:
          dataISO,

        pontos: {
          entrada:
            pontoEntrada,

          intervalo_inicio:
            pontoIntervalo,

          intervalo_fim:
            pontoRetorno,

          saida:
            pontoSaida,
        },

        horarios: {
          entrada:
            dataHoraEntrada,

          intervalo_inicio:
            dataHoraIntervalo,

          intervalo_fim:
            dataHoraRetorno,

          saida:
            dataHoraSaida,
        },

        feriado:
          feriadoBool,
      });

    } catch (err) {
      /* =====================================
         ROLLBACK
      ===================================== */

      try {
        await client.query(
          "ROLLBACK"
        );
      } catch (
      rollbackError
      ) {
        console.error(
          "Erro no rollback do ajuste:",
          rollbackError
        );
      }

      console.error(
        "Erro ao ajustar ponto:",
        err
      );

      return res
        .status(500)
        .json({
          error:
            "Erro ao ajustar ponto.",
        });

    } finally {
      client.release();
    }
  };


/* =========================================================
   LIMPAR BATIDAS DO DIA
========================================================= */
exports.limparBatidasDoDia =
  async (req, res) => {
    try {

      const funcionarioId =
        Number(
          req.body.funcionario_id
        );

      /*
        SEGURANÇA:

        empresa vem exclusivamente
        do usuário RH autenticado.
      */
      const empresaId =
        Number(
          req.user?.empresa_id
        );

      let data =
        String(
          req.body.data || ""
        ).trim();

      /* =====================================
         VALIDAR FUNCIONÁRIO
      ===================================== */

      if (
        !Number.isInteger(
          funcionarioId
        ) ||
        funcionarioId <= 0
      ) {
        return res
          .status(400)
          .json({
            error:
              "Funcionário inválido.",
          });
      }

      /* =====================================
         VALIDAR EMPRESA
      ===================================== */

      if (
        !Number.isInteger(
          empresaId
        ) ||
        empresaId <= 0
      ) {
        return res
          .status(400)
          .json({
            error:
              "Empresa não informada.",
          });
      }

      /* =====================================
   NORMALIZAR DATA
===================================== */

      if (/^\d{2}\/\d{2}\/\d{4}$/.test(data)) {
        data = dataBRparaISO(data);
      }

      if (!dataISOValida(data)) {
        return res.status(400).json({
          error: "Data inválida.",
        });
      }

      const dataISO = data;

      /* =====================================
         EMPRESA
      ===================================== */

      const empresa =
        await buscarEmpresaAtiva(
          empresaId
        );

      if (!empresa) {
        return res
          .status(404)
          .json({
            error:
              "Empresa não encontrada ou desativada.",
          });
      }

      /* =====================================
         FUNCIONÁRIO
      ===================================== */

      const funcionario =
        await buscarFuncionarioDaEmpresa(
          funcionarioId,
          empresaId
        );

      if (!funcionario) {
        return res
          .status(404)
          .json({
            error:
              "Funcionário não encontrado nesta empresa.",
          });
      }

      /* =====================================
         REMOVER BATIDAS

         Mantemos uma janela de 36 horas
         porque uma jornada noturna pode
         começar no dia selecionado e
         terminar na madrugada seguinte.
      ===================================== */

      const result = await executarComBloqueioFuncionario(
        funcionarioId,
        empresaId,

        client => excluirPontosDaJornada(
          client,
          funcionarioId,
          empresaId,
          dataISO
        )
      );

      if (!result) {
        return res.status(404).json({
          error: "Funcionário inativo ou não encontrado.",
        });
      }

      /* =====================================
         LOG DA EXCLUSÃO
      ===================================== */

      await registrarLog({
        req,

        empresa_id:
          empresaId,

        funcionario_id:
          funcionario.id,

        tipo:
          "PONTO",

        acao:
          "BATIDAS_REMOVIDAS",

        descricao:
          `${result.rowCount || 0} batida(s) de ${funcionario.nome} foram removidas.`,

        dados: {
          funcionario_id:
            funcionario.id,

          funcionario_nome:
            funcionario.nome,

          data_referencia:
            dataISO,

          quantidade:
            result.rowCount ||
            0,

          origem:
            "limpar_dia_rh",
        },
      });

      return res.json({
        ok: true,

        empresa_id:
          empresaId,

        funcionario_id:
          funcionarioId,

        data:
          dataISO,

        removidas:
          result.rowCount ||
          0,

        message:
          "Batidas do dia removidas com sucesso.",
      });

    } catch (err) {
      console.error(
        "Erro ao limpar batidas do dia:",
        err
      );

      return res
        .status(500)
        .json({
          error:
            "Erro ao limpar batidas do dia.",
        });
    }
  };


/* =========================================================
   LANÇAR HORÁRIO PADRÃO NO MÊS
========================================================= */
exports.lancarHorarioPadraoMes =
  async (req, res) => {
    const client =
      await pool.connect();

    try {

      await client.query(
        "BEGIN"
      );

      const {
        funcionario_id,
        mes,
        ano,
      } = req.body;

      const funcionarioId =
        Number(
          funcionario_id
        );

      /*
        SEGURANÇA:

        empresa NÃO vem do body.
        Vem exclusivamente do JWT do RH.
      */
      const empresaId =
        Number(
          req.user?.empresa_id
        );

      const mesNum =
        Number(mes);

      const anoNum =
        Number(ano);

      /* =====================================
         VALIDAR FUNCIONÁRIO
      ===================================== */

      if (
        !Number.isInteger(
          funcionarioId
        ) ||
        funcionarioId <= 0
      ) {
        await client.query(
          "ROLLBACK"
        );

        return res
          .status(400)
          .json({
            error:
              "Funcionário inválido.",
          });
      }

      /* =====================================
         VALIDAR EMPRESA
      ===================================== */

      if (
        !Number.isInteger(
          empresaId
        ) ||
        empresaId <= 0
      ) {
        await client.query(
          "ROLLBACK"
        );

        return res
          .status(400)
          .json({
            error:
              "Empresa não informada.",
          });
      }

      /* =====================================
         VALIDAR MÊS / ANO
      ===================================== */

      if (
        !Number.isInteger(
          mesNum
        ) ||
        !Number.isInteger(
          anoNum
        )
      ) {
        await client.query(
          "ROLLBACK"
        );

        return res
          .status(400)
          .json({
            error:
              "Mês e ano são obrigatórios.",
          });
      }

      if (
        mesNum < 1 ||
        mesNum > 12
      ) {
        await client.query(
          "ROLLBACK"
        );

        return res
          .status(400)
          .json({
            error:
              "Mês inválido.",
          });
      }

      /* =====================================
         EMPRESA
      ===================================== */

      const {
        rows: empresas,
      } =
        await client.query(
          `
          SELECT
            id,
            nome,
            nome_fantasia,
            ativo

          FROM empresas

          WHERE id = $1
            AND ativo = TRUE

          LIMIT 1
          `,
          [
            empresaId,
          ]
        );

      if (!empresas.length) {
        await client.query(
          "ROLLBACK"
        );

        return res
          .status(404)
          .json({
            error:
              "Empresa não encontrada ou desativada.",
          });
      }

      const empresa =
        empresas[0];

      /* =====================================
    VALIDAR E BLOQUEAR FUNCIONÁRIO
 ===================================== */

      const { rows: funcionarios } =
        await client.query(
          `
    SELECT
      id,
      empresa_id,
      nome,
      chegada,
      intervalo_inicio,
      intervalo_fim,
      saida

    FROM funcionarios

    WHERE id = $1
      AND empresa_id = $2
      AND ativo = TRUE

    LIMIT 1
    FOR UPDATE
    `,
          [funcionarioId, empresaId]
        );

      if (!funcionarios.length) {
        await client.query("ROLLBACK");

        return res.status(404).json({
          error: "Funcionário não encontrado nesta empresa.",
        });
      }

      const funcionario = funcionarios[0];
      /* =====================================
         HORÁRIO PADRÃO
      ===================================== */

      const horaEntrada =
        normalizarHora(
          funcionario.chegada
        );

      const horaIntervaloInicio =
        normalizarHora(
          funcionario.intervalo_inicio
        );

      const horaIntervaloFim =
        normalizarHora(
          funcionario.intervalo_fim
        );

      const horaSaida =
        normalizarHora(
          funcionario.saida
        );

      if (
        !horaEntrada ||
        !horaIntervaloInicio ||
        !horaIntervaloFim ||
        !horaSaida
      ) {
        await client.query(
          "ROLLBACK"
        );

        return res
          .status(400)
          .json({
            error:
              "O funcionário não possui horário padrão completo cadastrado.",
          });
      }      /* =====================================
         CONVERTER HORA PARA MINUTOS
      ===================================== */

      function horaParaMinutos(
        hora
      ) {
        if (!hora) {
          return null;
        }

        const [
          h,
          m,
        ] =
          hora
            .split(":")
            .map(Number);

        if (
          !Number.isInteger(h) ||
          !Number.isInteger(m)
        ) {
          return null;
        }

        return (
          h * 60 +
          m
        );
      }

      /* =====================================
         CALCULAR VIRADA DE DIA

         Exemplo:

         Entrada   17:30 -> dia 0
         Intervalo 23:30 -> dia 0
         Retorno   00:30 -> dia 1
         Saída     05:30 -> dia 1

         Dessa forma a jornada continua
         pertencendo ao dia da entrada.
      ===================================== */

      const horariosMinutos = [
        horaParaMinutos(
          horaEntrada
        ),

        horaParaMinutos(
          horaIntervaloInicio
        ),

        horaParaMinutos(
          horaIntervaloFim
        ),

        horaParaMinutos(
          horaSaida
        ),
      ];

      const diasAdicionais = [
        0,
        0,
        0,
        0,
      ];

      let ultimoAbsoluto =
        horariosMinutos[0];

      for (
        let i = 1;
        i <
        horariosMinutos.length;
        i++
      ) {
        let atual =
          horariosMinutos[i];

        /*
          Enquanto o horário atual estiver
          cronologicamente antes do anterior,
          avançamos um dia.
        */
        while (
          atual <
          ultimoAbsoluto
        ) {
          atual +=
            24 * 60;
        }

        diasAdicionais[i] =
          Math.floor(
            atual /
            (24 * 60)
          );

        ultimoAbsoluto =
          atual;
      }

      const [
        diaEntrada,
        diaIntervaloInicio,
        diaIntervaloFim,
        diaSaida,
      ] =
        diasAdicionais;

      console.log(
        "========== HORÁRIO PADRÃO =========="
      );

      console.log({
        funcionario_id:
          funcionarioId,

        funcionario:
          funcionario.nome,

        empresa_id:
          empresaId,

        horario: {
          entrada:
            horaEntrada,

          intervalo_inicio:
            horaIntervaloInicio,

          intervalo_fim:
            horaIntervaloFim,

          saida:
            horaSaida,
        },

        dias_adicionais: {
          entrada:
            diaEntrada,

          intervalo_inicio:
            diaIntervaloInicio,

          intervalo_fim:
            diaIntervaloFim,

          saida:
            diaSaida,
        },
      });

      console.log(
        "====================================="
      );

      /* =====================================
         QUANTIDADE DE DIAS DO MÊS
      ===================================== */

      const diasNoMes =
        new Date(
          anoNum,
          mesNum,
          0
        ).getDate();

      let diasInseridos = 0;
      let diasIgnorados = 0;

      const detalhes = [];

      /* =====================================
         PERCORRER TODOS OS DIAS
      ===================================== */

      for (
        let dia = 1;
        dia <= diasNoMes;
        dia++
      ) {
        const dataISO =
          `${anoNum}-` +
          `${String(
            mesNum
          ).padStart(2, "0")}-` +
          `${String(
            dia
          ).padStart(2, "0")}`;

        /* ===================================
           VERIFICAR SE JÁ EXISTE ENTRADA
           PARA ESTA JORNADA
        =================================== */

        const {
          rows: pontosExistentes,
        } =
          await client.query(
            `
            SELECT
              id

            FROM pontos

            WHERE funcionario_id = $1
              AND empresa_id = $2
              AND tipo = 'entrada'
              AND marcado_em::date =
                  $3::date

            LIMIT 1
            `,
            [
              funcionarioId,
              empresaId,
              dataISO,
            ]
          );

        if (
          pontosExistentes.length >
          0
        ) {
          diasIgnorados++;

          detalhes.push({
            data:
              dataISO,

            status:
              "ignorado",

            motivo:
              "Já possui ponto lançado",
          });

          continue;
        }

        /* ===================================
           VERIFICAR FALTA / FOLGA /
           FÉRIAS / FALTA JUSTIFICADA
        =================================== */

        const {
          rows: ajusteExistente,
        } =
          await client.query(
            `
            SELECT
              id,
              falta,
              folga,
              ferias,
              falta_justificada

            FROM faltas_ajustes

            WHERE funcionario_id = $1
              AND empresa_id = $2
              AND data = $3::date

            LIMIT 1
            `,
            [
              funcionarioId,
              empresaId,
              dataISO,
            ]
          );

        if (
          ajusteExistente.length >
          0 &&
          (
            ajusteExistente[0]
              .falta ||

            ajusteExistente[0]
              .folga ||

            ajusteExistente[0]
              .ferias ||

            ajusteExistente[0]
              .falta_justificada
          )
        ) {
          diasIgnorados++;

          const ajuste =
            ajusteExistente[0];

          detalhes.push({
            data:
              dataISO,

            status:
              "ignorado",

            motivo:
              ajuste.falta
                ? "Dia marcado como falta"
                : ajuste.folga
                  ? "Dia marcado como folga"
                  : ajuste.ferias
                    ? "Dia marcado como férias"
                    : "Dia marcado como falta justificada",
          });

          continue;
        }

        /* ===================================
           VERIFICAR ATESTADO
        =================================== */

        const {
          rows: atestadoExistente,
        } =
          await client.query(
            `
            SELECT
              id

            FROM atestados

            WHERE funcionario_id = $1
              AND empresa_id = $2

              AND $3::date
                  BETWEEN
                    data_inicio::date
                  AND
                    data_fim::date

            LIMIT 1
            `,
            [
              funcionarioId,
              empresaId,
              dataISO,
            ]
          );

        if (
          atestadoExistente.length >
          0
        ) {
          diasIgnorados++;

          detalhes.push({
            data:
              dataISO,

            status:
              "ignorado",

            motivo:
              "Dia com atestado",
          });

          continue;
        }

        /* ===================================
           MONTAR DATAS REAIS DAS BATIDAS
        =================================== */

        const entradaDataHora =
          montarDataHoraComDia(
            dataISO,
            horaEntrada,
            diaEntrada
          );

        const intervaloInicioDataHora =
          montarDataHoraComDia(
            dataISO,
            horaIntervaloInicio,
            diaIntervaloInicio
          );

        const intervaloFimDataHora =
          montarDataHoraComDia(
            dataISO,
            horaIntervaloFim,
            diaIntervaloFim
          );

        const saidaDataHora =
          montarDataHoraComDia(
            dataISO,
            horaSaida,
            diaSaida
          );

        /* ===================================
           INSERIR AS QUATRO BATIDAS
        =================================== */

        await client.query(
          `
          INSERT INTO pontos (
            empresa_id,
            funcionario_id,
            tipo,
            marcado_em
          )

          VALUES
            (
              $1,
              $2,
              'entrada',
              $3::timestamp
            ),

            (
              $1,
              $2,
              'intervalo_inicio',
              $4::timestamp
            ),

            (
              $1,
              $2,
              'intervalo_fim',
              $5::timestamp
            ),

            (
              $1,
              $2,
              'saida',
              $6::timestamp
            )
          `,
          [
            empresaId,
            funcionarioId,

            entradaDataHora,
            intervaloInicioDataHora,
            intervaloFimDataHora,
            saidaDataHora,
          ]
        );

        /* ===================================
           LIMPAR SITUAÇÕES DO DIA

           Como acabamos de lançar horário
           normal, não pode continuar marcado
           como falta/folga/férias etc.
        =================================== */

        await client.query(
          `
          INSERT INTO faltas_ajustes (
            empresa_id,
            funcionario_id,
            data,

            falta,
            folga,
            ferias,

            falta_justificada,
            justificativa_falta,

            feriado,

            updated_at
          )

          VALUES (
            $1,
            $2,
            $3::date,

            false,
            false,
            false,

            false,
            NULL,

            false,

            NOW()
          )

          ON CONFLICT (
            funcionario_id,
            data
          )

          DO UPDATE SET

            empresa_id =
              EXCLUDED.empresa_id,

            falta =
              false,

            folga =
              false,

            ferias =
              false,

            falta_justificada =
              false,

            justificativa_falta =
              NULL,

            updated_at =
              NOW()
          `,
          [
            empresaId,
            funcionarioId,
            dataISO,
          ]
        );

        diasInseridos++;

        detalhes.push({
          data:
            dataISO,

          status:
            "inserido",

          horarios: {
            entrada:
              entradaDataHora,

            intervalo_inicio:
              intervaloInicioDataHora,

            intervalo_fim:
              intervaloFimDataHora,

            saida:
              saidaDataHora,
          },
        });
      }

      /* =====================================
         COMMIT
      ===================================== */

      await client.query(
        "COMMIT"
      );

      /* =====================================
         REGISTRAR LOG

         Somente depois do COMMIT.
      ===================================== */

      await registrarLog({
        req,

        empresa_id:
          empresaId,

        funcionario_id:
          funcionario.id,

        tipo:
          "AJUSTE",

        acao:
          "HORARIO_PADRAO_MES",

        descricao:
          `Horário padrão mensal lançado para ${funcionario.nome}.`,

        dados: {
          funcionario_id:
            funcionario.id,

          funcionario_nome:
            funcionario.nome,

          mes:
            mesNum,

          ano:
            anoNum,

          horario_padrao: {
            entrada:
              horaEntrada,

            intervalo_inicio:
              horaIntervaloInicio,

            intervalo_fim:
              horaIntervaloFim,

            saida:
              horaSaida,
          },

          jornada_noturna: {
            entrada_dia:
              diaEntrada,

            intervalo_inicio_dia:
              diaIntervaloInicio,

            intervalo_fim_dia:
              diaIntervaloFim,

            saida_dia:
              diaSaida,
          },

          dias_inseridos:
            diasInseridos,

          dias_ignorados:
            diasIgnorados,

          origem:
            "horario_padrao_mes",
        },
      });

      /* =====================================
         RESPOSTA
      ===================================== */

      return res.json({
        ok: true,

        message:
          "Horário padrão lançado com sucesso.",

        empresa: {
          id:
            empresa.id,

          nome:
            empresa.nome_fantasia ||
            empresa.nome,
        },

        funcionario:
          funcionario.nome,

        mes:
          mesNum,

        ano:
          anoNum,

        dias_inseridos:
          diasInseridos,

        dias_ignorados:
          diasIgnorados,

        detalhes,
      });

    } catch (err) {
      /* =====================================
         ROLLBACK
      ===================================== */

      try {
        await client.query(
          "ROLLBACK"
        );
      } catch (
      rollbackError
      ) {
        console.error(
          "Erro no rollback do horário padrão:",
          rollbackError
        );
      }

      console.error(
        "Erro ao lançar horário padrão do mês:",
        err
      );

      return res
        .status(500)
        .json({
          error:
            "Erro ao lançar horário padrão do mês.",
        });

    } finally {
      client.release();
    }
  };

async function buscarPontoOfflineConfirmado(
  executor,
  offlineUuid,
  empresaId,
  funcionarioId,
  tipo,
  dataHora
) {
  const { rows } = await executor.query(
    `
    SELECT
      id,
      empresa_id,
      funcionario_id,
      tipo,
      marcado_em

    FROM pontos

    WHERE offline_uuid = $1::uuid
      AND empresa_id = $2
      AND funcionario_id = $3
      AND ($4::text IS NULL OR tipo = $4)

      AND horario_dispositivo = date_trunc(
        'second',
        $5::timestamptz AT TIME ZONE 'America/Sao_Paulo'
      )

    LIMIT 1
    `,
    [
      offlineUuid,
      empresaId,
      funcionarioId,
      tipo,
      dataHora.toISOString(),
    ]
  );

  return rows[0] || null;
}

/* =========================================================
   SINCRONIZAR BATIDAS FEITAS OFFLINE

   POST /api/ponto/sincronizar-offline

   SEGURANÇA:
   - empresa vem do JWT
   - funcionário precisa pertencer à empresa
   - UUID impede duplicação
========================================================= */
exports.sincronizarOffline =
  async (req, res) => {
    const client =
      await pool.connect();

    try {

      /* =====================================
         EMPRESA DO TERMINAL

         NUNCA usar empresa_id do body como
         fonte de autorização.
      ===================================== */

      const empresaId =
        Number(
          req.user?.empresa_id
        );

      if (
        !Number.isInteger(
          empresaId
        ) ||
        empresaId <= 0
      ) {
        return res
          .status(403)
          .json({
            error:
              "Empresa do terminal não identificada.",
          });
      }

      /* =====================================
         EMPRESA PRECISA ESTAR ATIVA
      ===================================== */

      const empresa =
        await buscarEmpresaAtiva(
          empresaId
        );

      if (!empresa) {
        return res
          .status(403)
          .json({
            error:
              "Empresa não encontrada ou desativada.",
          });
      }

      /* =====================================
         RECEBER FILA
      ===================================== */

      const pontos =
        Array.isArray(
          req.body?.pontos
        )
          ? [...req.body.pontos].sort(
            (a, b) => {
              const dataA =
                new Date(
                  a?.horario_dispositivo
                ).getTime();

              const dataB =
                new Date(
                  b?.horario_dispositivo
                ).getTime();

              if (
                Number.isNaN(dataA) ||
                Number.isNaN(dataB)
              ) {
                return 0;
              }

              return dataA - dataB;
            }
          )
          : [];

      if (!pontos.length) {
        return res
          .status(400)
          .json({
            error:
              "Nenhuma batida offline enviada.",
          });
      }

      /*
        Proteção contra uma requisição
        exageradamente grande.
      */

      if (pontos.length > 100) {
        return res
          .status(400)
          .json({
            error:
              "Envie no máximo 100 batidas por sincronização.",
          });
      }

      const tiposPermitidos =
        new Set([
          "entrada",
          "intervalo_inicio",
          "intervalo_fim",
          "saida",
        ]);

      const uuidRegex =
        /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

      const resultados = [];

      /* =====================================
         PROCESSAR CADA BATIDA

         Usamos uma transação individual por
         batida para uma inválida não impedir
         as demais.
      ===================================== */

      for (const item of pontos) {
        const offlineUuid =
          String(
            item?.offline_uuid ||
            ""
          ).trim();

        const funcionarioId =
          Number(
            item?.funcionario_id
          );

        const tipo =
          String(
            item?.tipo ||
            ""
          )
            .trim()
            .toLowerCase();

        const horarioDispositivo =
          String(
            item?.horario_dispositivo ||
            ""
          ).trim();

        /* ===================================
           VALIDAR UUID
        =================================== */

        if (
          !uuidRegex.test(
            offlineUuid
          )
        ) {
          resultados.push({
            offline_uuid:
              offlineUuid ||
              null,

            status:
              "rejeitado",

            error:
              "UUID offline inválido.",
          });

          continue;
        }

        /* ===================================
           VALIDAR FUNCIONÁRIO
        =================================== */

        if (
          !Number.isInteger(
            funcionarioId
          ) ||
          funcionarioId <= 0
        ) {
          resultados.push({
            offline_uuid:
              offlineUuid,

            status:
              "rejeitado",

            error:
              "Funcionário inválido.",
          });

          continue;
        }

        /* ===================================
           VALIDAR TIPO
        =================================== */

        if (
          !tiposPermitidos.has(
            tipo
          )
        ) {
          resultados.push({
            offline_uuid:
              offlineUuid,

            status:
              "rejeitado",

            error:
              "Tipo de batida inválido.",
          });

          continue;
        }

        /* ===================================
           VALIDAR DATA/HORA
        =================================== */

        if (!horarioDispositivo) {
          resultados.push({
            offline_uuid:
              offlineUuid,

            status:
              "rejeitado",

            error:
              "Horário do dispositivo não informado.",
          });

          continue;
        }

        const dataHora =
          new Date(
            horarioDispositivo
          );

        if (
          Number.isNaN(
            dataHora.getTime()
          )
        ) {
          resultados.push({
            offline_uuid:
              offlineUuid,

            status:
              "rejeitado",

            error:
              "Horário do dispositivo inválido.",
          });

          continue;
        }

        /* ===================================
           NÃO ACEITAR HORÁRIO MUITO À FRENTE
        =================================== */

        const cincoMinutos =
          5 * 60 * 1000;

        if (
          dataHora.getTime() >
          Date.now() +
          cincoMinutos
        ) {
          resultados.push({
            offline_uuid:
              offlineUuid,

            status:
              "rejeitado",

            error:
              "Horário da batida está no futuro.",
          });

          continue;
        }        /* ===================================
           VERIFICAR DUPLICIDADE
        =================================== */

        const duplicado = await buscarPontoOfflineConfirmado(
          client,
          offlineUuid,
          empresaId,
          funcionarioId,
          tipo,
          dataHora
        );

        if (duplicado) {
          resultados.push({
            offline_uuid: offlineUuid,
            status: "ja_sincronizado",
            ponto_id: duplicado.id,
          });

          continue;
        }


        /* ===================================
           FUNCIONÁRIO DA EMPRESA

           Isso impede enviar ID de funcionário
           pertencente a outra empresa.
        =================================== */

        const funcionario =
          await buscarFuncionarioDaEmpresa(
            funcionarioId,
            empresaId
          );


        if (!funcionario) {
          resultados.push({
            offline_uuid:
              offlineUuid,

            status:
              "rejeitado",

            error:
              "Funcionário não encontrado nesta empresa.",
          });

          continue;
        }


        /* ===================================
           CONVERTER PARA HORÁRIO DE
           SÃO PAULO

           Precisamos salvar a hora em que
           realmente ocorreu a batida, e não
           o horário em que sincronizou.
        =================================== */

        const horarioSP =
          new Date(
            dataHora.toLocaleString(
              "en-US",
              {
                timeZone:
                  "America/Sao_Paulo",
              }
            )
          );


        const ano =
          horarioSP.getFullYear();


        const mes =
          String(
            horarioSP.getMonth() + 1
          ).padStart(
            2,
            "0"
          );


        const dia =
          String(
            horarioSP.getDate()
          ).padStart(
            2,
            "0"
          );


        const hora =
          String(
            horarioSP.getHours()
          ).padStart(
            2,
            "0"
          );


        const minuto =
          String(
            horarioSP.getMinutes()
          ).padStart(
            2,
            "0"
          );


        const segundo =
          String(
            horarioSP.getSeconds()
          ).padStart(
            2,
            "0"
          );


        const marcadoEm =
          `${ano}-${mes}-${dia} ` +
          `${hora}:${minuto}:${segundo}`;


        /* ===================================
           TRANSAÇÃO DA BATIDA
        =================================== */

        try {
          await client.query(
            "BEGIN"
          );


          /* =================================
             BLOQUEIO POR FUNCIONÁRIO

             Evita duas sincronizações
             simultâneas bagunçarem a ordem.
          ================================= */

          const funcionarioBloqueado = await client.query(
            `
  SELECT id
  FROM funcionarios
  WHERE id = $1
    AND empresa_id = $2
    AND ativo = TRUE
  FOR UPDATE
  `,
            [
              funcionarioId,
              empresaId,
            ]
          );

          if (!funcionarioBloqueado.rows.length) {
            await client.query("ROLLBACK");

            resultados.push({
              offline_uuid: offlineUuid,
              status: "rejeitado",
              error: "Funcionário inativo ou não encontrado nesta empresa.",
            });

            continue;
          }


          /* =================================
             VERIFICAR NOVAMENTE UUID
             DENTRO DA TRANSAÇÃO
          ================================= */

          const uuidDentroTransacao =
            await buscarPontoOfflineConfirmado(
              client,
              offlineUuid,
              empresaId,
              funcionarioId,
              tipo,
              dataHora
            );

          if (uuidDentroTransacao) {
            await client.query("ROLLBACK");

            resultados.push({
              offline_uuid: offlineUuid,
              status: "ja_sincronizado",
              ponto_id: uuidDentroTransacao.id,
            });

            continue;
          }


          /* =================================
             DESCOBRIR ÚLTIMA BATIDA ANTES
             DESTA BATIDA OFFLINE

             IMPORTANTE:

             Não usamos simplesmente o estado
             atual do banco.

             Se o funcionário ficou horas
             offline, podem chegar:

             08:00 entrada
             12:00 intervalo
             13:00 retorno
             17:00 saída

             Elas serão processadas em ordem
             pelo frontend posteriormente.
          ================================= */

          /* =============================================
   BUSCAR JORNADA NO HORÁRIO ORIGINAL DA BATIDA

   Usa a mesma regra das batidas online.
============================================= */

          const turnoAntes =
            await buscarTurnoAberto(
              funcionarioId,
              empresaId,
              {
                referencia: marcadoEm,

                executor: client,

                incluirReferencia: false,
              }
            );


          const ultimaBatida =
            obterUltimaBatidaDoTurno(
              turnoAntes
            )?.tipo || null;

          const permissoes =
            getPermissoesPorUltimaBatida(
              ultimaBatida
            );


          if (!permissoes[tipo]) {
            await client.query(
              "ROLLBACK"
            );

            resultados.push({
              offline_uuid:
                offlineUuid,

              status:
                "rejeitado",

              error:
                "Sequência de batida inválida.",

              tipo_solicitado:
                tipo,

              ultima_batida:
                ultimaBatida,

              permissoes,
            });

            continue;
          }


          /* =================================
             INSERIR PONTO OFFLINE
          ================================= */

          const insert =
            await client.query(
              `
              INSERT INTO pontos (
                empresa_id,
                funcionario_id,
                tipo,
                marcado_em,

                offline_uuid,
                origem,
                marcado_offline,
                horario_dispositivo,
                sincronizado_em
              )

              VALUES (
                $1,
                $2,
                $3,
                $4::timestamp,

                $5::uuid,
                'offline',
                TRUE,
                $4::timestamp,
                NOW()
              )

              RETURNING
                id,
                empresa_id,
                funcionario_id,
                tipo,
                marcado_em,
                offline_uuid,
                origem,
                marcado_offline,
                horario_dispositivo,
                sincronizado_em
              `,
              [
                empresaId,
                funcionarioId,
                tipo,
                marcadoEm,
                offlineUuid,
              ]
            );


          const ponto =
            insert.rows[0];


          await client.query(
            "COMMIT"
          );


          /* =================================
             LOG

             Depois do COMMIT.
          ================================= */

          try {
            const nomesBatidas = {
              entrada:
                "Entrada",

              intervalo_inicio:
                "Início do intervalo",

              intervalo_fim:
                "Retorno do intervalo",

              saida:
                "Saída",
            };


            await registrarLog({
              req,

              empresa_id:
                empresaId,

              funcionario_id:
                funcionario.id,

              tipo:
                "PONTO",

              acao:
                `PONTO_OFFLINE_${tipo.toUpperCase()}`,

              descricao:
                `${funcionario.nome} teve ${nomesBatidas[tipo]} offline sincronizada.`,

              dados: {
                ponto_id:
                  ponto.id,

                offline_uuid:
                  offlineUuid,

                funcionario_id:
                  funcionario.id,

                funcionario_nome:
                  funcionario.nome,

                tipo:
                  ponto.tipo,

                marcado_em:
                  ponto.marcado_em,

                horario_dispositivo:
                  ponto.horario_dispositivo,

                sincronizado_em:
                  ponto.sincronizado_em,

                origem:
                  "terminal_offline",
              },
            });

          } catch (logError) {
            /*
              O ponto já foi salvo.

              Um problema no log não deve
              transformar uma sincronização
              concluída em erro.
            */

            console.error(
              "Erro ao registrar log da sincronização offline:",
              logError
            );
          }


          resultados.push({
            offline_uuid:
              offlineUuid,

            status:
              "sincronizado",

            ponto_id:
              ponto.id,

            funcionario_id:
              funcionario.id,

            funcionario_nome:
              funcionario.nome,

            tipo:
              ponto.tipo,

            marcado_em:
              ponto.marcado_em,

            sincronizado_em:
              ponto.sincronizado_em,
          });

        } catch (erroBatida) {
          /* =================================
             ROLLBACK DA BATIDA
          ================================= */

          try {
            await client.query(
              "ROLLBACK"
            );
          } catch (_) {
            // nada
          }


          /*
            23505 =
            violação de UNIQUE.

            Neste caso provavelmente outro
            processo acabou de sincronizar
            o mesmo UUID.
          */

          if (erroBatida?.code === "23505") {
            const confirmado =
              await buscarPontoOfflineConfirmado(
                client,
                offlineUuid,
                empresaId,
                funcionarioId,
                tipo,
                dataHora
              );

            if (confirmado) {
              resultados.push({
                offline_uuid: offlineUuid,
                status: "ja_sincronizado",
                ponto_id: confirmado.id,
              });
            } else {
              resultados.push({
                offline_uuid: offlineUuid,
                status: "erro",
                error: "Conflito no registro offline. Necessário conferir a batida.",
              });
            }

            continue;
          }


          console.error(
            "Erro em uma batida offline:",
            erroBatida
          );


          resultados.push({
            offline_uuid:
              offlineUuid,

            status:
              "erro",

            error:
              "Não foi possível sincronizar esta batida.",
          });
        }
      }


      /* =====================================
         CONTADORES
      ===================================== */

      const sincronizados =
        resultados.filter(
          (item) =>
            item.status ===
            "sincronizado"
        ).length;


      const jaSincronizados =
        resultados.filter(
          (item) =>
            item.status ===
            "ja_sincronizado"
        ).length;


      const rejeitados =
        resultados.filter(
          (item) =>
            item.status ===
            "rejeitado"
        ).length;


      const erros =
        resultados.filter(
          (item) =>
            item.status ===
            "erro"
        ).length;


      /* =====================================
         RESPOSTA
      ===================================== */

      return res.json({
        ok: true,

        empresa_id:
          empresaId,

        recebidos:
          pontos.length,

        sincronizados,

        ja_sincronizados:
          jaSincronizados,

        rejeitados,

        erros,

        resultados,
      });

    } catch (err) {
      console.error(
        "Erro geral na sincronização offline:",
        err
      );


      return res
        .status(500)
        .json({
          error:
            "Erro ao sincronizar batidas offline.",
        });

    } finally {
      client.release();
    }
  };

/* =========================================================
 BUSCAR FUNCIONÁRIO POR CPF
 + PONTOS DA JORNADA DE HOJE
========================================================= */
exports.buscarPorCPF =
  async (req, res) => {
    try {

      const cpf =
        onlyDigits(
          req.params.cpf
        );

      const empresaId =
        Number(
          req.user?.empresa_id
        );

      console.log(
        "========== CONSULTA CPF =========="
      );

      console.log({
        cpf,
        empresaId,
        user: req.user,
      });

      if (!cpf) {
        return res
          .status(400)
          .json({
            error:
              "CPF inválido.",
          });
      }

      if (
        !Number.isInteger(
          empresaId
        ) ||
        empresaId <= 0
      ) {
        return res
          .status(400)
          .json({
            error:
              "Empresa não informada.",
          });
      }

      const empresa =
        await buscarEmpresaAtiva(
          empresaId
        );

      if (!empresa) {
        return res
          .status(404)
          .json({
            error:
              "Empresa não encontrada ou desativada.",
          });
      }

      const {
        rows: funcionarios,
      } =
        await pool.query(
          `
          SELECT
            f.id,
            f.empresa_id,
            f.nome,
            f.cpf,
            f.cnpj_empresa,
            f.chegada,
            f.intervalo_inicio,
            f.intervalo_fim,
            f.saida,
            f.ativo,
            fc.nome AS funcao_nome
          FROM funcionarios f
          LEFT JOIN funcoes fc
            ON fc.id = f.funcao_id
            AND fc.empresa_id = f.empresa_id
          WHERE f.cpf = $1
            AND f.empresa_id = $2
            AND f.ativo = TRUE
          LIMIT 1
          `,
          [
            cpf,
            empresaId,
          ]
        );

      if (!funcionarios.length) {
        return res
          .status(404)
          .json({
            error:
              "Funcionário não encontrado nesta empresa.",
          });
      }

      const funcionario =
        funcionarios[0];

      if (
        Number(
          funcionario.empresa_id
        ) !== empresaId
      ) {
        return res
          .status(403)
          .json({
            error:
              "Funcionário não pertence a esta empresa.",
          });
      }

      const hoje =
        dataHojeISO();

      const horaChegada =
        normalizarHora(
          funcionario.chegada
        );

      const horaSaida =
        normalizarHora(
          funcionario.saida
        );

      const jornadaNoturna =
        Boolean(
          horaChegada &&
          horaSaida &&
          horaSaida <= horaChegada
        );

      /* =====================================================
         REGRA DAS JORNADAS

         DIURNA:
           Mostra somente jornada iniciada hoje.
           Depois de 00:00, uma jornada antiga
           não passa para o novo dia.

         NOTURNA:
           Pode continuar a jornada iniciada ontem,
           desde que ela ainda esteja aberta.

         Se a jornada de ontem já teve saída,
         ela não aparece como jornada de hoje.
      ===================================================== */

      let pontos = [];

      /* =========================================
         PRIMEIRO: PROCURAR ENTRADA DE HOJE
      ========================================= */

      const {
        rows: entradasHoje,
      } =
        await pool.query(
          `
          SELECT
            id,
            empresa_id,
            funcionario_id,
            tipo,
            marcado_em
          FROM pontos
          WHERE funcionario_id = $1
            AND empresa_id = $2
            AND tipo = 'entrada'
            AND marcado_em >= $3::date
            AND marcado_em <
                ($3::date + INTERVAL '1 day')
          ORDER BY
            marcado_em DESC,
            id DESC
          LIMIT 1
          `,
          [
            funcionario.id,
            empresaId,
            hoje,
          ]
        );

      if (entradasHoje.length) {
        /* =====================================
           EXISTE JORNADA INICIADA HOJE

           Pegamos da entrada até a primeira
           saída.

           Para jornada noturna, a saída pode
           estar no dia seguinte.
        ===================================== */

        const entradaHoje =
          entradasHoje[0];

        const limiteHoras =
          jornadaNoturna
            ? 36
            : 24;

        const {
          rows: pontosDaJornada,
        } =
          await pool.query(
            `
            SELECT
              p.id,
              p.empresa_id,
              p.funcionario_id,
              p.tipo,
              p.marcado_em,

              TO_CHAR(
                p.marcado_em,
                'YYYY-MM-DD'
              ) AS data,

              TO_CHAR(
                p.marcado_em,
                'HH24:MI'
              ) AS hora

            FROM pontos p

            WHERE p.funcionario_id = $1
              AND p.empresa_id = $2

              AND p.marcado_em >=
                  $3::timestamp

              AND p.marcado_em <
                  (
                    $3::timestamp +
                    ($4::text || ' hours')::interval
                  )

            ORDER BY
              p.marcado_em ASC,
              p.id ASC
            `,
            [
              funcionario.id,
              empresaId,
              entradaHoje.marcado_em,
              limiteHoras,
            ]
          );

        for (
          const ponto
          of pontosDaJornada
        ) {
          /*
            Se aparecer uma nova entrada,
            significa que começou outra jornada.

            Não misturamos duas jornadas.
          */

          if (
            pontos.length > 0 &&
            ponto.tipo === "entrada"
          ) {
            break;
          }

          pontos.push(
            ponto
          );

          /*
            Encontrou saída:
            jornada encerrada.
          */

          if (
            ponto.tipo === "saida"
          ) {
            break;
          }
        }

      } else if (jornadaNoturna) {

        /* =====================================
           NÃO EXISTE ENTRADA HOJE

           Somente funcionário com jornada
           noturna pode continuar uma jornada
           iniciada ontem.

           buscarTurnoAberto já verifica se
           realmente existe uma jornada aberta.
        ===================================== */

        const turnoAberto =
          await buscarTurnoAberto(
            funcionario.id,
            empresaId
          );

        if (
          turnoAberto &&
          Array.isArray(
            turnoAberto.batidas
          ) &&
          turnoAberto.batidas.length
        ) {

          pontos =
            turnoAberto.batidas.map(
              (ponto) => {

                const dataHora =
                  new Date(
                    ponto.marcado_em
                  );

                const data =
                  `${dataHora.getFullYear()}-` +
                  `${String(
                    dataHora.getMonth() + 1
                  ).padStart(2, "0")}-` +
                  `${String(
                    dataHora.getDate()
                  ).padStart(2, "0")}`;

                const hora =
                  `${String(
                    dataHora.getHours()
                  ).padStart(2, "0")}:` +
                  `${String(
                    dataHora.getMinutes()
                  ).padStart(2, "0")}`;

                return {
                  ...ponto,
                  data,
                  hora,
                };
              }
            );
        }
      }

      console.log(
        "📅 DATA CONSULTADA:",
        hoje
      );

      console.log(
        "🌙 JORNADA NOTURNA:",
        jornadaNoturna
      );

      console.log(
        "✅ PONTOS DO RESUMO:",
        pontos
      );

      console.log(
        "=========================================="
      );

      return res.json({
        ok: true,

        empresa: {
          id:
            empresa.id,

          nome:
            empresa.nome_fantasia ||
            empresa.nome,
        },

        funcionario: {
          id:
            funcionario.id,

          empresa_id:
            funcionario.empresa_id,

          nome:
            funcionario.nome,

          cpf:
            funcionario.cpf,

          cnpj_empresa:
            funcionario.cnpj_empresa,

          funcao_nome:
            funcionario.funcao_nome,

          chegada:
            funcionario.chegada,

          intervalo_inicio:
            funcionario.intervalo_inicio,

          intervalo_fim:
            funcionario.intervalo_fim,

          saida:
            funcionario.saida,

          ativo:
            funcionario.ativo,
        },

        pontos,

        data:
          hoje,

        jornada_noturna:
          jornadaNoturna,

        total_pontos:
          pontos.length,
      });

    } catch (err) {

      console.error(
        "❌ Erro ao buscar funcionário por CPF:",
        err
      );

      return res
        .status(500)
        .json({
          error:
            "Erro ao buscar funcionário por CPF.",
        });
    }
  };