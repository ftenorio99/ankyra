import {
  SgsError,
  fetchSgsSeries,
  splitWindows,
  type SgsFetchOptions,
  type SgsPoint,
  type SgsWindow,
} from "./sgs";

/** Série 432 do SGS: meta Selic definida pelo Copom, em % ao ano. */
export const SELIC_TARGET_SERIES = 432;

/** Primeiro dia da história carregada: o título da issue e o piso da série. */
export const SELIC_HISTORY_START = "2010-01-01";

export type SelicTargetPoint = SgsPoint;

/** `numeric(6,2)`: de 0 a 9999,99, com no máximo duas casas decimais. */
const SELIC_TARGET_VALUE = /^\d{1,4}(\.\d{1,2})?$/;

function windowOf(date: string, windows: readonly SgsWindow[]): SgsWindow {
  const found = windows.find(
    (window) => date >= window.start && date <= window.end,
  );
  return found ?? windows[windows.length - 1] ?? { start: date, end: date };
}

/**
 * Busca a meta Selic (série 432) do início informado (padrão `2010-01-01`) até
 * `end` e confere que cada valor cabe em `numeric(6,2)`. Valor fora da faixa é
 * recusado como falha de esquema, com o mesmo registro do cliente SGS.
 */
export async function fetchSelicTarget(
  input: { end: string; start?: string },
  options: SgsFetchOptions = {},
): Promise<SelicTargetPoint[]> {
  const start = input.start ?? SELIC_HISTORY_START;
  const points = await fetchSgsSeries(
    SELIC_TARGET_SERIES,
    start,
    input.end,
    options,
  );
  const log = options.log ?? ((line: string) => console.warn(line));
  const bad = points.find((point) => !SELIC_TARGET_VALUE.test(point.value));
  if (bad) {
    const window = windowOf(bad.date, splitWindows(start, input.end));
    const detail = "valor: invalid_format";
    log(
      `sgs serie=${SELIC_TARGET_SERIES} janela=${window.start}..${window.end} ` +
        `tentativa=1 tipo=schema detalhe=${detail}`,
    );
    throw new SgsError({
      kind: "schema",
      series: SELIC_TARGET_SERIES,
      window,
      detail,
    });
  }
  return points;
}
