// Geometria do gráfico em base 100: funções puras, em unidades do `viewBox`.
import type { EvolutionPoint } from "../../../server/contracts/evolution";

export const VIEW_BOX = { width: 360, height: 200 };
/** Área das linhas: sobra à esquerda para o "100", à direita para os rótulos. */
export const PLOT = { left: 32, right: 296, top: 10, bottom: 176 };
export const LABEL_GAP = 14;
/** Folga para o texto do rótulo não encostar nas bordas. */
const LABEL_MARGIN = 7;
const REFERENCE = 100;

export type SeriesKey = "theoretical" | "real" | "cdi" | "lci";

const SERIES: ReadonlyArray<{ key: SeriesKey; label: string }> = [
  { key: "theoretical", label: "Teórica" },
  { key: "real", label: "Real" },
  { key: "cdi", label: "CDI" },
  { key: "lci", label: "LCI 92%" },
];

export type Vertex = { x: number; y: number };

export type ChartSeries = {
  key: SeriesKey;
  label: string;
  vertices: Vertex[];
  labelY: number;
};

export type ChartGeometry = {
  series: ChartSeries[];
  referenceY: number;
};

/**
 * Valores desenháveis de uma série, do primeiro ponto até o primeiro `null`:
 * a cota real para onde os valores param, sem zero nem repetição.
 */
function drawable(points: readonly EvolutionPoint[], key: SeriesKey) {
  const values: number[] = [];
  for (const point of points) {
    const value = point[key];
    if (value === null) break;
    values.push(value);
  }
  return values;
}

/**
 * Afasta rótulos a menos de `LABEL_GAP`: os de baixo descem e, se passarem da
 * borda inferior, sobem juntos o que for preciso. A ordem de cima para baixo é
 * a da altura de cada um.
 */
function spreadLabels(heights: readonly number[]): number[] {
  const order = heights
    .map((_, index) => index)
    .sort((a, b) => heights[a]! - heights[b]!);
  const result = [...heights];
  let previous = -Infinity;
  for (const index of order) {
    previous = Math.max(heights[index]!, previous + LABEL_GAP);
    result[index] = previous;
  }
  let limit = VIEW_BOX.height - LABEL_MARGIN;
  for (const index of order.reverse()) {
    result[index] = Math.min(result[index]!, limit);
    limit = result[index]! - LABEL_GAP;
  }
  return result;
}

/** Escalas, vértices e rótulos do gráfico; pede ao menos dois pontos. */
export function chartGeometry(
  points: readonly EvolutionPoint[],
): ChartGeometry {
  // Linha de um ponto só não existe: a série (a cota real) fica de fora.
  const drawn = SERIES.map((series) => ({
    ...series,
    values: drawable(points, series.key),
  })).filter((series) => series.values.length >= 2);

  const all = [REFERENCE, ...drawn.flatMap((series) => series.values)];
  const min = Math.min(...all);
  const max = Math.max(...all);
  const slack = min === max ? 1 : (max - min) * 0.05;
  const low = min - slack;
  const high = max + slack;

  const x = (index: number) =>
    PLOT.left + (index / (points.length - 1)) * (PLOT.right - PLOT.left);
  const y = (value: number) =>
    PLOT.bottom - ((value - low) / (high - low)) * (PLOT.bottom - PLOT.top);

  const series = drawn.map(({ key, label, values }) => ({
    key,
    label,
    vertices: values.map((value, index) => ({ x: x(index), y: y(value) })),
  }));
  const labels = spreadLabels(series.map((s) => s.vertices.at(-1)!.y));
  return {
    series: series.map((s, index) => ({ ...s, labelY: labels[index]! })),
    referenceY: y(REFERENCE),
  };
}
