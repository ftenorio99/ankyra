/**
 * Calendário das reuniões do Copom (RN-06).
 *
 * Função pura: o JSON já lido entra por parâmetro, e a data de hoje também. O
 * núcleo não lê arquivo nem relógio; quem carrega `config/copom.json` é a
 * camada que chama (testes e, depois, o servidor).
 */
import { type CivilDate, isCivilDate } from "./competence";

/** Uma reunião ordinária: primeiro e último dia (ambos inclusive). */
export interface CopomMeeting {
  start: CivilDate;
  end: CivilDate;
}

/** Calendário validado, em ordem cronológica e sem reuniões sobrepostas. */
export interface CopomCalendar {
  readonly meetings: readonly CopomMeeting[];
}

/** Erro de carga do calendário, com todos os problemas encontrados. */
export class CopomCalendarError extends Error {
  readonly issues: readonly string[];

  constructor(issues: readonly string[]) {
    super(`calendário do Copom inválido:\n- ${issues.join("\n- ")}`);
    this.name = "CopomCalendarError";
    this.issues = issues;
  }
}

/** Não há reunião cadastrada a partir da data pedida. */
export class NoUpcomingMeetingError extends Error {
  readonly today: CivilDate;

  constructor(today: CivilDate) {
    super(`nenhuma reunião cadastrada a partir de ${today}`);
    this.name = "NoUpcomingMeetingError";
    this.today = today;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Valida o JSON do calendário (`{ "meetings": [{ "start", "end" }] }`) e devolve
 * as reuniões. Rejeita data fora de `AAAA-MM-DD` ou inexistente, `end` antes de
 * `start`, reuniões fora de ordem ou sobrepostas e lista vazia.
 */
export function loadCopomCalendar(json: unknown): CopomCalendar {
  if (!isRecord(json) || !Array.isArray(json.meetings)) {
    throw new CopomCalendarError([
      "campo `meetings` ausente ou não é uma lista",
    ]);
  }
  const issues: string[] = [];
  const meetings: CopomMeeting[] = [];
  if (json.meetings.length === 0) issues.push("lista de reuniões vazia");

  json.meetings.forEach((raw: unknown, index: number) => {
    const label = `reunião ${index + 1}`;
    if (!isRecord(raw)) {
      issues.push(`${label}: não é um objeto com start e end`);
      return;
    }
    const { start, end } = raw;
    if (typeof start !== "string" || !isCivilDate(start)) {
      issues.push(`${label}: start inválido (${String(start)})`);
      return;
    }
    if (typeof end !== "string" || !isCivilDate(end)) {
      issues.push(`${label}: end inválido (${String(end)})`);
      return;
    }
    if (end < start) {
      issues.push(`${label}: end ${end} é anterior a start ${start}`);
      return;
    }
    const previous = meetings.at(-1);
    if (previous && start <= previous.end) {
      issues.push(
        `${label}: começa em ${start}, fora de ordem ou sobreposta à anterior (termina em ${previous.end})`,
      );
      return;
    }
    meetings.push({ start, end });
  });

  if (issues.length > 0) throw new CopomCalendarError(issues);
  return { meetings };
}

/**
 * RN-06: a reunião que ainda não terminou na data de `today`, isto é, a primeira
 * com `end >= today`. Numa reunião em andamento, devolve essa mesma reunião.
 * Depois da última reunião cadastrada, lança `NoUpcomingMeetingError`, sem
 * inventar data.
 */
export function nextMeeting(
  calendar: CopomCalendar,
  today: CivilDate,
): CopomMeeting {
  if (!isCivilDate(today)) {
    throw new RangeError(`data inválida: ${today}`);
  }
  const meeting = calendar.meetings.find((item) => item.end >= today);
  if (!meeting) throw new NoUpcomingMeetingError(today);
  return { start: meeting.start, end: meeting.end };
}
