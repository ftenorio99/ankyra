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

const TWO_DECIMALS = new Intl.NumberFormat("pt-BR", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
const WHOLE = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0 });

/**
 * Partes com os pesos atuais: duas casas decimais (42,46%), sem casas quando
 * o valor é inteiro (102%). O cálculo segue com precisão total; só a tela
 * arredonda. O que arredonda para zero não leva sinal.
 */
function riskPercent(fraction: number): string {
  const percent = Math.round(fraction * 10000) / 100;
  if (percent === 0) return "0%";
  const body = Number.isInteger(percent)
    ? WHOLE.format(Math.abs(percent))
    : TWO_DECIMALS.format(Math.abs(percent));
  return `${percent < 0 ? "−" : ""}${body}%`;
}

/** Referência da v1: o formato de sempre, com uma casa (6%, 3,7% a.a.). */
function referencePercent(fraction: number): string {
  const text = formatPercent(fraction * 100);
  return text === formatPercent(-0) ? formatPercent(0) : text;
}

/** RN-19: de onde vem a oscilação, com os pesos atuais ou os de referência. */
export function RiskSection({ risk }: { risk: PortfolioRisk }) {
  const current = risk.kind === "current";
  const { shares, volatility } = current ? risk.breakdown : REFERENCE_RISK_V1;
  const concentrated = riskConcentration(shares);
  const percent = current ? riskPercent : referencePercent;

  return (
    <Section label="De onde vem o risco">
      <p className={styles.plain}>
        {current
          ? "Com os pesos atuais da sua carteira, de onde vem a oscilação."
          : "Com os pesos-alvo, de onde vem a oscilação da carteira."}
      </p>
      {RISK_ROWS.map(({ group, label }) => {
        const text = percent(shares[group]);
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
        value={`${percent(volatility)} a.a.`}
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
