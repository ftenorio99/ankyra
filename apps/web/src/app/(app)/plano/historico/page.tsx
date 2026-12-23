import Link from "next/link";
import { ActionLink } from "../../../../components";
import { formatBRL } from "../../../../lib/format";
import { loadSessionMonthCloses } from "../../../../server/plan/session-plan";
import styles from "../../screen.module.css";
import { MonthCloseView } from "../month-close-view";
import {
  CLOSE_TEXT,
  competenceInFull,
  formatDateBR,
  modeLabel,
} from "../plan-text";

export const metadata = { title: "Meses concluídos · Ankyra" };

/** Histórico (`/plano/historico`): todos os meses concluídos, ativos e reabertos. */
export default async function MonthCloseHistoryPage() {
  const { closes } = await loadSessionMonthCloses();

  return (
    <>
      <Link href="/plano" className={styles.back}>
        {CLOSE_TEXT.planLink}
      </Link>
      <section className={styles.opening}>
        <h1 className={styles.label}>{CLOSE_TEXT.historyTitle}</h1>
      </section>
      {closes.length === 0 ? (
        <section>
          <p className={styles.plain}>{CLOSE_TEXT.historyEmpty}</p>
          <ActionLink href="/plano">{CLOSE_TEXT.historyEmptyLink}</ActionLink>
        </section>
      ) : (
        closes.map((close) => (
          <details key={close.id} className={styles.block}>
            <summary>
              {competenceInFull(close.competence)} · {modeLabel(close.planType)}{" "}
              · {formatBRL(close.contributionCents)}
              {close.reopenedAt !== null &&
                ` · Reaberto em ${formatDateBR(close.reopenedAt)}`}
            </summary>
            <MonthCloseView close={close} />
          </details>
        ))
      )}
    </>
  );
}
