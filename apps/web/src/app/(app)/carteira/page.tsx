import {
  AllocationBar,
  BigNumber,
  ExpandableBlock,
  ListRow,
  SecondaryButton,
  Section,
} from "../../../components";
import { EXAMPLE_BLOCKS, EXAMPLE_TOTAL_CENTS } from "../../../example-data";
import { formatBRL, formatPercent } from "../../../lib/format";
import { ExampleNotice } from "../example-notice";
import styles from "../screen.module.css";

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
        <ul className={styles.list}>
          {EXAMPLE_BLOCKS.map((block) => (
            <li key={block.id} className={styles.block}>
              <ExpandableBlock
                title={block.name}
                summary={formatBRL(block.valueCents)}
              >
                <p className={styles.support}>{block.role}</p>
                {block.assets.map((asset) => (
                  <ListRow
                    key={asset.code}
                    label={`${asset.code} · ${asset.description}`}
                    value={`${formatBRL(asset.valueCents)} · ${formatPercent(asset.weightPercent)}`}
                  />
                ))}
              </ExpandableBlock>
              <AllocationBar
                label={block.name}
                current={block.currentPercent}
                target={block.targetPercent}
              />
              <p className={styles.note}>
                {formatPercent(block.currentPercent)} · alvo{" "}
                {formatPercent(block.targetPercent)} · {block.deviation}
              </p>
            </li>
          ))}
        </ul>
      </Section>

      <Section label="De onde vem o risco">
        <p className={styles.plain}>
          A divisão do risco entre os blocos aparece quando houver dados de
          mercado.
        </p>
        <ListRow label="Âncora e Inflação" value="—" />
        <ListRow label="Brasil" value="—" />
        <ListRow label="Mundo" value="—" />
        <ListRow label="Volatilidade estimada" value="—" />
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
