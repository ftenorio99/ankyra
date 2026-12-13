/**
 * Competência mensal e data civil (ADR 0007).
 *
 * Tudo é aritmética de calendário: nenhuma função usa `Date`, o relógio ou
 * fuso. As datas civis já chegam no fuso America/Sao_Paulo.
 */

/** Mês do domínio, no formato `AAAA-MM`. */
export type Competence = string;

/** Data civil `AAAA-MM-DD` que existe no calendário gregoriano. */
export type CivilDate = string;

const MIN_YEAR = 1000;
const MAX_YEAR = 9999;
const COMPETENCE_PATTERN = /^(\d{4})-(\d{2})$/;
const CIVIL_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

interface YearMonth {
  year: number;
  month: number;
}

function isLeapYear(year: number): boolean {
  return year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
}

function daysInMonth(year: number, month: number): number {
  if (month === 2) return isLeapYear(year) ? 29 : 28;
  return [4, 6, 9, 11].includes(month) ? 30 : 31;
}

function isValidYearMonth(year: number, month: number): boolean {
  return year >= MIN_YEAR && year <= MAX_YEAR && month >= 1 && month <= 12;
}

function pad(value: number, length: number): string {
  return String(value).padStart(length, "0");
}

function format({ year, month }: YearMonth): Competence {
  return `${pad(year, 4)}-${pad(month, 2)}`;
}

function toYearMonth(value: string): YearMonth {
  const match = COMPETENCE_PATTERN.exec(value);
  if (match) {
    const year = Number(match[1]);
    const month = Number(match[2]);
    if (isValidYearMonth(year, month)) return { year, month };
  }
  throw new RangeError(`competência inválida: ${value}`);
}

/** Índice absoluto do mês, para somar e subtrair meses. */
function toIndex({ year, month }: YearMonth): number {
  return year * 12 + (month - 1);
}

function fromIndex(index: number): YearMonth {
  return { year: Math.floor(index / 12), month: (index % 12) + 1 };
}

/** Valida e devolve a competência `AAAA-MM`; lança `RangeError` se inválida. */
export function parseCompetence(value: string): Competence {
  return format(toYearMonth(value));
}

/** Diz se o texto é uma data civil `AAAA-MM-DD` que existe no calendário. */
export function isCivilDate(value: string): boolean {
  const match = CIVIL_DATE_PATTERN.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  return (
    isValidYearMonth(year, month) && day >= 1 && day <= daysInMonth(year, month)
  );
}

/** Competência da data civil (`2026-11-30` → `2026-11`). */
export function competenceFromDate(date: CivilDate): Competence {
  if (!isCivilDate(date)) {
    throw new RangeError(`data inválida: ${date}`);
  }
  return date.slice(0, 7);
}

/** Soma meses (inclusive negativos e zero): `2026-12 + 1 = 2027-01`. */
export function addMonths(competence: Competence, months: number): Competence {
  if (!Number.isInteger(months)) {
    throw new RangeError(`quantidade de meses precisa ser inteira: ${months}`);
  }
  const result = fromIndex(toIndex(toYearMonth(competence)) + months);
  if (!isValidYearMonth(result.year, result.month)) {
    throw new RangeError(
      `competência fora do intervalo: ${competence} + ${months}`,
    );
  }
  return format(result);
}

/** Diferença em meses `later − earlier`; mesmo mês dá 0. */
export function monthsSince(later: Competence, earlier: Competence): number {
  return toIndex(toYearMonth(later)) - toIndex(toYearMonth(earlier));
}

/** Último dia do mês como data civil (`2028-02` → `2028-02-29`). */
export function lastDay(competence: Competence): CivilDate {
  const yearMonth = toYearMonth(competence);
  const day = daysInMonth(yearMonth.year, yearMonth.month);
  return `${format(yearMonth)}-${pad(day, 2)}`;
}

/** Mês do ano, de 1 a 12. */
export function monthOfYear(competence: Competence): number {
  return toYearMonth(competence).month;
}

/** Número do dia desde uma origem fixa, para somar dias sem `Date`. */
function toDayNumber(year: number, month: number, day: number): number {
  // Algoritmo de dias civis (calendário gregoriano proléptico).
  const y = month <= 2 ? year - 1 : year;
  const era = Math.floor(y / 400);
  const yearOfEra = y - era * 400;
  const shiftedMonth = month > 2 ? month - 3 : month + 9;
  const dayOfYear = Math.floor((153 * shiftedMonth + 2) / 5) + day - 1;
  const dayOfEra =
    yearOfEra * 365 +
    Math.floor(yearOfEra / 4) -
    Math.floor(yearOfEra / 100) +
    dayOfYear;
  return era * 146097 + dayOfEra;
}

function fromDayNumber(dayNumber: number): {
  year: number;
  month: number;
  day: number;
} {
  const era = Math.floor(dayNumber / 146097);
  const dayOfEra = dayNumber - era * 146097;
  const yearOfEra = Math.floor(
    (dayOfEra -
      Math.floor(dayOfEra / 1460) +
      Math.floor(dayOfEra / 36524) -
      Math.floor(dayOfEra / 146096)) /
      365,
  );
  const dayOfYear =
    dayOfEra -
    (365 * yearOfEra + Math.floor(yearOfEra / 4) - Math.floor(yearOfEra / 100));
  const shiftedMonth = Math.floor((5 * dayOfYear + 2) / 153);
  const day = dayOfYear - Math.floor((153 * shiftedMonth + 2) / 5) + 1;
  const month = shiftedMonth < 10 ? shiftedMonth + 3 : shiftedMonth - 9;
  const year = yearOfEra + era * 400 + (month <= 2 ? 1 : 0);
  return { year, month, day };
}

/** Soma dias a uma data civil (inclusive negativos e zero): `2026-12-31 + 1 = 2027-01-01`. */
export function addDays(date: CivilDate, days: number): CivilDate {
  if (!isCivilDate(date)) {
    throw new RangeError(`data inválida: ${date}`);
  }
  if (!Number.isSafeInteger(days)) {
    throw new RangeError(`quantidade de dias precisa ser inteira: ${days}`);
  }
  const result = fromDayNumber(
    toDayNumber(
      Number(date.slice(0, 4)),
      Number(date.slice(5, 7)),
      Number(date.slice(8, 10)),
    ) + days,
  );
  if (!isValidYearMonth(result.year, result.month)) {
    throw new RangeError(`data fora do intervalo: ${date} + ${days}`);
  }
  return `${pad(result.year, 4)}-${pad(result.month, 2)}-${pad(result.day, 2)}`;
}
