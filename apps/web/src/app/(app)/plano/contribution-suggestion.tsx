import { SecondaryButton } from "../../../components";
import type { ContributionSuggestionDto } from "../../../server/contracts/plan";
import styles from "../screen.module.css";
import own from "./contribution-suggestion.module.css";
import { SUGGESTION_TEXT, suggestionLines } from "./plan-text";

/**
 * Linha "Sugerido pelo saldo" (SPEC-114, RN-27), entre o campo do aporte e o
 * seletor de modo. Só mostra: quem copia o valor para o campo é `onUse`, pelo
 * clique em "Usar". Sem conexão (`null`), não aparece nada.
 */
export function ContributionSuggestion({
  suggestion,
  now,
  onUse,
}: {
  suggestion: ContributionSuggestionDto | null;
  now: Date;
  onUse: (cents: number) => void;
}) {
  const lines = suggestionLines(suggestion, now);
  if (lines === null || suggestion === null) return null;
  if (lines.kind === "reason") {
    return <p className={styles.plain}>{lines.text}</p>;
  }
  const cents =
    suggestion.status === "available" ? suggestion.suggestedCents : 0;
  return (
    <div>
      <p className={`${styles.plain} ${own.line}`}>
        <span>{lines.headline}</span>
        <SecondaryButton
          aria-label={lines.actionLabel}
          onClick={() => onUse(cents)}
        >
          {SUGGESTION_TEXT.action}
        </SecondaryButton>
      </p>
      <p className={styles.detail}>{lines.detail}</p>
      {lines.notice !== null ? (
        <p className={styles.detail}>{lines.notice}</p>
      ) : null}
    </div>
  );
}
