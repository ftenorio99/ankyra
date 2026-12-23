import Link from "next/link";
import { loadSessionInvestmentsReview } from "../../../../server/open-finance/session-investments";
import styles from "../../screen.module.css";
import { MappingReview } from "./mapping-review";

export const metadata = { title: "Revisão de mapeamento · Ankyra" };

/** Revisão de mapeamento (`/carteira/mapeamento`, RF-15 / SPEC-84). */
export default async function MappingReviewPage() {
  const investments = await loadSessionInvestmentsReview();
  const pendingCount = investments.filter(
    (item) =>
      item.mappingStatus === "suggested" || item.mappingStatus === "pending",
  ).length;

  return (
    <>
      <section className={styles.opening}>
        <Link href="/carteira" className={styles.back}>
          ← Voltar para a Carteira
        </Link>
        <h1 className={styles.label}>Revisão de mapeamento</h1>
        <p className={styles.support}>
          {investments.length === 0
            ? "Nenhum investimento sincronizado para revisar."
            : pendingCount === 0
              ? "Todos os investimentos sincronizados estão classificados."
              : pendingCount === 1
                ? "1 investimento aguardando revisão."
                : `${pendingCount} investimentos aguardando revisão.`}
        </p>
      </section>
      <MappingReview initialInvestments={investments} />
    </>
  );
}
