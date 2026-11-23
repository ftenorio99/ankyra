import { ActionLink, BigNumber, ListRow, Section } from "../../../components";
import { EXAMPLE_BLOCKS, EXAMPLE_TOTAL_CENTS } from "../../../example-data";
import { formatBRL, formatInstantDate } from "../../../lib/format";
import { loadSessionPositions } from "../../../server/positions/session-positions";
import { ExampleNotice } from "../example-notice";
import styles from "../screen.module.css";
import { NO_DATA } from "../no-data";
import { PortfolioBlocks } from "./portfolio-blocks";

export const metadata = { title: "Carteira · Ankyra" };

/** Carteira (`/carteira`): os quatro blocos, de onde vem o risco e as posições. */
export default async function PortfolioPage() {
  const { updatedAt } = await loadSessionPositions();
  return (
    <>
      <ExampleNotice />
      <section className={styles.opening}>
        <h1 className={styles.label}>Carteira</h1>
        <BigNumber
          value={formatBRL(EXAMPLE_TOTAL_CENTS)}
          caption="4 blocos. Toque em um para ver os ativos."
        />
      </section>

      <Section label="Blocos">
        <PortfolioBlocks blocks={EXAMPLE_BLOCKS} />
      </Section>

      <Section label="De onde vem o risco">
        <p className={styles.plain}>
          A divisão do risco entre os blocos aparece quando houver dados de
          mercado.
        </p>
        <ListRow label="Âncora e Inflação" value={NO_DATA} />
        <ListRow label="Brasil" value={NO_DATA} />
        <ListRow label="Mundo" value={NO_DATA} />
        <ListRow label="Volatilidade estimada" value={NO_DATA} />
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
    </>
  );
}
