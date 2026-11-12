"use client";

import { useState } from "react";
import { AllocationBar, ExpandableBlock, ListRow } from "../../../components";
import type { ExampleBlock } from "../../../example-data";
import { formatBRL, formatPercent } from "../../../lib/format";
import styles from "../screen.module.css";

/** Lista de blocos da Carteira: um bloco aberto por vez (docs/ux/telas-e-navegacao.md). */
export function PortfolioBlocks({ blocks }: { blocks: ExampleBlock[] }) {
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
            {block.assets.map((asset) => (
              <ListRow
                key={asset.code}
                label={`${asset.code} · ${asset.description}`}
                value={`${formatBRL(asset.valueCents)} · ${formatPercent(asset.weightPercent)}`}
              />
            ))}
          </ExpandableBlock>
          <AllocationBar
            label={block.name}
            current={block.currentPercent}
            target={block.targetPercent}
          />
          <p className={styles.note}>
            {formatPercent(block.currentPercent)} · alvo{" "}
            {formatPercent(block.targetPercent)} · {block.deviation}
          </p>
        </li>
      ))}
    </ul>
  );
}
