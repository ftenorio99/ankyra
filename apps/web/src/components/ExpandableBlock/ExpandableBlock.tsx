"use client";

import { useId, useState, type ReactNode } from "react";
import styles from "./ExpandableBlock.module.css";

type Props = {
  title: string;
  summary?: string;
  children: ReactNode;
  defaultOpen?: boolean;
  /** Modo controlado: quem usa decide se está aberto (ex.: um bloco aberto por vez). */
  open?: boolean;
  onToggle?: (open: boolean) => void;
};

/** A linha inteira é o botão; o conteúdo abre logo abaixo, sem caixa. */
export function ExpandableBlock({
  title,
  summary,
  children,
  defaultOpen = false,
  open: controlledOpen,
  onToggle,
}: Props) {
  const [internalOpen, setInternalOpen] = useState(defaultOpen);
  const open = controlledOpen ?? internalOpen;
  const toggle = () => {
    const next = !open;
    if (controlledOpen === undefined) setInternalOpen(next);
    onToggle?.(next);
  };
  const id = useId();
  const buttonId = `${id}-button`;
  const regionId = `${id}-region`;
  return (
    <div className={styles.block}>
      <button
        type="button"
        id={buttonId}
        className={styles.toggle}
        aria-expanded={open}
        aria-controls={regionId}
        onClick={toggle}
      >
        <span className={styles.title}>{title}</span>
        {summary ? <span className={styles.summary}>{summary}</span> : null}
        <span className={styles.sign} aria-hidden="true">
          {open ? "−" : "+"}
        </span>
      </button>
      <div
        id={regionId}
        role="region"
        aria-labelledby={buttonId}
        hidden={!open}
        className={styles.content}
      >
        {children}
      </div>
    </div>
  );
}
