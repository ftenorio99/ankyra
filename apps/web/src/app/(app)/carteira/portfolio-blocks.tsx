"use client";

import { useState } from "react";
import { AllocationBar, ExpandableBlock, ListRow } from "../../../components";
import { formatBRL, formatPercent } from "../../../lib/format";
import styles from "../screen.module.css";

export type PortfolioAssetView = {
  key: string;
  label: string;
  /** Valor e peso já formatados. */
  value: string;
};

export type PortfolioBlockView = {
  id: string;
  name: string;
  role: string;
  valueCents: number;
  /** `null` sem carteira (total 0): o bloco não mostra barra nem desvio. */
  measure: {
    currentPercent: number;
    targetPercent: number;
    deviationPp: number;
    onTarget: boolean;
  } | null;
  /** Mostra a frase da regra dos juros sob a linha do bloco (Brasil, sinal fora). */
  outsideByRule: boolean;
  assets: PortfolioAssetView[];
};

/** RN-11: "no alvo" abaixo de 0,5 pp (`onTarget`); fora disso, o número com sinal. */
export function deviationText(deviationPp: number, onTarget: boolean): string {
  if (onTarget) return "no alvo";
  const rounded = Math.round(deviationPp * 10) / 10;
  const text = formatPercent(Math.abs(rounded)).replace("%", " pp");
  return `${rounded < 0 ? "−" : "+"}${text}`;
}

/** Lista de blocos da Carteira: um bloco aberto por vez (docs/ux/telas-e-navegacao.md). */
export function PortfolioBlocks({ blocks }: { blocks: PortfolioBlockView[] }) {
  const [openId, setOpenId] = useState<string | null>(null);
  return (
    <ul className={styles.list}>
      {blocks.map((block) => (
        <li key={block.id} className={styles.block}>
          <ExpandableBlock
            title={block.name}
            summary={formatBRL(block.valueCents)}
            open={openId === block.id}
            onToggle={(open) => setOpenId(open ? block.id : null)}
          >
            <p className={styles.support}>{block.role}</p>
            {block.assets.length === 0 ? (
              <p className={styles.plain}>Nenhum ativo neste bloco.</p>
            ) : (
              block.assets.map((asset) => (
                <ListRow
                  key={asset.key}
                  label={asset.label}
                  value={asset.value}
                />
              ))
            )}
          </ExpandableBlock>
          {block.measure !== null && (
            <>
              <AllocationBar
                label={block.name}
                current={block.measure.currentPercent}
                target={block.measure.targetPercent}
              />
              <p className={styles.note}>
                {formatPercent(block.measure.currentPercent)} · alvo{" "}
                {formatPercent(block.measure.targetPercent)} ·{" "}
                {deviationText(
                  block.measure.deviationPp,
                  block.measure.onTarget,
                )}
              </p>
              {block.outsideByRule && (
                <p className={styles.note}>
                  Fora pela regra dos juros. O valor fica na Âncora.
                </p>
              )}
            </>
          )}
        </li>
      ))}
    </ul>
  );
}
