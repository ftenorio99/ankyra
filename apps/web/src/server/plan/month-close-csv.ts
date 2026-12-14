import { ASSET_CLASSES } from "@ankyra/core";
import type { MonthClose } from "../contracts/month-close";

const SEPARATOR = ";";
const BOM = "﻿";

/** Colunas fixas, em português (a ordem é a do arquivo). */
const HEADERS = [
  "competencia",
  "versao_metodologia",
  "sinal",
  "tipo_plano",
  "aporte",
  "valor_antes",
  ...ASSET_CLASSES.map((c) => `ordem_calculada_${c}`),
  ...ASSET_CLASSES.map((c) => `ordem_executavel_${c}`),
  "concluido_em",
  "reaberto_em",
];

/** Centavos inteiros em reais com vírgula decimal (ADR 0007), sem float. */
export function formatCents(cents: number): string {
  const sign = cents < 0 ? "-" : "";
  const abs = Math.abs(cents);
  const reais = Math.floor(abs / 100);
  return `${sign}${reais},${String(abs % 100).padStart(2, "0")}`;
}

/**
 * Célula de texto: neutraliza fórmula (`=`, `+`, `-`, `@`, e tab ou CR no
 * início) com prefixo `'` e escapa aspas, separador e quebras de linha.
 */
export function csvText(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[";\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}

/** Um fechamento por linha, do mais novo para o mais antigo (como a lista). */
export function monthClosesToCsv(closes: MonthClose[]): string {
  const rows = closes.map((close) =>
    [
      csvText(close.competence),
      csvText(close.methodologyVersion),
      csvText(close.signal.state),
      csvText(close.planType),
      formatCents(close.contributionCents),
      formatCents(close.valueBeforeCents),
      ...ASSET_CLASSES.map((c) => formatCents(close.computedOrders[c])),
      ...ASSET_CLASSES.map((c) => formatCents(close.executableOrders[c])),
      csvText(close.concludedAt),
      csvText(close.reopenedAt ?? ""),
    ].join(SEPARATOR),
  );
  return BOM + [HEADERS.join(SEPARATOR), ...rows].join("\r\n") + "\r\n";
}
