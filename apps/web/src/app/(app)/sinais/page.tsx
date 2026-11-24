import { ListRow, Section } from "../../../components";
import { loadSessionSignal } from "../../../server/signal/session-signal";
import { copomText } from "../today-text";
import { NO_DATA } from "../no-data";
import styles from "../screen.module.css";
import { SignalOpening } from "./signal-opening";
import { decisionText } from "./signal-text";

export const metadata = { title: "Sinais · Ankyra" };

/** Sinais (`/sinais`): o sinal dos juros, a regra, a Selic recente e o que vem pela frente. */
export default async function SignalsPage() {
  const view = await loadSessionSignal();
  return (
    <>
      <SignalOpening view={view} />

      <Section label="A regra">
        <ol className={styles.numbered}>
          <li>
            Se o Copom sobe a Selic, o bloco Brasil sai da carteira e o valor
            vai para a Âncora.
          </li>
          <li>O bloco fica fora no mês da alta e nos dois meses seguintes.</li>
          <li>Sem nova alta nesse prazo, ou com um corte, o bloco volta.</li>
        </ol>
      </Section>

      <Section label="Selic recente">
        {view.recent.length === 0 ? (
          <p className={styles.support}>
            Nenhuma reunião anterior no calendário.
          </p>
        ) : (
          view.recent.map(({ meeting, decision }) => (
            <ListRow
              key={meeting.end}
              label={`Reunião de ${copomText({ ...meeting, inProgress: false })}`}
              value={decisionText(decision)}
            />
          ))
        )}
        <ListRow
          label="Próxima reunião"
          value={
            view.next === null
              ? "sem data cadastrada"
              : copomText({ ...view.next, inProgress: view.nextInProgress })
          }
        />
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
