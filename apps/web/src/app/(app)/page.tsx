import {
  ActionLink,
  AllocationBar,
  BigNumber,
  Conclusion,
  ListRow,
  Section,
} from "../../components";
import {
  EXAMPLE_BLOCKS,
  EXAMPLE_PLAN,
  EXAMPLE_SIGNAL,
  EXAMPLE_TOTAL_CENTS,
  EXAMPLE_WINDOW,
} from "../../example-data";
import { formatBRL, formatPercent } from "../../lib/format";
import { ExampleNotice } from "./example-notice";
import { SignOutButton } from "./sign-out-button";
import styles from "./screen.module.css";

export const metadata = { title: "Hoje · Âncora" };

/** Hoje (`/`): a frase do mês, o patrimônio, os blocos, o sinal e as datas. */
export default function TodayPage() {
  return (
    <>
      <ExampleNotice />
      <section className={styles.opening}>
        <h2 className={styles.label}>Este mês</h2>
        <Conclusion lead={EXAMPLE_PLAN.conclusion} />
        <p className={styles.support}>{EXAMPLE_PLAN.support}</p>
        <ActionLink href="/plano">Ver o plano do mês</ActionLink>
      </section>

      <Section label="Patrimônio na estratégia">
        <BigNumber
          value={formatBRL(EXAMPLE_TOTAL_CENTS)}
          caption={`Mês ${EXAMPLE_WINDOW.month} de ${EXAMPLE_WINDOW.of}`}
        />
        <ActionLink href="/evolucao">Evolução</ActionLink>
      </Section>

      <Section label="Blocos">
        <ul className={styles.blocks}>
          {EXAMPLE_BLOCKS.map((block) => (
            <li key={block.id} className={styles.block}>
              <ListRow
                label={block.name}
                value={`${formatPercent(block.currentPercent)} / ${formatPercent(block.targetPercent)}`}
              />
              <AllocationBar
                label={block.name}
                current={block.currentPercent}
                target={block.targetPercent}
              />
            </li>
          ))}
        </ul>
        <ActionLink href="/carteira">Abrir carteira</ActionLink>
      </Section>

      <Section label="Sinal dos juros">
        <p className={styles.statement}>{EXAMPLE_SIGNAL.headline}</p>
        <p className={styles.support}>{EXAMPLE_SIGNAL.reason}</p>
        <ActionLink href="/sinais">Entender o sinal</ActionLink>
      </Section>

      <Section label="Datas">
        <ListRow label="Próximo Copom" value={EXAMPLE_SIGNAL.nextMeeting} />
        <ListRow
          label="Próximo rebalanceamento"
          value={EXAMPLE_PLAN.nextRebalance}
        />
      </Section>

      <div className={styles.footer}>
        <SignOutButton />
      </div>
    </>
  );
}
