import { ASSET_CLASSES } from "@ankyra/core";
import { ListRow, Section } from "../../../components";
import { formatBRL } from "../../../lib/format";
import type { MonthClose } from "../../../server/contracts/month-close";
import { blockOfClass } from "../../../server/plan/simulation";
import { BLOCK_TEXT } from "../carteira/block-roles";
import styles from "../screen.module.css";
import {
  CLOSE_TEXT,
  DESTINATIONS,
  closeModeText,
  competenceInFull,
  formatDateBR,
  signalText,
} from "./plan-text";

/**
 * Bloco somente leitura de um fechamento (SPEC-47): usado em `/plano`, com o
 * título, e em cada linha do histórico, sem título. Não tem botão de nada.
 */
export function MonthCloseView({
  close,
  title,
}: {
  close: MonthClose;
  title?: string;
}) {
  const rows = ASSET_CLASSES.filter(
    (assetClass) => close.executableOrders[assetClass] !== 0,
  );
  return (
    <>
      <section className={styles.opening}>
        {title !== undefined && <h1 className={styles.label}>{title}</h1>}
        <p className={styles.statement}>{CLOSE_TEXT.closedTitle}</p>
        <p className={styles.support}>
          {competenceInFull(close.competence)} concluído em{" "}
          {formatDateBR(close.concludedAt)}.
        </p>
        <p className={styles.plain}>
          {closeModeText(close.planType, close.outsideCalendar)}
        </p>
        <p className={styles.plain}>
          Sinal dos juros: {signalText(close.signal.state)}
        </p>
        <p className={styles.plain}>
          Aporte: {formatBRL(close.contributionCents)}
        </p>
        <p className={styles.plain}>
          Carteira antes do aporte: {formatBRL(close.valueBeforeCents)}
        </p>
      </section>
      <Section label="Ordens">
        {rows.length === 0 ? (
          <p className={styles.plain}>Nenhuma ordem neste mês.</p>
        ) : (
          rows.map((assetClass) => {
            const order = close.executableOrders[assetClass];
            return (
              <ListRow
                key={assetClass}
                label={
                  <>
                    {DESTINATIONS[assetClass]}
                    <span className={styles.detail}>
                      {order > 0 ? "Comprar" : "Vender"} ·{" "}
                      {BLOCK_TEXT[blockOfClass(assetClass)].name}
                    </span>
                  </>
                }
                value={formatBRL(Math.abs(order))}
              />
            );
          })
        )}
      </Section>
    </>
  );
}
