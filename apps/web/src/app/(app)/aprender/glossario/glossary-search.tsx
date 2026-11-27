"use client";

import { useId, useState } from "react";
import type {
  GlossarySegment,
  GlossaryTerm,
} from "../../../../server/glossary/glossary";
import { matchesQuery } from "../../../../server/glossary/search";
import styles from "./glossary-search.module.css";

type Props = { terms: GlossaryTerm[] };

function Segments({ segments }: { segments: GlossarySegment[] }) {
  return (
    <>
      {segments.map((segment, index) => {
        if (segment.kind === "code") {
          return (
            <code key={index} className={styles.code}>
              {segment.text}
            </code>
          );
        }
        if (segment.kind === "strong") {
          return <strong key={index}>{segment.text}</strong>;
        }
        return <span key={index}>{segment.text}</span>;
      })}
    </>
  );
}

function countText(found: number, total: number, searching: boolean): string {
  if (!searching) return `${total} termos.`;
  if (found === 0) return "Nenhum termo encontrado.";
  if (found === 1) return "1 termo encontrado.";
  return `${found} termos encontrados.`;
}

/** Lista de definições do glossário com busca no navegador, sem rede. */
export function GlossarySearch({ terms }: Props) {
  const [query, setQuery] = useState("");
  const inputId = useId();

  if (terms.length === 0) {
    return <p className={styles.count}>O glossário ainda não tem termos.</p>;
  }

  const searching = query.trim() !== "";
  const visible = terms.filter((term) => matchesQuery(term, query));

  return (
    <div>
      <label htmlFor={inputId} className={styles.fieldLabel}>
        Buscar no glossário
      </label>
      <input
        id={inputId}
        type="search"
        className={styles.input}
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        autoComplete="off"
      />
      <p className={styles.count} aria-live="polite">
        {countText(visible.length, terms.length, searching)}
      </p>
      <dl className={styles.list}>
        {visible.map((term, index) => (
          <div key={`${term.term}-${index}`} className={styles.entry}>
            <dt className={styles.term}>
              <strong>{term.term}</strong>
              {term.qualifier.length > 0 ? (
                <span className={styles.qualifier}>
                  {" "}
                  <Segments segments={term.qualifier} />
                </span>
              ) : null}
            </dt>
            <dd className={styles.meaning}>
              <Segments segments={term.meaning} />
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
