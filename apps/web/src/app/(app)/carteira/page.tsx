import { ActionLink, BigNumber, Section } from "../../../components";
import {
  formatBRL,
  formatInstantDate,
  formatPercent,
} from "../../../lib/format";
import { loadSessionFinances } from "../../../server/finances/session-finances";
import { loadSessionPortfolio } from "../../../server/portfolio/session-portfolio";
import { loadSessionConnections } from "../../../server/open-finance/session-connections";
import { loadSessionInvestmentReviewSummary } from "../../../server/open-finance/session-investments";
import { readPluggyEnvironment } from "../../../server/open-finance/config";
import styles from "../screen.module.css";
import { WhyLink } from "../why-link";
import { BLOCK_ORDER, BLOCK_TEXT } from "./block-roles";
import { cashLineText } from "./cash-line";
import { ConnectInstitution } from "./connect-institution";
import { OutsideStrategyList } from "./posicoes/outside-strategy-list";
import { PortfolioBlocks, type PortfolioBlockView } from "./portfolio-blocks";
import { RiskSection } from "./risk-breakdown";

export const metadata = { title: "Carteira · Ankyra" };

/** Carteira (`/carteira`): os quatro blocos, de onde vem o risco e as posições. */
export default async function PortfolioPage() {
  const { positions, updatedAt, summary, blocks, signal, risk } =
    await loadSessionPortfolio();
  const now = new Date();
  const [connections, finances] = await Promise.all([
    loadSessionConnections(),
    loadSessionFinances(now),
  ]);
  const mappingSummary = await loadSessionInvestmentReviewSummary();
  const environment = readPluggyEnvironment();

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

      <RiskSection risk={risk} />

      <Section label="Posições">
        <p className={styles.plain}>
          {updatedAt === null
            ? "Nenhuma posição informada."
            : `Última atualização: ${formatInstantDate(updatedAt)}.`}
        </p>
        {connections.length > 0 && (
          <p className={styles.plain}>{cashLineText(finances.caixa, now)}</p>
        )}
        <div className={`${styles.footerAction} ${styles.actions}`}>
          <ActionLink href="/carteira/posicoes">
            {updatedAt === null ? "Informar posições" : "Atualizar posições"}
          </ActionLink>
          {mappingSummary.totalCount > 0 && (
            <ActionLink href="/carteira/mapeamento">
              {mappingSummary.pendingCount > 0
                ? `Revisar mapeamento (${mappingSummary.pendingCount} ${
                    mappingSummary.pendingCount === 1 ? "pendente" : "pendentes"
                  })`
                : "Revisar mapeamento"}
            </ActionLink>
          )}
          <ActionLink href="/financas">Finanças</ActionLink>
        </div>
      </Section>

      <OutsideStrategyList positions={positions} />

      <WhyLink screen="portfolio" />

      <ConnectInstitution
        initialConnections={connections}
        environment={environment}
      />
    </>
  );
}
