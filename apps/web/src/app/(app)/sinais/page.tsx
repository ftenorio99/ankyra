import { Conclusion, ListRow, Section } from "../../../components";
import { EXAMPLE_SIGNAL } from "../../../example-data";
import { ExampleNotice } from "../example-notice";
import styles from "../screen.module.css";
import { NO_DATA } from "../no-data";

export const metadata = { title: "Sinais · Âncora" };

/** Sinais (`/sinais`): o sinal dos juros, a regra e o que vem pela frente. */
export default function SignalsPage() {
  return (
    <>
      <ExampleNotice />
      <section className={styles.opening}>
        <p className={styles.label}>Sinal dos juros</p>
        <Conclusion
          lead={EXAMPLE_SIGNAL.conclusion}
          rest={EXAMPLE_SIGNAL.conclusionRest}
        />
        <p className={styles.support}>{EXAMPLE_SIGNAL.reason}</p>
        <p className={styles.plain}>{EXAMPLE_SIGNAL.simulationLink}</p>
      </section>

      <Section label="A regra">
        <ol className={styles.numbered}>
          {EXAMPLE_SIGNAL.rule.map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ol>
      </Section>

      <Section label="Selic recente">
        {EXAMPLE_SIGNAL.recent.map((meeting) => (
          <ListRow
            key={meeting.label}
            label={meeting.label}
            value={meeting.value}
          />
        ))}
        <ListRow label="Próxima reunião" value={EXAMPLE_SIGNAL.nextMeeting} />
      </Section>

      <Section label="O que o mercado espera">
        <ListRow label="Selic no fim do ano" value={NO_DATA} />
        <ListRow label="Inflação em 12 meses" value={NO_DATA} />
        <p className={styles.note}>
          É só um termômetro. Os números chegam com os dados do Focus.
        </p>
      </Section>
    </>
  );
}
