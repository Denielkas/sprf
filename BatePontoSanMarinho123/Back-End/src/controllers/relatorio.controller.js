const pool = require("../database/pool");

const {
  calcularDia,
  formatarSaldo,
} = require("../utils/calculos");

/* =========================================================
   DESCOBRIR EMPRESA DA REQUISIÇÃO
   CORRIGIDO
========================================================= */

function obterEmpresaIdDaRequisicao(req) {
  const role = String(req.user?.role || "")
    .trim()
    .toLowerCase();

  const empresaJwt = Number(
    req.user?.empresa_id
  );

  if (
    role === "admin_empresa" ||
    role === "rh_empresa" ||
    role === "ponto_empresa"
  ) {
    return (
      Number.isSafeInteger(empresaJwt) &&
      empresaJwt > 0
    )
      ? empresaJwt
      : null;
  }

  if (role === "super_admin") {
    const empresaId = Number(
      req.query?.empresa_id ?? empresaJwt
    );

    return (
      Number.isSafeInteger(empresaId) &&
      empresaId > 0
    )
      ? empresaId
      : null;
  }

  return null;
}


/* =========================================================
   GERAR RELATÓRIO DE UM FUNCIONÁRIO
========================================================= */

async function gerarRelatorioFuncionario(
  id,
  mes,
  ano,
  empresa_id
) {

  const funcionarioId = Number(id);
  const mesNum = Number(mes);
  const anoNum = Number(ano);
  const empresaId = Number(empresa_id);

  if (
    !Number.isInteger(funcionarioId) ||
    funcionarioId <= 0 ||
    !Number.isInteger(empresaId) ||
    empresaId <= 0 ||
    !Number.isInteger(mesNum) ||
    mesNum < 1 ||
    mesNum > 12 ||
    !Number.isInteger(anoNum) ||
    anoNum < 2000 ||
anoNum > 9998
  ) {
    throw new Error("Parâmetros inválidos.");
  }

  const empresaQuery = await pool.query(
    `
    SELECT
      id,
      ativo
    FROM empresas
    WHERE id = $1
    LIMIT 1
    `,
    [empresaId]
  );

  if (empresaQuery.rows.length === 0) {
    throw new Error("Empresa não encontrada.");
  }

  if (!empresaQuery.rows[0].ativo) {
    throw new Error("Empresa desativada.");
  }

  const funcionarioQuery = await pool.query(
    `
    SELECT
      id,
      empresa_id,
      nome,
      cpf,
      cnpj_empresa,
      chegada,
      intervalo_inicio,
      intervalo_fim,
      saida,
      ativo
    FROM funcionarios
    WHERE id = $1
      AND empresa_id = $2
      AND ativo = true
    LIMIT 1
    `,
    [funcionarioId, empresaId]
  );

  if (funcionarioQuery.rows.length === 0) {
    throw new Error("Funcionário não encontrado.");
  }

  const funcionario =
    funcionarioQuery.rows[0];

  const mesStr =
    String(mesNum).padStart(2, "0");

  const inicioBusca =
    `${anoNum}-${mesStr}-01 00:00:00`;

  const fimBuscaDate =
  new Date(
    anoNum,
    mesNum,
    1
  );

  const fimBusca =
    `${fimBuscaDate.getFullYear()}-${String(
      fimBuscaDate.getMonth() + 1
    ).padStart(2, "0")}-${String(
      fimBuscaDate.getDate()
    ).padStart(2, "0")} 00:00:00`;

    /* =========================================================
     CONSULTAR PONTOS PELA JORNADA REAL

     - Considera a entrada original.
     - Suporta jornadas noturnas.
     - Respeita o limite de 36 horas.
     - Não depende do horário cadastrado.
     - Preserva referências manuais do RH.
     - Mantém a separação por empresa.
  ========================================================= */

  const pontosQuery = `
    SELECT
      p.id,
      p.empresa_id,
      p.funcionario_id,
      p.tipo,
      p.marcado_em,
      p.data_referencia,

      TO_CHAR(
        COALESCE(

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

        ),

        'YYYY-MM-DD'

      ) AS chave_jornada,

      f.nome,
      f.cpf,
      f.chegada,

      f.intervalo_inicio
        AS regra_int_in,

      f.intervalo_fim
        AS regra_int_fi,

      f.saida
        AS regra_saida

    FROM pontos p

    INNER JOIN funcionarios f

      ON f.id = p.funcionario_id

      AND f.empresa_id = p.empresa_id


    /* =====================================================
       LOCALIZAR O INÍCIO OU ENCERRAMENTO
       DA JORNADA ANTERIOR À BATIDA
    ===================================================== */

    LEFT JOIN LATERAL (

      SELECT
        a.tipo,
        a.marcado_em,
        a.data_referencia

      FROM pontos a

      WHERE a.empresa_id = p.empresa_id

        AND a.funcionario_id =
          p.funcionario_id

        AND a.tipo IN (
          'entrada',
          'saida'
        )

        AND a.marcado_em >= (
          p.marcado_em -
          INTERVAL '36 hours'
        )

        AND (
          a.marcado_em,
          a.id
        ) < (
          p.marcado_em,
          p.id
        )

      ORDER BY
        a.marcado_em DESC,
        a.id DESC

      LIMIT 1

    ) anterior

      ON p.data_referencia IS NULL

      AND p.tipo IN (
        'intervalo_inicio',
        'intervalo_fim',
        'saida'
      )


    /* =====================================================
       FILTRAR FUNCIONÁRIO E EMPRESA
    ===================================================== */

    WHERE p.funcionario_id = $1

      AND p.empresa_id = $2

      AND (

        (
          p.data_referencia IS NULL

          AND p.marcado_em >= (
            $3::timestamp -
            INTERVAL '36 hours'
          )

          AND p.marcado_em < (
            $4::timestamp +
            INTERVAL '36 hours'
          )
        )

        OR

        (
          p.data_referencia IS NOT NULL

          AND EXTRACT(
            MONTH FROM p.data_referencia
          ) = $5

          AND EXTRACT(
            YEAR FROM p.data_referencia
          ) = $6
        )

      )

    ORDER BY
      p.marcado_em ASC,
      p.id ASC
  `;

  const { rows } =
    await pool.query(
      pontosQuery,
      [
        funcionarioId,
        empresaId,
        inicioBusca,
        fimBusca,
        mesNum,
        anoNum,
      ]
    );

  const primeiroDiaMes =
    `${anoNum}-${mesStr}-01`;

  const ultimoDiaMes =
    `${anoNum}-${mesStr}-${String(
      new Date(
        anoNum,
        mesNum,
        0
      ).getDate()
    ).padStart(2, "0")}`;

const atestadosQuery = await pool.query(
  `
  SELECT
    id,
    empresa_id,
    funcionario_id,

    TO_CHAR(
      data_inicio,
      'YYYY-MM-DD'
    ) AS data_inicio,

    TO_CHAR(
      data_fim,
      'YYYY-MM-DD'
    ) AS data_fim,

    arquivo,
    repor_horas

  FROM atestados

  WHERE funcionario_id = $1
    AND empresa_id = $2
    AND data_inicio::date <= $4::date
    AND data_fim::date >= $3::date

  ORDER BY data_inicio ASC, id ASC
  `,
  [
    funcionarioId,
    empresaId,
    primeiroDiaMes,
    ultimoDiaMes,
  ]
);

const faltasQuery = await pool.query(
  `
  SELECT
    TO_CHAR(
      data,
      'YYYY-MM-DD'
    ) AS data,

    falta,
    folga,
    ferias,
    falta_justificada,
    justificativa_falta,
    feriado

  FROM faltas_ajustes

  WHERE funcionario_id = $1
    AND empresa_id = $2
    AND data >= $3::date
    AND data <= $4::date

  ORDER BY data ASC
  `,
  [
    funcionarioId,
    empresaId,
    primeiroDiaMes,
    ultimoDiaMes,
  ]
);

const mapaAjustes = {};

for (const item of faltasQuery.rows) {
  mapaAjustes[item.data] = {
    falta: !!item.falta,
    folga: !!item.folga,
    ferias: !!item.ferias,

    falta_justificada:
      !!item.falta_justificada,

    justificativa_falta:
      item.justificativa_falta || "",

    feriado:
      !!item.feriado,
  };
}

const listaAtestados =
  atestadosQuery.rows;

function diaTemAtestado(data) {
  if (!data) {
    return null;
  }

  const diaRef =
    formatarChaveDia(data);

  for (const atestado of listaAtestados) {
    if (
      diaRef >= atestado.data_inicio &&
      diaRef <= atestado.data_fim
    ) {
      return {
        id: Number(atestado.id),

        atestado_id:
          Number(atestado.id),

        empresa_id:
          Number(atestado.empresa_id),

        funcionario_id:
          Number(atestado.funcionario_id),

        arquivo:
          atestado.arquivo,

        repor_horas:
          !!atestado.repor_horas,
      };
    }
  }

  return null;
}

  function zerarHora(data) {
    const d =
      new Date(data);

    d.setHours(
      0,
      0,
      0,
      0
    );

    return d;
  }

  function formatarChaveDia(data) {
    const d =
      zerarHora(data);

    return `${d.getFullYear()}-${String(
      d.getMonth() + 1
    ).padStart(2, "0")}-${String(
      d.getDate()
    ).padStart(2, "0")}`;
  }

  function horaParaMinutos(valor) {
    if (!valor) {
      return null;
    }

    const texto =
      String(valor).slice(0, 5);

    const [h, m] =
      texto
        .split(":")
        .map(Number);

    if (
      Number.isNaN(h) ||
      Number.isNaN(m)
    ) {
      return null;
    }

    return h * 60 + m;
  }

  function funcionarioTrabalhaMadrugada() {
    const entradaMin =
      horaParaMinutos(
        funcionario.chegada
      );

    const saidaMin =
      horaParaMinutos(
        funcionario.saida
      );

    if (
      entradaMin == null ||
      saidaMin == null
    ) {
      return false;
    }

    return saidaMin <= entradaMin;
  }

    /* =========================================================
     DEFINIR DATA DA JORNADA NO RELATÓRIO

     A data é definida pela entrada real,
     independentemente da virada da meia-noite.
  ========================================================= */

  function formatarChaveDiaRelatorio(row) {

    /* =====================================================
       UTILIZAR A JORNADA IDENTIFICADA PELO SQL
    ===================================================== */

    if (row.chave_jornada) {

      return row.chave_jornada;
    }


    /* =====================================================
       COMPATIBILIDADE COM REGISTROS ANTIGOS
    ===================================================== */

    const data = zerarHora(
      row.marcado_em
    );

    const tipo = String(
      row.tipo || ""
    )
      .trim()
      .toLowerCase();


    /* =====================================================
       MANTER REGRA ANTIGA SOMENTE PARA
       REGISTROS LEGADOS DO TIPO AUTO
    ===================================================== */

    if (

      tipo === "auto" &&

      funcionarioTrabalhaMadrugada()

    ) {

      const dataHora =
        new Date(
          row.marcado_em
        );

      const minutosBatida =

        dataHora.getHours() * 60 +

        dataHora.getMinutes();


      const saidaMin =
        horaParaMinutos(
          funcionario.saida
        );


      if (

        saidaMin != null &&

        minutosBatida <= saidaMin + 180

      ) {

        data.setDate(
          data.getDate() - 1
        );
      }
    }


    return formatarChaveDia(data);
  }

  function formatarHora(data) {
    if (!data) {
      return "";
    }

    return new Date(
      data
    ).toLocaleTimeString(
      "pt-BR",
      {
        hour: "2-digit",
        minute: "2-digit",
      }
    );
  }

  function linhaBaseResposta(
    dataAtual,
    extras = {}
  ) {
    return {
      empresa_id:
        empresaId,

      funcionario_id:
        funcionario.id,

      data:
        dataAtual.toLocaleDateString(
          "pt-BR"
        ),

      nome:
        funcionario.nome,

      cpf:
        funcionario.cpf,

      entrada: "",
      intervalo_inicio: "",
      intervalo_fim: "",
      saida: "",

      total_horas: "",

      saldo_bruto: 0,

      atraso_total:
        formatarSaldo(0),

      atestado: false,

      /* ID utilizado para abrir o PDF */
      atestado_id: null,

      atestado_repor_horas:
        false,

      arquivo_atestado:
        null,

      falta: false,
      folga: false,
      ferias: false,

      falta_justificada:
        false,

      justificativa_falta:
        "",

      feriado: false,

      ids_originais: {},

      ...extras,
    };
  }

  function criarLinhaBase(row) {
    return {
      ids_originais: {
        entrada_id: null,
        intervalo_inicio_id: null,
        intervalo_fim_id: null,
        saida_id: null,
      },

      entrada: null,
      intervalo_inicio: null,
      intervalo_fim: null,
      saida: null,

      nome:
        row?.nome ||
        funcionario.nome,

      cpf:
        row?.cpf ||
        funcionario.cpf,

      regras: {
        entrada:
          row?.chegada ||
          funcionario.chegada,

        intervalo_in:
          row?.regra_int_in ||
          funcionario.intervalo_inicio,

        intervalo_fi:
          row?.regra_int_fi ||
          funcionario.intervalo_fim,

        saida:
          row?.regra_saida ||
          funcionario.saida,
      },
    };
  }

  function linhaTemAlgumaBatida(linha) {
    return !!(
      linha.entrada ||
      linha.intervalo_inicio ||
      linha.intervalo_fim ||
      linha.saida
    );
  }

  function adicionarCampo(
    linha,
    tipo,
    row
  ) {
    const dataHora =
      new Date(row.marcado_em);

    if (tipo === "entrada") {
      linha.entrada = dataHora;
      linha.ids_originais.entrada_id =
        row.id;
      return;
    }

    if (tipo === "intervalo_inicio") {
      linha.intervalo_inicio =
        dataHora;

      linha.ids_originais
        .intervalo_inicio_id =
        row.id;

      return;
    }

    if (tipo === "intervalo_fim") {
      linha.intervalo_fim =
        dataHora;

      linha.ids_originais
        .intervalo_fim_id =
        row.id;

      return;
    }

    if (tipo === "saida") {
      linha.saida = dataHora;
      linha.ids_originais.saida_id =
        row.id;
    }
  }

  function toMinutos(valor) {
    if (!valor) return null;

    if (valor instanceof Date) {
      return (
        valor.getHours() *
        60 +
        valor.getMinutes()
      );
    }

    const texto =
      String(valor).slice(
        0,
        5
      );

    const [h, m] =
      texto
        .split(":")
        .map(Number);

    if (
      Number.isNaN(h) ||
      Number.isNaN(m)
    ) {
      return null;
    }

    return h * 60 + m;
  }

  function escolherMaisProximo(
    lista,
    regraHora
  ) {
    if (
      !lista.length ||
      !regraHora
    ) {
      return null;
    }

    const regraMin =
      toMinutos(regraHora);

    if (regraMin == null) {
      return null;
    }

    let melhor = null;
    let menorDiff = Infinity;

    for (const item of lista) {
      const minutos =
        toMinutos(
          new Date(
            item.marcado_em
          )
        );

      const diff =
        Math.abs(
          minutos -
          regraMin
        );

      if (diff < menorDiff) {
        menorDiff = diff;
        melhor = item;
      }
    }

    return melhor;
  }

  function removerItemPorId(
    lista,
    idRemover
  ) {
    const idx =
      lista.findIndex(
        (item) =>
          item.id === idRemover
      );

    if (idx >= 0) {
      lista.splice(
        idx,
        1
      );
    }
  }

  function montarLinhasDoDia(lista) {
    if (
      !lista ||
      lista.length === 0
    ) {
      return [];
    }

    const linhas = [];

    const primeiraLinha =
      criarLinhaBase(lista[0]);

    linhas.push(primeiraLinha);

    const entradas = [];
    const intervalosInicio = [];
    const intervalosFim = [];
    const saidas = [];
    const autos = [];

    for (const row of lista) {
      const tipo =
        String(row.tipo || "")
          .trim()
          .toLowerCase();

      if (tipo === "entrada") {
        entradas.push(row);
      } else if (
        tipo === "intervalo_inicio"
      ) {
        intervalosInicio.push(row);
      } else if (
        tipo === "intervalo_fim"
      ) {
        intervalosFim.push(row);
      } else if (
        tipo === "saida"
      ) {
        saidas.push(row);
      } else if (
        tipo === "auto"
      ) {
        autos.push(row);
      }
    }

    if (entradas.length > 0) {
      adicionarCampo(
        primeiraLinha,
        "entrada",
        entradas.shift()
      );
    } else if (
      autos.length > 0
    ) {
      adicionarCampo(
        primeiraLinha,
        "entrada",
        autos.shift()
      );
    }

    let principalIntervaloInicio =
      escolherMaisProximo(
        intervalosInicio,
        primeiraLinha.regras.intervalo_in
      );

    if (
      !principalIntervaloInicio &&
      autos.length > 0
    ) {
      principalIntervaloInicio =
        autos.shift();
    }

    if (principalIntervaloInicio) {
      adicionarCampo(
        primeiraLinha,
        "intervalo_inicio",
        principalIntervaloInicio
      );

      removerItemPorId(
        intervalosInicio,
        principalIntervaloInicio.id
      );
    }

    let principalIntervaloFim =
      escolherMaisProximo(
        intervalosFim,
        primeiraLinha.regras.intervalo_fi
      );

    if (
      !principalIntervaloFim &&
      autos.length > 0
    ) {
      principalIntervaloFim =
        autos.shift();
    }

    if (principalIntervaloFim) {
      adicionarCampo(
        primeiraLinha,
        "intervalo_fim",
        principalIntervaloFim
      );

      removerItemPorId(
        intervalosFim,
        principalIntervaloFim.id
      );
    }

    if (saidas.length > 0) {
      adicionarCampo(
        primeiraLinha,
        "saida",
        saidas.shift()
      );
    } else if (
      autos.length > 0
    ) {
      adicionarCampo(
        primeiraLinha,
        "saida",
        autos.shift()
      );
    }

    while (
      intervalosInicio.length > 0 ||
      intervalosFim.length > 0
    ) {
      const linha =
        criarLinhaBase(lista[0]);

      if (
        intervalosInicio.length > 0
      ) {
        adicionarCampo(
          linha,
          "intervalo_inicio",
          intervalosInicio.shift()
        );
      }

      if (
        intervalosFim.length > 0
      ) {
        adicionarCampo(
          linha,
          "intervalo_fim",
          intervalosFim.shift()
        );
      }

      if (
        linhaTemAlgumaBatida(
          linha
        )
      ) {
        linhas.push(linha);
      }
    }

    while (
      entradas.length > 0 ||
      saidas.length > 0
    ) {
      const linha =
        criarLinhaBase(lista[0]);

      if (
        entradas.length > 0
      ) {
        adicionarCampo(
          linha,
          "entrada",
          entradas.shift()
        );
      }

      if (
        saidas.length > 0
      ) {
        adicionarCampo(
          linha,
          "saida",
          saidas.shift()
        );
      }

      if (
        linhaTemAlgumaBatida(
          linha
        )
      ) {
        linhas.push(linha);
      }
    }

    while (autos.length > 0) {
      const linha =
        criarLinhaBase(lista[0]);

      const a1 =
        autos.shift();

      adicionarCampo(
        linha,
        "entrada",
        a1
      );

      if (autos.length > 0) {
        const a2 =
          autos.shift();

        adicionarCampo(
          linha,
          "saida",
          a2
        );
      }

      if (
        linhaTemAlgumaBatida(
          linha
        )
      ) {
        linhas.push(linha);
      }
    }

    return linhas.filter(
      (linha) =>
        linhaTemAlgumaBatida(
          linha
        )
    );
  }

  const pontosPorDia = {};

  for (const row of rows) {
    const chaveDia =
      formatarChaveDiaRelatorio(
        row
      );

    if (!pontosPorDia[chaveDia]) {
      pontosPorDia[chaveDia] =
        [];
    }

    pontosPorDia[chaveDia].push(
      row
    );
  }

  const turnosPorDia = {};

  for (
    const [chaveDia, lista]
    of Object.entries(
      pontosPorDia
    )
  ) {
    turnosPorDia[chaveDia] =
      montarLinhasDoDia(
        lista
      );
  }

  const final = [];

  const diasNoMes =
    new Date(
      anoNum,
      mesNum,
      0
    ).getDate();

  for (
    let dia = 1;
    dia <= diasNoMes;
    dia++
  ) {
    const dataAtual =
      new Date(
        anoNum,
        mesNum - 1,
        dia
      );

    dataAtual.setHours(
      0,
      0,
      0,
      0
    );

    const chaveDia =
      formatarChaveDia(
        dataAtual
      );

    const turnosDoDia =
      turnosPorDia[chaveDia] ||
      [];

    const atestadoInfo =
      diaTemAtestado(
        dataAtual
      );

    /* =====================================================
       ID DO ATESTADO
    ===================================================== */

    const atestadoId =
      atestadoInfo?.atestado_id
        ? Number(
          atestadoInfo.atestado_id
        )
        : null;


    /* =====================================================
       ARQUIVO
    ===================================================== */

    const arquivoAtestado =
      atestadoInfo?.arquivo ||
      null;


    /* =====================================================
       REPOR HORAS
    ===================================================== */

    const atestadoReporHoras =
      !!atestadoInfo?.repor_horas;

    const ajusteDia =
      mapaAjustes[chaveDia] ||
      {
        falta: false,
        folga: false,
        ferias: false,
        falta_justificada: false,
        justificativa_falta: "",
        feriado: false,
      };

    const faltaDoDia =
      !!ajusteDia.falta;

    const folgaDoDia =
      !!ajusteDia.folga;

    const feriasDoDia =
      !!ajusteDia.ferias;

    const faltaJustificadaDoDia =
      !!ajusteDia.falta_justificada;

    const feriadoDoDia =
      !!ajusteDia.feriado;

    const atestadoDoDia =
  Boolean(atestadoInfo);

    if (
      atestadoDoDia &&
      atestadoReporHoras
    ) {
      const entradaMin =
        horaParaMinutos(
          funcionario.chegada
        );

      const intervaloInicioMin =
        horaParaMinutos(
          funcionario.intervalo_inicio
        );

      const intervaloFimMin =
        horaParaMinutos(
          funcionario.intervalo_fim
        );

      const saidaMin =
        horaParaMinutos(
          funcionario.saida
        );

      let minutosPrevistos = 0;

      if (
        entradaMin != null &&
        intervaloInicioMin != null &&
        intervaloFimMin != null &&
        saidaMin != null
      ) {
        let primeiroPeriodo =
          intervaloInicioMin -
          entradaMin;

        let segundoPeriodo =
          saidaMin -
          intervaloFimMin;

        if (
          primeiroPeriodo < 0
        ) {
          primeiroPeriodo +=
            1440;
        }

        if (
          segundoPeriodo < 0
        ) {
          segundoPeriodo +=
            1440;
        }

        minutosPrevistos =
          primeiroPeriodo +
          segundoPeriodo;
      }

      let minutosTrabalhados =
        0;

      let linhaComBatida =
        null;

      if (
        turnosDoDia.length > 0
      ) {
        linhaComBatida =
          turnosDoDia[0];

        const calculadoBatidas =
          calcularDia({
            pontos:
              linhaComBatida,

            regras:
              linhaComBatida.regras,

            ehLinhaExtra:
              false,

            falta:
              false,
          });

        const totalTexto =
          calculadoBatidas.total_horas ||
          "";

        const partes =
          String(totalTexto)
            .replace("h", ":")
            .replace("m", "")
            .split(":");

        const h =
          Number(partes[0]);

        const m =
          Number(partes[1]);

        if (
          !Number.isNaN(h) &&
          !Number.isNaN(m)
        ) {
          minutosTrabalhados =
            h * 60 + m;
        }
      }

      const minutosFaltantes =
        Math.max(
          0,
          minutosPrevistos -
          minutosTrabalhados
        );

      const saldoAtestado =
        -Math.abs(
          minutosFaltantes
        );

      final.push(
        linhaBaseResposta(
          dataAtual,
          {
            entrada:
              linhaComBatida?.entrada
                ? formatarHora(
                  linhaComBatida.entrada
                )
                : "",

            intervalo_inicio:
              linhaComBatida?.intervalo_inicio
                ? formatarHora(
                  linhaComBatida.intervalo_inicio
                )
                : "",

            intervalo_fim:
              linhaComBatida?.intervalo_fim
                ? formatarHora(
                  linhaComBatida.intervalo_fim
                )
                : "",

            saida:
              linhaComBatida?.saida
                ? formatarHora(
                  linhaComBatida.saida
                )
                : "",

            total_horas:
              minutosTrabalhados > 0
                ? `${Math.floor(
                  minutosTrabalhados / 60
                )}h ${minutosTrabalhados % 60
                }m`
                : "",

            saldo_bruto:
              saldoAtestado,

            atraso_total:
              formatarSaldo(
                saldoAtestado
              ),

            atestado:
              true,

            atestado_id:
              atestadoId,

            atestado_repor_horas:
              true,

            arquivo_atestado:
              arquivoAtestado,

            feriado:
              feriadoDoDia,

            ids_originais:
              linhaComBatida?.ids_originais ||
              {},
          }
        )
      );

      continue;
    }

    if (faltaDoDia) {
      final.push(
        linhaBaseResposta(
          dataAtual,
          {
            saldo_bruto: 0,

            atraso_total:
              formatarSaldo(0),

            falta: true,

            feriado:
              feriadoDoDia,
          }
        )
      );

      continue;
    }

    if (faltaJustificadaDoDia) {
      const regrasFaltaJustificada = {
        entrada:
          funcionario.chegada,

        intervalo_in:
          funcionario.intervalo_inicio,

        intervalo_fi:
          funcionario.intervalo_fim,

        saida:
          funcionario.saida,
      };

      const calculadoFaltaJustificada =
        calcularDia({
          pontos: {},

          regras:
            regrasFaltaJustificada,

          ehLinhaExtra:
            false,

          falta:
            true,
        });

      const saldo =
        Number(
          calculadoFaltaJustificada.saldo_bruto
        ) || 0;

      final.push(
        linhaBaseResposta(
          dataAtual,
          {
            entrada:
              calculadoFaltaJustificada.entrada ||
              "",

            intervalo_inicio:
              calculadoFaltaJustificada.intervalo_inicio ||
              "",

            intervalo_fim:
              calculadoFaltaJustificada.intervalo_fim ||
              "",

            saida:
              calculadoFaltaJustificada.saida ||
              "",

            saldo_bruto:
              saldo,

            atraso_total:
              formatarSaldo(
                saldo
              ),

            falta_justificada:
              true,

            justificativa_falta:
              ajusteDia.justificativa_falta ||
              "",

            feriado:
              feriadoDoDia,
          }
        )
      );

      continue;
    }

    if (folgaDoDia) {
      final.push(
        linhaBaseResposta(
          dataAtual,
          {
            folga: true,
            feriado:
              feriadoDoDia,
          }
        )
      );

      continue;
    }

    if (feriasDoDia) {
      final.push(
        linhaBaseResposta(
          dataAtual,
          {
            ferias: true,
            feriado:
              feriadoDoDia,
          }
        )
      );

      continue;
    }

    if (turnosDoDia.length > 0) {
      const intervalosExtrasPrimeiraLinha =
        [];

      turnosDoDia.forEach(
        (turno, index) => {
          if (index === 0) {
            return;
          }

          const ehLinhaSoDeIntervalo =
            !turno.entrada &&
            !turno.saida &&
            turno.intervalo_inicio &&
            turno.intervalo_fim;

          if (ehLinhaSoDeIntervalo) {
            intervalosExtrasPrimeiraLinha.push({
              inicio:
                turno.intervalo_inicio,

              fim:
                turno.intervalo_fim,
            });
          }
        }
      );

      turnosDoDia.forEach(
        (turno, index) => {
          let result = {
            entrada:
              formatarHora(
                turno.entrada
              ),

            intervalo_inicio:
              formatarHora(
                turno.intervalo_inicio
              ),

            intervalo_fim:
              formatarHora(
                turno.intervalo_fim
              ),

            saida:
              formatarHora(
                turno.saida
              ),

            total_horas: "",

            saldo_bruto: 0,
          };

          const ehLinhaSoDeIntervalo =
            !turno.entrada &&
            !turno.saida &&
            turno.intervalo_inicio &&
            turno.intervalo_fim;

          const pontosCalculo =
            index === 0
              ? {
                ...turno,

                intervalosExtras:
                  intervalosExtrasPrimeiraLinha,
              }
              : turno;

          if (turno.entrada) {
            const calculado =
              calcularDia({
                pontos:
                  pontosCalculo,

                regras:
                  turno.regras,

                ehLinhaExtra:
                  index > 0,

                falta:
                  false,
              });

            result = {
              entrada:
                calculado.entrada ||
                formatarHora(
                  turno.entrada
                ),

              intervalo_inicio:
                calculado.intervalo_inicio ||
                formatarHora(
                  turno.intervalo_inicio
                ),

              intervalo_fim:
                calculado.intervalo_fim ||
                formatarHora(
                  turno.intervalo_fim
                ),

              saida:
                calculado.saida ||
                formatarHora(
                  turno.saida
                ),

              total_horas:
                calculado.total_horas ||
                "",

              saldo_bruto:
                Number(
                  calculado.saldo_bruto
                ) || 0,
            };
          } else if (
            ehLinhaSoDeIntervalo
          ) {
            result = {
              entrada: "",

              intervalo_inicio:
                formatarHora(
                  turno.intervalo_inicio
                ),

              intervalo_fim:
                formatarHora(
                  turno.intervalo_fim
                ),

              saida: "",

              total_horas: "",

              saldo_bruto: 0,
            };
          }

          final.push({
            empresa_id:
              empresaId,

            funcionario_id:
              funcionario.id,

            data:
              dataAtual.toLocaleDateString(
                "pt-BR"
              ),

            nome:
              turno.nome ||
              funcionario.nome,

            cpf:
              turno.cpf ||
              funcionario.cpf,

            entrada:
              result.entrada ||
              "",

            intervalo_inicio:
              result.intervalo_inicio ||
              "",

            intervalo_fim:
              result.intervalo_fim ||
              "",

            saida:
              result.saida ||
              "",

            total_horas:
              result.total_horas ||
              "",

            saldo_bruto:
              Number(
                result.saldo_bruto
              ) || 0,

            atraso_total:
              formatarSaldo(
                Number(
                  result.saldo_bruto
                ) || 0
              ),

            atestado:
              atestadoDoDia,

            atestado_id:
              atestadoId,

            atestado_repor_horas:
              false,

            arquivo_atestado:
              arquivoAtestado,
            falta: false,
            folga: false,
            ferias: false,

            falta_justificada:
              false,

            justificativa_falta:
              "",

            feriado:
              feriadoDoDia,

            ids_originais:
              turno.ids_originais ||
              {},
          });
        }
      );
    } else {
      final.push(
        linhaBaseResposta(
          dataAtual,
          {
            atestado:
              atestadoDoDia,

            atestado_id:
              atestadoId,

            atestado_repor_horas:
              false,

            arquivo_atestado:
              arquivoAtestado,

            feriado:
              feriadoDoDia,
          }
        )
      );
    }
  }

  return final;
}


/* =========================================================
   RELATÓRIO DE UM FUNCIONÁRIO
========================================================= */

async function relatorioFuncionario(
  req,
  res
) {
  try {
    const { id } =
      req.params;

    const {
      mes,
      ano,
    } = req.query;

    const empresaId =
      obterEmpresaIdDaRequisicao(
        req
      );

    console.log(
      "📊 RELATÓRIO:",
      {
        usuario:
          req.user?.username,

        role:
          req.user?.role,

        empresa_id:
          req.user?.empresa_id,

        empresa_identificada:
          empresaId,

        funcionario:
          id,

        mes,
        ano,
      }
    );

    if (!empresaId) {
      return res
        .status(400)
        .json({
          error:
            "Não foi possível identificar a empresa do usuário logado.",
        });
    }

    const dados =
      await gerarRelatorioFuncionario(
        id,
        mes,
        ano,
        empresaId
      );

    return res.json(
      dados
    );
  } catch (error) {
    console.error(
      "Erro ao gerar relatório do funcionário:",
      error
    );

    if (
      error.message ===
      "Funcionário não encontrado." ||
      error.message ===
      "Empresa não encontrada."
    ) {
      return res
        .status(404)
        .json({
          error:
            error.message,
        });
    }

    if (
      error.message ===
      "Empresa desativada."
    ) {
      return res
        .status(403)
        .json({
          error:
            error.message,
        });
    }

    if (
      error.message ===
      "Parâmetros inválidos."
    ) {
      return res
        .status(400)
        .json({
          error:
            error.message,
        });
    }

    return res.status(500).json({
  error: "Erro ao gerar relatório.",
  });}
}


/* =========================================================
   RELATÓRIO DE TODOS OS FUNCIONÁRIOS
========================================================= */

async function relatorioTodosFuncionarios(
  req,
  res
) {
  try {
    const {
      mes,
      ano,
    } = req.query;

    const mesNum =
      Number(mes);

    const anoNum =
      Number(ano);

    if (
      !Number.isInteger(mesNum) ||
      mesNum < 1 ||
      mesNum > 12 ||
      !Number.isInteger(anoNum) ||
      anoNum < 2000 ||
anoNum > 9998
    ) {
      return res
        .status(400)
        .json({
          error:
            "Mês e ano são obrigatórios e devem ser válidos.",
        });
    }

    const empresaId =
      obterEmpresaIdDaRequisicao(
        req
      );

    console.log(
      "📊 RELATÓRIO TODOS:",
      {
        usuario:
          req.user?.username,

        role:
          req.user?.role,

        empresa_id_jwt:
          req.user?.empresa_id,

        empresa_identificada:
          empresaId,

        mes:
          mesNum,

        ano:
          anoNum,
      }
    );

    if (!empresaId) {
      return res
        .status(400)
        .json({
          error:
            "Não foi possível identificar a empresa do usuário logado.",
        });
    }

    const empresaResult =
      await pool.query(
        `
        SELECT
          id,
          nome,
          nome_fantasia,
          ativo
        FROM empresas
        WHERE id = $1
        LIMIT 1
        `,
        [empresaId]
      );

    if (
      empresaResult.rows.length === 0
    ) {
      return res
        .status(404)
        .json({
          error:
            "Empresa não encontrada.",
        });
    }

    const empresa =
      empresaResult.rows[0];

    if (!empresa.ativo) {
      return res
        .status(403)
        .json({
          error:
            "Empresa desativada.",
        });
    }

    const {
      rows: funcionarios,
    } =
      await pool.query(
        `
        SELECT
          id,
          empresa_id,
          nome,
          cpf
        FROM funcionarios
        WHERE empresa_id = $1
          AND ativo = true
        ORDER BY nome ASC
        `,
        [empresaId]
      );

    const relatorios = [];

    for (
      const funcionario
      of funcionarios
    ) {
      const dados =
        await gerarRelatorioFuncionario(
          funcionario.id,
          mesNum,
          anoNum,
          empresaId
        );

      relatorios.push({
        funcionario: {
          id:
            funcionario.id,

          empresa_id:
            funcionario.empresa_id,

          nome:
            funcionario.nome,

          cpf:
            funcionario.cpf,
        },

        dados,
      });
    }

    return res.json({
      ok: true,

      empresa: {
        id:
          empresa.id,

        nome:
          empresa.nome_fantasia ||
          empresa.nome,
      },

      mes:
        mesNum,

      ano:
        anoNum,

      total_funcionarios:
        funcionarios.length,

      relatorios,
    });
  } catch (error) {
    console.error(
      "Erro ao gerar relatório de todos:",
      error
    );

    return res.status(500).json({
  error: "Erro ao gerar relatório.",
});}
}


/* =========================================================
   EXPORTS
========================================================= */

module.exports = {
  gerarRelatorioFuncionario,
  relatorioFuncionario,
  relatorioTodosFuncionarios,
};