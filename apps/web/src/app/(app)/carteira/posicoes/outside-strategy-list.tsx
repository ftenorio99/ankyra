"use client";

import { ActionLink, ListRow, Section } from "../../../../components";
import { formatBRL } from "../../../../lib/format";
import type { PositionDto } from "../../../../server/contracts/positions";
import styles from "./positions.module.css";

/**
 * Posições gravadas fora da estratégia (RF-12): as de classe nula, que não
 * entram em nenhuma soma de classe (RN-13). Sem nenhuma, a seção não aparece.
 */
export function OutsideStrategyList({
  positions,
  onMap,
  mapHref = "/carteira/posicoes",
}: {
  positions: readonly PositionDto[];
  /** Sem `onMap`, "Mapear" leva a `mapHref`. */
  onMap?: (id: string) => void;
  mapHref?: string;
}) {
  const outside = positions.filter((position) => position.assetClass === null);
  if (outside.length === 0) return null;
  return (
    <Section label="Fora da estratégia">
      {outside.map((position) => (
        <ListRow
          key={position.id}
          label={
            <span className={styles.outsideLabel}>
              <span>{position.code}</span>
              <span className={styles.detail}>
                {position.mapping === "pending"
                  ? "Sem classe pela regra"
                  : "Fora da estratégia, por você"}
              </span>
              <ActionLink
                href={onMap ? `#posicao-${position.id}` : mapHref}
                onClick={
                  onMap
                    ? (event) => {
                        event.preventDefault();
                        onMap(position.id);
                      }
                    : undefined
                }
              >
                <span className={styles.visuallyHidden}>{position.code}:</span>{" "}
                Mapear
              </ActionLink>
            </span>
          }
          value={formatBRL(position.valueCents)}
        />
      ))}
    </Section>
  );
}
