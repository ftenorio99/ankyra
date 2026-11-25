import {
  REFERENCE_RISK_V1,
  type RiskGroup,
  riskConcentration,
} from "@ankyra/core";
import { ListRow, Section } from "../../../components";
import { formatCompetence, formatPercent } from "../../../lib/format";
import type { PortfolioRisk } from "../../../server/portfolio/session-portfolio";
import styles from "../screen.module.css";

const RISK_ROWS: readonly { group: RiskGroup; label: string }[] = [
  { group: "anchorInflation", label: "Âncora e Inflação" },
  { group: "brazil", label: "Brasil" },
  { group: "world", label: "Mundo" },
];

const MISSING_TEXT = {
  "no-positions":
    "Informe suas posições para ver a divisão com os pesos da sua carteira.",
  "no-returns":
    "Faltam retornos mensais desde jan 2012 para calcular com os pesos da sua carteira.",
} as const;

/** Fração em percentual; o que arredonda para zero não leva sinal. */
function riskPercent(fraction: number): string {
  const text = formatPercent(fraction * 100);
  return text === formatPercent(-0) ? formatPercent(0) : text;
}

/** RN-19: de onde vem a oscilação, com os pesos atuais ou os de referência. */
export function RiskSection({ risk }: { risk: PortfolioRisk }) {
  const current = risk.kind === "current";
  const { shares, volatility } = current ? risk.breakdown : REFERENCE_RISK_V1;
  const concentrated = riskConcentration(shares);

  return (
    <Section label="De onde vem o risco">
      <p className={styles.plain}>
        {current
          ? "Com os pesos atuais da sua carteira, de onde vem a oscilação."
          : "Com os pesos-alvo, de onde vem a oscilação da carteira."}
      </p>
      {RISK_ROWS.map(({ group, label }) => {
        const text = riskPercent(shares[group]);
        // A parte pode ser negativa ou passar de 100%; a barra, não.
        const width = Math.min(Math.max(shares[group] * 100, 0), 100);
        return (
          <div key={group}>
            <ListRow label={label} value={text} />
            <div
              className={styles.riskBar}
              role="img"
              aria-label={`${label}: ${text} do risco`}
            >
              <div style={{ width: `${width}%` }} />
            </div>
          </div>
        );
      })}
      <ListRow
        label="Volatilidade estimada"
        value={`${riskPercent(volatility)} a.a.`}
      />
      {risk.kind === "current" ? (
        <p className={styles.note}>
          Calculado com os pesos atuais e os retornos mensais de{" "}
          {formatCompetence(risk.from)} a {formatCompetence(risk.to)}.
        </p>
      ) : (
        <>
          <p className={styles.note}>
            Valores de referência da v1, com os pesos-alvo.
          </p>
          <p className={styles.note}>{MISSING_TEXT[risk.reason]}</p>
        </>
      )}
      {concentrated.length > 0 && (
        <p className={styles.statement}>
          Brasil ou Mundo responde por mais de 70% do risco. É sinal de revisão.
        </p>
      )}
    </Section>
  );
}
