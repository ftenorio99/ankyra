import {
  type Competence,
  type SelicSeries,
  addMonths,
  changeAfterClose,
  lastDay,
  planType,
} from "@ankyra/core";
import { monthNameInFull } from "../../app/(app)/plano/plan-text";
import { civilDateInSaoPaulo } from "../../lib/civil-date";
import { planEnd } from "../plan/simulation";

/** Tipos de aviso (SPEC-94); são os valores de `notification_log.kind`. */
export type ReminderKind = "plan-available" | "selic-change";

/** Um aviso a enviar: `key` identifica o evento (competência ou data da mudança). */
export type Reminder = { kind: ReminderKind; key: string; text: string };

/** Mudanças da Selic mais antigas que isto não geram aviso (evita avisos velhos na estreia). */
export const SELIC_CHANGE_MAX_AGE_DAYS = 10;

export type PendingRemindersInput = {
  series: SelicSeries;
  now: Date;
  /** Há fechamento ativo para `alvo` (RN-23, RN-24). */
  hasActiveClose: boolean;
  /** Domínio público do app, sem `https://`, para o link da mensagem. */
  domain: string;
};

function monthName(competence: Competence): string {
  return monthNameInFull(Number(String(competence).slice(5, 7)));
}

/** "14.75" → "14,75". */
function percent(value: number): string {
  return value.toFixed(2).replace(".", ",");
}

/** Data civil "2026-12-10" → "10/12". */
function dayMonth(date: string): string {
  return `${date.slice(8, 10)}/${date.slice(5, 7)}`;
}

function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);
}

/**
 * Avisos que o momento pede (SPEC-94), antes de olhar o que já foi enviado.
 * Puro: série, relógio e fechamento entram por parâmetro. Os textos não levam
 * nenhum dado da carteira: só a Selic (pública), o mês e o tipo do plano.
 *
 * - `plan-available` (RN-03, RF-64): a série cobre o último dia de `fim` e
 *   `alvo` não foi concluído.
 * - `selic-change` (RN-21, RF-35): a mudança mais recente depois de `fim`,
 *   com até {@link SELIC_CHANGE_MAX_AGE_DAYS} dias.
 */
export function pendingReminders(input: PendingRemindersInput): Reminder[] {
  const { series, now, hasActiveClose, domain } = input;
  const fim = planEnd(now);
  const alvo = addMonths(fim, 1);
  const today = civilDateInSaoPaulo(now);
  const reminders: Reminder[] = [];

  const lastPoint = series.at(-1);
  const covered = lastPoint !== undefined && lastPoint.date >= lastDay(fim);
  if (covered && !hasActiveClose) {
    const type = planType(series, fim).type;
    const typeText =
      type === "rebalance" ? "rebalanceamento integral" : "aporte";
    reminders.push({
      kind: "plan-available",
      key: String(alvo),
      text:
        `O plano de ${monthName(alvo)} está disponível. Tipo: ${typeText}. ` +
        `Abra o Ankyra para conferir: https://${domain}/`,
    });
  }

  const change = changeAfterClose(series, fim);
  if (
    change !== null &&
    daysBetween(change.date, today) <= SELIC_CHANGE_MAX_AGE_DAYS
  ) {
    const index = series.findIndex((point) => point.date === change.date);
    const previous = series[index - 1];
    const current = series[index];
    if (previous !== undefined && current !== undefined) {
      reminders.push({
        kind: "selic-change",
        key: change.date,
        text:
          `A meta Selic mudou em ${dayMonth(change.date)}: de ${percent(previous.value)}% ` +
          `para ${percent(current.value)}%. O plano deste mês não muda; a regra é ` +
          `reavaliada no fechamento de ${monthName(alvo)}. ` +
          `Detalhes na tela Sinais: https://${domain}/sinais`,
      });
    }
  }
  return reminders;
}
