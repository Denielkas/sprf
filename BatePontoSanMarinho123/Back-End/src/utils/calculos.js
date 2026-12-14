function horaParaMin(h) {
  if (typeof h !== "string") return null;

  const texto = h.trim();

  if (
    !/^([01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(texto)
  ) {
    return null;
  }

  const [hh, mm] = texto.split(":").map(Number);

  return hh * 60 + mm;
}

function minFromDateLocal(d) {
  if (
    !(d instanceof Date) ||
    !Number.isFinite(d.getTime())
  ) {
    return null;
  }

  return d.getHours() * 60 + d.getMinutes();
}

/* =========================================
   MINUTOS CONSIDERANDO A DATA REAL
========================================= */

function minutoReal(d) {
  if (
    !(d instanceof Date) ||
    !Number.isFinite(d.getTime())
  ) {
    return null;
  }

  return Math.floor(d.getTime() / 60000);
}

function diffMinutos(inicio, fim) {
  if (
    !Number.isFinite(inicio) ||
    !Number.isFinite(fim)
  ) {
    return 0;
  }

  let diff = fim - inicio;

  if (diff < 0) diff += 1440;

  return diff;
}

function formatarSaldo(minutos) {
  const valor = Number(minutos);

  const total = Number.isFinite(valor)
    ? Math.trunc(valor)
    : 0;

  const sinal = total < 0 ? "-" : "+";
  const abs = Math.abs(total);

  return `${sinal}${Math.floor(abs / 60)}h ${abs % 60}m`;
}

function formatarHora(d) {
  return minutoReal(d) !== null
    ? d.toLocaleTimeString("pt-BR", {
        hour: "2-digit",
        minute: "2-digit",
      })
    : "--:--";
}

/* =========================================
   CARGA HORÁRIA PREVISTA
========================================= */

function calcularCargaHorariaRegra(regras = {}) {
  const entrada = horaParaMin(regras.entrada);
  const inicio = horaParaMin(regras.intervalo_in);
  const fim = horaParaMin(regras.intervalo_fi);
  const saida = horaParaMin(regras.saida);

  if (
    [entrada, inicio, fim, saida]
      .some(v => v === null)
  ) {
    return 0;
  }

  return (
    diffMinutos(entrada, inicio) +
    diffMinutos(fim, saida)
  );
}

/* =========================================
   CALCULAR JORNADA
========================================= */

function calcularDia({
  pontos,
  regras,
  ehLinhaExtra = false,
  falta = false,
}) {
  const {
    entrada,
    intervalo_inicio,
    intervalo_fim,
    saida,
    intervalosExtras = [],
  } = pontos || {};

  const cargaPrevista =
    calcularCargaHorariaRegra(regras);

  /* =====================================
     FALTA
  ===================================== */

  if (falta) {
    return {
      entrada: "--:--",
      intervalo_inicio: "--:--",
      intervalo_fim: "--:--",
      saida: "--:--",
      total_horas: "0h 0m",
      saldo_bruto: -cargaPrevista,
    };
  }

  /* =====================================
     HORÁRIOS REAIS
  ===================================== */

  const e = minutoReal(entrada);
  const i = minutoReal(intervalo_inicio);
  const r = minutoReal(intervalo_fim);
  const s = minutoReal(saida);

  const periodos = [];

  function adicionarPeriodo(inicio, fim) {
    if (
      inicio !== null &&
      fim !== null &&
      fim >= inicio
    ) {
      periodos.push([inicio, fim]);
    }
  }

  /* =====================================
     PERÍODOS TRABALHADOS
  ===================================== */

  if (e !== null) {
    if (
      i !== null &&
      i >= e &&
      (s === null || i <= s)
    ) {
      adicionarPeriodo(e, i);

      if (r !== null && r >= i) {
        adicionarPeriodo(r, s);
      }

    } else if (i === null && r === null) {
      adicionarPeriodo(e, s);
    }
  }

  /* =====================================
     ORGANIZAR INTERVALOS EXTRAS
  ===================================== */

  const extras = [];

  for (
    const extra of Array.isArray(intervalosExtras)
      ? intervalosExtras
      : []
  ) {
    const ini = minutoReal(extra?.inicio);
    const fim = minutoReal(extra?.fim);

    if (
      ini !== null &&
      fim !== null &&
      fim > ini
    ) {
      extras.push([ini, fim]);
    }
  }

  extras.sort((a, b) => a[0] - b[0]);

  /* =====================================
     UNIFICAR INTERVALOS SOBREPOSTOS
  ===================================== */

  const unidos = [];

  for (const [ini, fim] of extras) {
    const ultimo =
      unidos[unidos.length - 1];

    if (ultimo && ini <= ultimo[1]) {
      ultimo[1] = Math.max(
        ultimo[1],
        fim
      );

    } else {
      unidos.push([ini, fim]);
    }
  }

  /* =====================================
     CALCULAR TEMPO TRABALHADO

     Desconta apenas os intervalos que
     estão dentro dos períodos trabalhados.
  ===================================== */

  let trabalhado = 0;

  for (const [ini, fim] of periodos) {
    trabalhado += fim - ini;

    for (const [a, b] of unidos) {
      trabalhado -= Math.max(
        0,

        Math.min(fim, b) -
        Math.max(ini, a)
      );
    }
  }

  trabalhado = Math.max(0, trabalhado);

  /* =====================================
     CALCULAR SALDO DO DIA
  ===================================== */

  const saldoDia = ehLinhaExtra
    ? trabalhado
    : trabalhado > 0
      ? trabalhado - cargaPrevista
      : 0;

  /* =====================================
     RETORNAR RESULTADO
  ===================================== */

  return {
    entrada: formatarHora(entrada),

    intervalo_inicio:
      formatarHora(intervalo_inicio),

    intervalo_fim:
      formatarHora(intervalo_fim),

    saida: formatarHora(saida),

    total_horas:
      trabalhado > 0
        ? `${Math.floor(trabalhado / 60)}h ${trabalhado % 60}m`
        : "--",

    saldo_bruto: saldoDia,
  };
}

module.exports = {
  horaParaMin,
  minFromDateLocal,
  diffMinutos,
  formatarSaldo,
  formatarHora,
  calcularCargaHorariaRegra,
  calcularDia,
};