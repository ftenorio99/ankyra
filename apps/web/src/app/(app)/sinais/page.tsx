import { ListRow, Section } from "../../../components";
import { loadSessionSignal } from "../../../server/signal/session-signal";
import { copomText } from "../today-text";
import styles from "../screen.module.css";
import { WhyLink } from "../why-link";
import { SignalOpening } from "./signal-opening";
import {
  decisionText,
  focusNoteText,
  focusRateText,
  indicatorMonthText,
  ipcaText,
  usdBrlText,
} from "./signal-text";

export const metadata = { title: "Sinais · Ankyra" };

/** Linha do termômetro sem dado gravado. */
const NO_INDICATOR = "sem dado gravado";

/** Sinais (`/sinais`): o sinal dos juros, a regra, a Selic recente e o que vem pela frente. */
export default async function SignalsPage() {
  const view = await loadSessionSignal();
  const { usdBrl, ipca12m } = view.thermometer;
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
        {view.focus !== null && (
          <>
            <ListRow
              label="Selic na próxima reunião"
              value={focusRateText(view.focus.next.median)}
            />
            <ListRow
              label="Selic em cerca de 12 meses"
              value={
                view.focus.eighthAhead === null
                  ? "sem expectativa do Focus"
                  : focusRateText(view.focus.eighthAhead.median)
              }
            />
          </>
        )}
        <p className={styles.note}>
          {focusNoteText(view.focus?.surveyDate ?? null)}
        </p>
      </Section>

      <Section label="Câmbio e inflação">
        <ListRow
          label="Dólar, PTAX de fim de mês"
          value={usdBrl === null ? NO_INDICATOR : usdBrlText(usdBrl.value)}
          footnote={
            usdBrl === null ? undefined : indicatorMonthText(usdBrl.competence)
          }
        />
        <ListRow
          label="IPCA em 12 meses"
          value={ipca12m === null ? NO_INDICATOR : ipcaText(ipca12m.value)}
          footnote={
            ipca12m === null
              ? undefined
              : indicatorMonthText(ipca12m.competence)
          }
        />
        <p className={styles.note}>
          Câmbio e inflação são só contexto. Não mudam a carteira.
        </p>
      </Section>

      <WhyLink screen="signals" />
    </>
  );
}
