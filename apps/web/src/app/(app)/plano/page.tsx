import { ListRow, PrimaryButton, Section } from "../../../components";
import {
  EXAMPLE_CONTRIBUTION_CENTS,
  EXAMPLE_ORDERS,
  EXAMPLE_PLAN,
} from "../../../example-data";
import { formatBRL } from "../../../lib/format";
import { ExampleNotice } from "../example-notice";
import styles from "../screen.module.css";
import { PlanInputs } from "./plan-inputs";

const CHECKS = [
  "Conferi as posições.",
  "Enviei as ordens.",
  "As ordens foram executadas.",
];

export const metadata = { title: "Plano · Ankyra" };

/** Plano (`/plano`): aporte, ordens e conferência. Somente leitura nesta etapa. */
export default function PlanPage() {
  return (
    <>
      <ExampleNotice />
      <section className={styles.opening}>
        <h1 className={styles.label}>Plano do mês</h1>
        <PlanInputs
          contribution={formatBRL(EXAMPLE_CONTRIBUTION_CENTS).replace(
            /^R\$ /,
            "",
          )}
          mode={EXAMPLE_PLAN.mode}
        />
        <p className={styles.support}>{EXAMPLE_PLAN.modeSentence}</p>
      </section>

      <Section label="Ordens">
        {EXAMPLE_ORDERS.map((order) => (
          <ListRow
            key={order.vehicle}
            label={
              <>
                {order.vehicle}
                <span className={styles.detail}>
                  {order.side} · {order.block}
                </span>
              </>
            }
            value={formatBRL(order.valueCents)}
          />
        ))}
        <p className={styles.note}>{EXAMPLE_PLAN.ordersNote}</p>
      </Section>

      <Section label="Antes de concluir">
        <ul className={styles.list}>
          {CHECKS.map((check) => (
            <li key={check}>
              <label className={styles.check}>
                <input type="checkbox" disabled />
                {check}
              </label>
            </li>
          ))}
        </ul>
        <PrimaryButton disabled>Concluir o mês</PrimaryButton>
        <p className={styles.note}>
          O app não envia ordens. Execute na sua corretora e marque como
          concluído.
        </p>
      </Section>
    </>
  );
}
