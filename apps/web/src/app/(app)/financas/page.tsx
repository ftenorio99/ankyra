import {
  ActionLink,
  BigNumber,
  Conclusion,
  ListRow,
  Section,
} from "../../../components";
import { civilDateInSaoPaulo } from "../../../lib/civil-date";
import { formatBRL, formatCompetence } from "../../../lib/format";
import { isSyncStale } from "../../../lib/freshness";
import type {
  MonthCashFlowDto,
  ResourceState,
} from "../../../server/contracts/finances";
import { loadSessionFinances } from "../../../server/finances/session-finances";
import styles from "../screen.module.css";
import {
  HEALTH_STATE_TEXT,
  NO_ALERT_TEXT,
  NO_DEPOSIT_TEXT,
  type ResourceKey,
  STALE_CASH_TEXT,
  STALE_TEXT,
  UNCATEGORIZED_MONTH_TEXT,
  cardFootnote,
  cardValue,
  cardsEmptyText,
  incompleteOpening,
  loanFootnote,
  loanValue,
  monthEmptyText,
  obligationFootnote,
  obligationLabel,
  obligationNotes,
  obligationValue,
  obligationsEmptyText,
  oldestObservedAt,
  resourceLine,
  signedBRL,
  syncedText,
} from "./finances-text";

export const metadata = { title: "Finanças · Ankyra" };

/** Linha do recurso abaixo da seção, quando ele não está `ok` (SPEC-118). */
function ResourceNote({
  resource,
  state,
}: {
  resource: ResourceKey;
  state: ResourceState;
}) {
  const line = resourceLine(resource, state);
  if (line === null) return null;
  return (
    <div className={styles.footerAction}>
      <p className={styles.plain}>{line.text}</p>
      {line.link ? (
        <ActionLink href={line.link.href}>{line.link.label}</ActionLink>
      ) : null}
    </div>
  );
}

/** Data da origem de uma seção e o aviso de dado antigo. */
function SyncedNote({ iso, now }: { iso: string | null; now: Date }) {
  if (iso === null) return null;
  const stale = isSyncStale(iso, now);
  return (
    <p className={styles.note}>
      {syncedText(iso, now)}.{stale ? ` ${STALE_TEXT}` : null}
    </p>
  );
}

/** Entradas, saídas e resultado de uma competência (RN-29). */
function MonthRows({ month, now }: { month: MonthCashFlowDto; now: Date }) {
  return (
    <>
      <h3 className={styles.label}>{formatCompetence(month.competence)}</h3>
      <ListRow label="Entradas" value={formatBRL(month.inflowCents)} />
      <ListRow label="Saídas" value={formatBRL(month.outflowCents)} />
      <ListRow label="Resultado" value={signedBRL(month.resultCents)} />
      {month.categoriesUnavailable ? (
        <p className={styles.plain}>{UNCATEGORIZED_MONTH_TEXT}</p>
      ) : null}
      <SyncedNote iso={month.syncedAt} now={now} />
    </>
  );
}

/**
 * Finanças (`/financas`): o estado da saúde financeira (RN-30), o caixa, as
 * obrigações, os cartões, os empréstimos e o mês. Só lê; as ações ficam na
 * Carteira.
 */
export default async function FinancesPage() {
  const now = new Date();
  const finances = await loadSessionFinances(now);
  const today = civilDateInSaoPaulo(now);
  const { caixa, cartoes, emprestimos, mes, obrigacoes, estado } = finances;
  const { resources } = estado;

  const incomplete = estado.state === "incomplete";
  const opening = incomplete ? incompleteOpening(resources.accounts) : null;
  // No Incompleto a frase da abertura já diz que falta a conta de depósito.
  const listed = incomplete
    ? estado.alerts.filter((alert) => alert.code !== "liquidity_unknown")
    : estado.alerts.slice(1);
  const first = estado.alerts[0];

  const dueEmpty = obligationsEmptyText(obrigacoes);
  const due =
    dueEmpty === null
      ? obrigacoes.items.filter(
          (item) => item.state === "overdue" || item.state === "upcoming",
        )
      : [];
  const notes = obligationNotes(obrigacoes);
  const currentCompetence = mes.current?.competence ?? today.slice(0, 7);

  return (
    <>
      <section className={styles.opening}>
        <p className={styles.label}>Finanças</p>
        <Conclusion lead={HEALTH_STATE_TEXT[estado.state]} />
        {opening ? (
          <>
            <p className={styles.support}>{opening.text}</p>
            <ActionLink href={opening.link.href}>
              {opening.link.label}
            </ActionLink>
          </>
        ) : (
          <p className={styles.support}>{first?.message ?? NO_ALERT_TEXT}</p>
        )}
        {listed.length > 0 ? (
          <ul className={`${styles.list} ${styles.spaced} ${styles.plain}`}>
            {listed.map((alert) => (
              <li key={alert.code}>{alert.message}</li>
            ))}
          </ul>
        ) : null}
      </section>

      <Section label="Caixa">
        {caixa.accounts > 0 && caixa.syncedAt !== null ? (
          <>
            <BigNumber
              value={formatBRL(caixa.totalCents)}
              caption={syncedText(caixa.syncedAt, now)}
            />
            {caixa.stale ? (
              <p className={styles.plain}>{STALE_CASH_TEXT}</p>
            ) : null}
          </>
        ) : (
          <p className={styles.plain}>{NO_DEPOSIT_TEXT}</p>
        )}
        <ResourceNote resource="accounts" state={resources.accounts} />
      </Section>

      <Section label="A vencer">
        {dueEmpty !== null ? <p className={styles.plain}>{dueEmpty}</p> : null}
        {due.map((item, index) => {
          const footnote = obligationFootnote(item, now);
          return (
            <ListRow
              key={`${item.source}-${index}`}
              label={obligationLabel(item, today)}
              value={obligationValue(item)}
              footnote={
                footnote ? (
                  <span className={styles.detail}>{footnote}</span>
                ) : undefined
              }
            />
          );
        })}
        {due.length > 0 ? (
          <ListRow
            label="Total vencidas e próximas"
            value={formatBRL(obrigacoes.dueTotalCents ?? 0)}
          />
        ) : null}
        {notes.map((note) => (
          <p key={note} className={styles.plain}>
            {note}
          </p>
        ))}
        <ResourceNote resource="creditCards" state={resources.creditCards} />
        <ResourceNote resource="loans" state={resources.loans} />
      </Section>

      <Section label="Cartões">
        {cartoes.items.length === 0 ? (
          <p className={styles.plain}>
            {cardsEmptyText(resources.creditCards)}
          </p>
        ) : (
          cartoes.items.map((card) => (
            <ListRow
              key={card.id}
              label={card.name}
              value={cardValue(card)}
              footnote={
                <span className={styles.detail}>
                  {cardFootnote(card, today)}
                </span>
              }
            />
          ))
        )}
        <SyncedNote iso={oldestObservedAt(cartoes.items)} now={now} />
        <ResourceNote resource="creditCards" state={resources.creditCards} />
      </Section>

      <Section label="Empréstimos">
        {emprestimos.items.map((loan) => (
          <ListRow
            key={loan.id}
            label={loan.productName}
            value={loanValue(loan)}
            footnote={
              <span className={styles.detail}>{loanFootnote(loan, today)}</span>
            }
          />
        ))}
        {emprestimos.items.length > 0 &&
        emprestimos.totalOutstandingCents !== null ? (
          <ListRow
            label="Saldo devedor total"
            value={formatBRL(emprestimos.totalOutstandingCents)}
          />
        ) : null}
        {emprestimos.notice !== null ? (
          <p className={styles.plain}>
            {emprestimos.notice.endsWith(".")
              ? emprestimos.notice
              : `${emprestimos.notice}.`}
          </p>
        ) : null}
        <SyncedNote iso={emprestimos.syncedAt} now={now} />
        <ResourceNote resource="loans" state={resources.loans} />
      </Section>

      <Section label="O mês">
        {mes.current === null ? (
          <p className={styles.plain}>{monthEmptyText(currentCompetence)}</p>
        ) : (
          <MonthRows month={mes.current} now={now} />
        )}
        {mes.previous !== null ? (
          <MonthRows month={mes.previous} now={now} />
        ) : null}
        <ResourceNote resource="transactions" state={resources.transactions} />
      </Section>
    </>
  );
}
