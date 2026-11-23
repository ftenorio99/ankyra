import { BigNumber } from "../../../../components";
import { formatBRL, formatInstantDate } from "../../../../lib/format";
import type { PositionsResponse } from "../../../../server/contracts/positions";
import { loadSessionPositions } from "../../../../server/positions/session-positions";
import styles from "../../screen.module.css";
import { PositionsEditor } from "./positions-editor";

export const metadata = { title: "Posições · Ankyra" };

/** Legenda da abertura: quantas posições e a data da última atualização. */
function positionsCaption({ positions, updatedAt }: PositionsResponse): string {
  if (positions.length === 0 || updatedAt === null) {
    return "Nenhuma posição informada.";
  }
  const count =
    positions.length === 1 ? "1 posição" : `${positions.length} posições`;
  return `${count}. Última atualização: ${formatInstantDate(updatedAt)}.`;
}

/** Posições (`/carteira/posicoes`): informar, editar, mapear e remover (RF-11, RF-12). */
export default async function PositionsPage() {
  const data = await loadSessionPositions();
  const total = data.positions.reduce(
    (sum, position) => sum + position.valueCents,
    0,
  );
  return (
    <>
      <section className={styles.opening}>
        <h1 className={styles.label}>Posições</h1>
        <BigNumber value={formatBRL(total)} caption={positionsCaption(data)} />
      </section>
      <PositionsEditor initialPositions={data.positions} />
    </>
  );
}
