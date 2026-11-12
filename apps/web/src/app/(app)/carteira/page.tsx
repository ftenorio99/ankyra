import {
  BigNumber,
  ListRow,
  SecondaryButton,
  Section,
} from "../../../components";
import { EXAMPLE_BLOCKS, EXAMPLE_TOTAL_CENTS } from "../../../example-data";
import { formatBRL } from "../../../lib/format";
import { ExampleNotice } from "../example-notice";
import styles from "../screen.module.css";
import { NO_DATA } from "../no-data";
import { PortfolioBlocks } from "./portfolio-blocks";

export const metadata = { title: "Carteira · Âncora" };

/** Carteira (`/carteira`): os quatro blocos, de onde vem o risco e as posições. */
export default function PortfolioPage() {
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
        <p className={styles.plain}>Última atualização: 31 de out 2026.</p>
        <div className={styles.footerAction}>
          <SecondaryButton disabled>Atualizar posições</SecondaryButton>
        </div>
      </Section>
    </>
  );
}
