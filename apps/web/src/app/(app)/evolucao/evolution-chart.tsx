import { formatCompetence } from "../../../lib/format";
import type { EvolutionPoint } from "../../../server/contracts/evolution";
import screen from "../screen.module.css";
import {
  PLOT,
  VIEW_BOX,
  type SeriesKey,
  chartGeometry,
} from "./evolution-chart-geometry";
import styles from "./evolution-chart.module.css";

// Cor e traço diferenciam as linhas; o rótulo no fim de cada uma nomeia.
const LINES: Record<
  SeriesKey,
  { stroke: string; width: number; dash?: string }
> = {
  theoretical: { stroke: "var(--foreground)", width: 2 },
  real: { stroke: "var(--foreground)", width: 1.5, dash: "4 3" },
  cdi: { stroke: "var(--muted-foreground)", width: 1.5 },
  lci: { stroke: "var(--muted-foreground)", width: 1.5, dash: "4 3" },
};

/** Distância entre o fim das linhas e o texto do rótulo. */
const LABEL_OFFSET = 6;
const AXIS_Y = 194;

const oneDecimal = new Intl.NumberFormat("pt-BR", {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});

const cell = (value: number | null) =>
  value === null ? "—" : oneDecimal.format(value);

/**
 * RN-16 e RN-17: séries em base 100 em SVG, com a tabela dos mesmos números
 * para leitores de tela. Só é desenhado com dois pontos ou mais.
 */
export function EvolutionChart({ points }: { points: EvolutionPoint[] }) {
  const { series, referenceY } = chartGeometry(points);
  const hasReal = series.some((line) => line.key === "real");
  return (
    <>
      <svg
        className={styles.chart}
        viewBox={`0 0 ${VIEW_BOX.width} ${VIEW_BOX.height}`}
        aria-hidden="true"
        focusable="false"
      >
        <line
          className={styles.reference}
          x1={PLOT.left}
          x2={PLOT.right}
          y1={referenceY}
          y2={referenceY}
        />
        <text
          className={styles.text}
          x={PLOT.left - LABEL_OFFSET}
          y={referenceY}
          textAnchor="end"
          dominantBaseline="middle"
        >
          100
        </text>
        {series.map((line) => (
          <polyline
            key={line.key}
            className={styles.series}
            data-series={line.key}
            points={line.vertices.map(({ x, y }) => `${x},${y}`).join(" ")}
            stroke={LINES[line.key].stroke}
            strokeWidth={LINES[line.key].width}
            strokeDasharray={LINES[line.key].dash}
          />
        ))}
        {series.map((line) => (
          <text
            key={line.key}
            className={styles.text}
            data-label={line.key}
            x={line.vertices.at(-1)!.x + LABEL_OFFSET}
            y={line.labelY}
            dominantBaseline="middle"
          >
            {line.label}
          </text>
        ))}
        <text className={styles.text} x={PLOT.left} y={AXIS_Y}>
          {formatCompetence(points[0]!.month)}
        </text>
        <text
          className={styles.text}
          x={PLOT.right}
          y={AXIS_Y}
          textAnchor="end"
        >
          {formatCompetence(points.at(-1)!.month)}
        </text>
      </svg>
      <div className={screen.visuallyHidden}>
        <table>
          <caption>Séries em base 100, por mês</caption>
          <thead>
            <tr>
              <th scope="col">Mês</th>
              <th scope="col">Cota teórica</th>
              <th scope="col">Cota real</th>
              <th scope="col">CDI</th>
              <th scope="col">LCI 92%</th>
            </tr>
          </thead>
          <tbody>
            {points.map((point) => (
              <tr key={point.month}>
                <th scope="row">{formatCompetence(point.month)}</th>
                <td>{cell(point.theoretical)}</td>
                <td>{cell(point.real)}</td>
                <td>{cell(point.cdi)}</td>
                <td>{cell(point.lci)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {hasReal ? (
        <p className={styles.warning}>
          A cota real parte dos fechamentos: resgate ou aporte diferente do
          plano aparece como retorno.
        </p>
      ) : null}
    </>
  );
}
