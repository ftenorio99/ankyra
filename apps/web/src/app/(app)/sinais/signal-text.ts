import {
  type MeetingDecision,
  addMonths,
  competenceFromDate,
} from "@ankyra/core";
import type {
  SignalSimulation,
  SignalView,
} from "../../../server/signal/signal-view";
import {
  formatBRL,
  formatCivilDate,
  formatPp,
  formatSelicRate,
} from "../../../lib/format";
import { competenceInFull, monthNameInFull } from "../plano/plan-text";

/** Vista com a série em dia: a única que tem conclusão, justificativa e simulação. */
export type ReadySignalView = Extract<SignalView, { status: "ready" }>;

const MONTHS_BETWEEN = 3;

/** Conclusão da abertura pelo estado anterior e pelo atual (tabela de SPEC-49). */
export function conclusionText(
  previousState: "inside" | "outside",
  state: "inside" | "outside",
): string {
  if (previousState === "inside" && state === "inside") {
    return "Nada a fazer. O bloco Brasil fica.";
  }
  if (previousState === "outside" && state === "inside") {
    return "Brasil volta. O plano deste mês rebalanceia a carteira.";
  }
  if (previousState === "inside" && state === "outside") {
    return "Brasil sai. O plano deste mês leva o bloco para a Âncora.";
  }
  return "Brasil continua fora. O valor fica na Âncora.";
}

/** Nome do mês de um AAAA-MM, sem ano. */
function monthOf(competence: string): string {
  return monthNameInFull(Number(competence.slice(5, 7)));
}

/** Justificativa do estado (RF-30, RN-04), com a variação e a data da última mudança. */
export function justificationText(view: ReadySignalView): string {
  const { state } = view;
  const last = state.lastChange;
  if (last === null || state.changePp === null) {
    return "Não há mudança da meta Selic na série gravada.";
  }
  const amount = formatPp(Math.abs(state.changePp));
  const date = formatCivilDate(last);
  if (state.changePp < 0) {
    return `A última mudança da Selic foi um corte de ${amount} pp, em ${date}.`;
  }
  if (state.state === "outside") {
    const back = monthOf(addMonths(competenceFromDate(last), MONTHS_BETWEEN));
    return `A última mudança da Selic foi uma alta de ${amount} pp, em ${date}. O bloco volta no fechamento de ${back}, se não houver nova alta.`;
  }
  return `A última mudança da Selic foi uma alta de ${amount} pp, em ${date}, e já passaram os dois meses seguintes.`;
}

/** Aviso de RN-21 com a mudança depois do fim de `fim`, ou `null`. */
export function changeAfterCloseText(view: ReadySignalView): string | null {
  const change = view.changeAfterClose;
  if (change === null) return null;
  const kind = change.changePp > 0 ? "alta" : "corte";
  const alvo = monthOf(addMonths(view.end, 1));
  return `A Selic mudou em ${formatCivilDate(change.date)} (${kind} de ${formatPp(Math.abs(change.changePp))} pp). A regra será reavaliada no fechamento de ${alvo}. O plano deste mês não muda.`;
}

/** Decisão de uma reunião da lista "Selic recente" (RF-32). */
export function decisionText(decision: MeetingDecision): string {
  switch (decision.kind) {
    case "rise":
      return `alta de ${formatPp(decision.changePp)} pp, para ${formatSelicRate(decision.value)}`;
    case "cut":
      return `corte de ${formatPp(Math.abs(decision.changePp))} pp, para ${formatSelicRate(decision.value)}`;
    case "hold":
      return `manutenção em ${formatSelicRate(decision.value)}`;
    case "pending":
      return "aguardando o dado do Banco Central";
  }
}

/**
 * Mediana do Focus em texto com ponto ("13.7500") → percentual com vírgula e ao
 * menos duas casas, sem arredondar a terceira ou a quarta: "13,75%", "11,125%".
 * Opera no texto, sem passar por ponto flutuante.
 */
export function focusRateText(median: string): string {
  const [integer, fraction = ""] = median.split(".");
  const decimals = fraction.replace(/0+$/, "").padEnd(2, "0");
  return `${integer},${decimals}%`;
}

/** Frase de rodapé do Focus: a pesquisa e a data dela, ou a falta de expectativa. */
export function focusNoteText(surveyDate: string | null): string {
  const source =
    surveyDate === null
      ? "Não há expectativa do Focus."
      : `Pesquisa Focus de ${formatCivilDate(surveyDate)}.`;
  return `${source} É só um termômetro.`;
}

/** Texto do estado desatualizado: a série não cobre `fim` (RN-23). */
export function staleText(end: string): string {
  return `Os juros estão desatualizados. O sinal volta quando a série da Selic cobrir ${competenceInFull(end)}.`;
}

/** Meses por extenso: "dezembro de 2026", "setembro a novembro de 2026", "dezembro de 2026 a fevereiro de 2027". */
function monthsPhrase(from: string, to: string): string {
  const fromYear = from.slice(0, 4);
  const toYear = to.slice(0, 4);
  if (from === to) return `${monthOf(from)} de ${fromYear}`;
  if (fromYear === toYear) {
    return `${monthOf(from)} a ${monthOf(to)} de ${toYear}`;
  }
  return `${monthOf(from)} de ${fromYear} a ${monthOf(to)} de ${toYear}`;
}

/** Rótulo do botão de simulação, com o mês da próxima reunião. */
export function simulationLinkText(simulation: SignalSimulation): string {
  return `E se o Copom subir em ${monthOf(
    competenceFromDate(simulation.meeting.end),
  )}?`;
}

/** Conclusão e apoio da simulação (RF-33, RN-22). */
export function simulationTexts(simulation: SignalSimulation): {
  conclusion: string;
  support: string;
} {
  const phrase = monthsPhrase(simulation.outsideFrom, simulation.outsideTo);
  return {
    conclusion: `Brasil fora de ${phrase}.`,
    support: `Com uma alta de ${formatPp(simulation.changePp)} pp em ${formatCivilDate(simulation.date)}, o bloco Brasil sai no fechamento de ${monthOf(simulation.outsideFrom)} e volta no de ${monthOf(simulation.returnsIn)}, se não houver nova alta.`,
  };
}

/** Valor para a Âncora na simulação: `null` quando não há posições (texto com link). */
export function amountText(amountCents: number | null): string | null {
  if (amountCents === null) return null;
  if (amountCents === 0) return "Hoje não há valor no bloco Brasil para mover.";
  return `Iriam ${formatBRL(amountCents)} do bloco Brasil para a Âncora, pelos valores atuais das suas posições.`;
}

/**
 * PTAX gravada com ponto ("5.4350") → reais com duas casas, arredondando a
 * terceira casa meio para cima: "R$ 5,44". Opera no texto, sem ponto flutuante.
 */
export function usdBrlText(value: string): string {
  const [integer = "0", fraction = ""] = value.split(".");
  const digits = fraction.padEnd(3, "0");
  const roundUp = Number(digits[2]) >= 5 ? 1 : 0;
  const cents = Number(integer) * 100 + Number(digits.slice(0, 2)) + roundUp;
  return formatBRL(cents);
}

/**
 * IPCA em 12 meses gravado com ponto ("4.6800", "-0.2500") → percentual com
 * vírgula, ao menos duas casas e o sinal de menos tipográfico: "4,68%",
 * "−0,25%". Opera no texto, sem ponto flutuante.
 */
export function ipcaText(value: string): string {
  return focusRateText(value).replace(/^-/, "−");
}

/** Nota do mês de um indicador do termômetro: "Dado de outubro de 2026." */
export function indicatorMonthText(competence: string): string {
  return `Dado de ${competenceInFull(competence)}.`;
}
