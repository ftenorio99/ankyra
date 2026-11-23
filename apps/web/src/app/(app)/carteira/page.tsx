import {
  REFERENCE_RISK_V1,
  type RiskGroup,
  riskConcentration,
} from "@ankyra/core";
import { ActionLink, BigNumber, ListRow, Section } from "../../../components";
import {
  formatBRL,
  formatInstantDate,
  formatPercent,
} from "../../../lib/format";
import { loadSessionPortfolio } from "../../../server/portfolio/session-portfolio";
import styles from "../screen.module.css";
import { BLOCK_ORDER, BLOCK_TEXT } from "./block-roles";
import { OutsideStrategyList } from "./posicoes/outside-strategy-list";
import { PortfolioBlocks, type PortfolioBlockView } from "./portfolio-blocks";

export const metadata = { title: "Carteira · Ankyra" };

const RISK_ROWS: readonly { group: RiskGroup; label: string }[] = [
  { group: "anchorInflation", label: "Âncora e Inflação" },
  { group: "brazil", label: "Brasil" },
  { group: "world", label: "Mundo" },
];

/** Carteira (`/carteira`): os quatro blocos, de onde vem o risco e as posições. */
export default async function PortfolioPage() {
  const { positions, updatedAt, summary, blocks, signal } =
    await loadSessionPortfolio();

  const blockViews: PortfolioBlockView[] = BLOCK_ORDER.map((id) => {
    const deviation = summary.deviations?.blocks[id] ?? null;
    const classes = blocks[id];
    const assets = positions.flatMap((position, index) => {
      if (
        position.assetClass === null ||
        !classes.includes(position.assetClass)
      )
        return [];
      const weight = summary.positionWeights[index];
      return [
        {
          key: position.id,
          label: position.description
            ? `${position.code} · ${position.description}`
            : position.code,
          value:
            weight === null || weight === undefined
              ? formatBRL(position.valueCents)
              : `${formatBRL(position.valueCents)} · ${formatPercent(weight * 100)}`,
        },
      ];
    });
    return {
      id,
      name: BLOCK_TEXT[id].name,
      role: BLOCK_TEXT[id].role,
      valueCents: summary.blockValues[id],
      measure:
        deviation === null
          ? null
          : {
              currentPercent: deviation.currentWeight * 100,
              targetPercent: deviation.targetWeight * 100,
              deviationPp: deviation.deviationPp,
              onTarget: deviation.onTarget,
            },
      outsideByRule: id === "brazil" && signal === "outside",
      assets,
    };
  });

  const concentrated = riskConcentration(REFERENCE_RISK_V1.shares);
  const empty = summary.totalCents === 0;

  return (
    <>
      <section className={styles.opening}>
        <h1 className={styles.label}>Carteira</h1>
        <BigNumber
          value={formatBRL(summary.totalCents)}
          caption={
            empty ? undefined : "4 blocos. Toque em um para ver os ativos."
          }
        />
        {empty && (
          <ActionLink href="/carteira/posicoes">
            Informe suas posições para começar →
          </ActionLink>
        )}
      </section>

      <Section label="Blocos">
        {signal === "unavailable" && (
          <p className={styles.plain}>
            Sinal dos juros indisponível. Os alvos mostrados são os da
            metodologia, sem a regra dos juros.
          </p>
        )}
        <PortfolioBlocks blocks={blockViews} />
      </Section>

      <Section label="De onde vem o risco">
        <p className={styles.plain}>
          Com os pesos-alvo, de onde vem a oscilação da carteira.
        </p>
        {RISK_ROWS.map(({ group, label }) => {
          const share = REFERENCE_RISK_V1.shares[group] * 100;
          return (
            <div key={group}>
              <ListRow label={label} value={formatPercent(share)} />
              <div
                className={styles.riskBar}
                role="img"
                aria-label={`${label}: ${formatPercent(share)} do risco`}
              >
                <div style={{ width: `${share}%` }} />
              </div>
            </div>
          );
        })}
        <ListRow
          label="Volatilidade estimada"
          value={`${formatPercent(REFERENCE_RISK_V1.volatility * 100)} a.a.`}
        />
        <p className={styles.note}>
          Valores de referência da v1, com os pesos-alvo.
        </p>
        {concentrated.length > 0 && (
          <p className={styles.statement}>
            Brasil ou Mundo responde por mais de 70% do risco. É sinal de
            revisão.
          </p>
        )}
      </Section>

      <Section label="Posições">
        <p className={styles.plain}>
          {updatedAt === null
            ? "Nenhuma posição informada."
            : `Última atualização: ${formatInstantDate(updatedAt)}.`}
        </p>
        <div className={styles.footerAction}>
          <ActionLink href="/carteira/posicoes">
            {updatedAt === null ? "Informar posições" : "Atualizar posições"}
          </ActionLink>
        </div>
      </Section>

      <OutsideStrategyList positions={positions} />
    </>
  );
}
