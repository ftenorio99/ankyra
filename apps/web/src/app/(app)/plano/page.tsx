import { ActionLink } from "../../../components";
import { formatBRL } from "../../../lib/format";
import { loadSessionPlan } from "../../../server/plan/session-plan";
import styles from "../screen.module.css";
import { WhyLink } from "../why-link";
import { MonthCloseView } from "./month-close-view";
import { PlanSimulator } from "./plan-simulator";
import { ReopenMonth } from "./reopen-month";
import { CLOSE_TEXT, PLAN_MESSAGES, competenceInFull } from "./plan-text";

export const metadata = { title: "Plano · Ankyra" };

/** Plano (`/plano`): aporte, modo e ordens do mês, calculados com os dados reais. */
export default async function PlanPage() {
  const plan = await loadSessionPlan();

  if (plan.status === "closed") {
    // O fechamento vale mesmo que hoje haja bloqueio (SPEC-47, CA15).
    return (
      <>
        <MonthCloseView close={plan.close} title="Plano do mês" />
        <ReopenMonth competence={plan.close.competence} />
        <ActionLink href="/plano/historico">
          {CLOSE_TEXT.historyLink}
        </ActionLink>
        <WhyLink screen="plan" />
      </>
    );
  }

  if (plan.status === "blocked") {
    // `no-positions` vale mesmo com a Selic desatualizada (RN-23).
    const noPositions = plan.blockers.includes("no-positions");
    return (
      <>
        <section className={styles.opening}>
          <h1 className={styles.label}>Plano do mês</h1>
          {noPositions ? (
            <>
              <p className={styles.plain}>{PLAN_MESSAGES.noPositions}</p>
              <ActionLink href="/carteira/posicoes">
                {PLAN_MESSAGES.noPositionsLink}
              </ActionLink>
            </>
          ) : (
            <p className={styles.plain}>
              Os juros estão desatualizados. O plano volta quando a série da
              Selic cobrir {competenceInFull(plan.end)}.
            </p>
          )}
        </section>
        <ActionLink href="/plano/historico">
          {CLOSE_TEXT.historyLink}
        </ActionLink>
        <WhyLink screen="plan" />
      </>
    );
  }

  const { simulation, defaultContributionCents, suggestion } = plan;
  const notices = (
    <>
      {simulation.warnings.includes("stale-positions") && (
        <p className={styles.plain}>
          {PLAN_MESSAGES.stalePositions}{" "}
          <ActionLink href="/carteira/posicoes">
            {PLAN_MESSAGES.stalePositionsLink}
          </ActionLink>
        </p>
      )}
      {simulation.warnings.includes("pending-positions") && (
        <p className={styles.plain}>{PLAN_MESSAGES.pendingPositions}</p>
      )}
    </>
  );
  return (
    <>
      <PlanSimulator
        initial={simulation}
        initialContributionText={formatBRL(defaultContributionCents).replace(
          /^R\$ /,
          "",
        )}
        notices={notices}
        suggestion={suggestion}
        now={new Date().toISOString()}
      />
      <ActionLink href="/plano/historico">{CLOSE_TEXT.historyLink}</ActionLink>
      <WhyLink screen="plan" />
    </>
  );
}
