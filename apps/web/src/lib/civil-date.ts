const SAO_PAULO_DATE = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Sao_Paulo",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** Data civil (`AAAA-MM-DD`) do instante no fuso `America/Sao_Paulo`. */
export function civilDateInSaoPaulo(instant: Date): string {
  return SAO_PAULO_DATE.format(instant);
}
