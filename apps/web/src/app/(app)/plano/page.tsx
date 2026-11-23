import { ActionLink } from "../../../components";
import { formatBRL } from "../../../lib/format";
import { loadSessionPlan } from "../../../server/plan/session-plan";
import styles from "../screen.module.css";
import { PlanSimulator } from "./plan-simulator";
import { PLAN_MESSAGES, competenceInFull } from "./plan-text";

export const metadata = { title: "Plano · Ankyra" };

/** Plano (`/plano`): aporte, modo e ordens do mês, calculados com os dados reais. */
export default async function PlanPage() {
  const plan = await loadSessionPlan();

  if (plan.status === "blocked") {
    // `no-positions` vale mesmo com a Selic desatualizada (RN-23).
    const noPositions = plan.blockers.includes("no-positions");
    return (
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
            Os juros estão desatualizados. O plano volta quando a série da Selic
            cobrir {competenceInFull(plan.end)}.
          </p>
        )}
      </section>
    );
  }

  const { simulation, defaultContributionCents } = plan;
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
    <PlanSimulator
      initial={simulation}
      initialContributionText={formatBRL(defaultContributionCents).replace(
        /^R\$ /,
        "",
      )}
      notices={notices}
    />
  );
}
