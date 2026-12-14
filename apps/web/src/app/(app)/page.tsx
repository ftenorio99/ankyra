import {
  ActionLink,
  AllocationBar,
  BigNumber,
  Conclusion,
  ListRow,
  Section,
} from "../../components";
import { formatBRL, formatPercent } from "../../lib/format";
import { loadSessionToday } from "../../server/today/session-today";
import { BLOCK_TEXT } from "./carteira/block-roles";
import { SignOutButton } from "./sign-out-button";
import {
  blocksEmptyText,
  completionText,
  copomText,
  rebalancingText,
  signalText,
  warningLines,
} from "./today-text";
import styles from "./screen.module.css";
import { WhyLink } from "./why-link";

export const metadata = { title: "Hoje · Ankyra" };

/** Hoje (`/`): a frase do mês, o patrimônio, os blocos, o sinal e as datas. */
export default async function TodayPage() {
  const view = await loadSessionToday();
  const completion = completionText(view);
  const warnings = warningLines(view);
  const signal = signalText(view.signal, view.end);

  return (
    <>
      <section className={styles.opening}>
        <p className={styles.label}>Este mês</p>
        <Conclusion lead={completion.headline} />
        <p className={styles.support}>{completion.support}</p>
        {warnings.map((warning) => (
          <div key={warning.text} className={styles.support}>
            <p>{warning.text}</p>
            {warning.link ? (
              <ActionLink href={warning.link.href}>
                {warning.link.label}
              </ActionLink>
            ) : null}
          </div>
        ))}
        {completion.action ? (
          <ActionLink href={completion.action.href}>
            {completion.action.label}
          </ActionLink>
        ) : null}
      </section>

      <Section label="Patrimônio na estratégia">
        <BigNumber
          value={formatBRL(view.totalCents)}
          caption={
            view.window
              ? `Mês ${view.window.month} de ${view.window.of}`
              : undefined
          }
        />
        <div className={styles.actions}>
          <ActionLink href="/evolucao">Evolução</ActionLink>
          <ActionLink href="/financas">Finanças</ActionLink>
        </div>
      </Section>

      <Section label="Blocos">
        {view.blocks === null ? (
          <p className={styles.support}>{blocksEmptyText(view)}</p>
        ) : (
          <>
            {view.signal.state === "unavailable" ? (
              <p className={styles.support}>
                Sinal dos juros indisponível. Os alvos mostrados são os da
                metodologia, sem a regra dos juros.
              </p>
            ) : null}
            <ul className={styles.blocks}>
              {view.blocks.map((block) => {
                const name = BLOCK_TEXT[block.id].name;
                const current = block.currentWeight * 100;
                const target = block.targetWeight * 100;
                return (
                  <li key={block.id} className={styles.block}>
                    <ListRow
                      label={name}
                      value={`${formatPercent(current)} / ${formatPercent(target)}`}
                    />
                    <AllocationBar
                      label={name}
                      current={current}
                      target={target}
                    />
                  </li>
                );
              })}
            </ul>
          </>
        )}
        <ActionLink href="/carteira">Abrir carteira</ActionLink>
      </Section>

      <Section label="Sinal dos juros">
        <p className={styles.statement}>{signal.headline}</p>
        <p className={styles.support}>{signal.reason}</p>
        <ActionLink href="/sinais">Entender o sinal</ActionLink>
      </Section>

      <Section label="Datas">
        <ListRow
          label="Próximo Copom"
          value={
            view.nextCopom === null
              ? "sem data cadastrada"
              : copomText(view.nextCopom)
          }
        />
        <ListRow
          label="Próximo rebalanceamento"
          value={rebalancingText(view.nextRebalancing)}
        />
      </Section>

      <WhyLink screen="today" />

      <div className={styles.footer}>
        <SignOutButton />
      </div>
    </>
  );
}
