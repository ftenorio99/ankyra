"use client";

import { type FormEvent, useState } from "react";
import { PrimaryButton } from "../../../components";
import { formatBRL, parseBRL } from "../../../lib/format";
import { PERFIL_TEXT } from "./perfil-text";
import styles from "./perfil.module.css";

type Field =
  | "defaultContributionCents"
  | "reserveCents"
  | "minOrderCents"
  | "roundLotCents";

const FIELDS: ReadonlyArray<{ field: Field; label: string; note?: string }> = [
  { field: "defaultContributionCents", label: PERFIL_TEXT.contribution },
  // Reserva (SPEC-114): sai do aporte sugerido pelo saldo, não das ordens.
  {
    field: "reserveCents",
    label: PERFIL_TEXT.reserve,
    note: PERFIL_TEXT.reserveNote,
  },
  { field: "minOrderCents", label: PERFIL_TEXT.minOrder },
  { field: "roundLotCents", label: PERFIL_TEXT.roundLot },
];

/** Centavos → texto do campo, sem o "R$" (ex.: "5.000,00"). */
const toText = (cents: number) => formatBRL(cents).replace(/^R\$\s?/, "");

type Status = "idle" | "saved" | "failed";

/** Os quatro campos em texto, a partir dos centavos. */
const textsOf = (values: Record<Field, number>): Record<Field, string> => ({
  defaultContributionCents: toText(values.defaultContributionCents),
  reserveCents: toText(values.reserveCents),
  minOrderCents: toText(values.minOrderCents),
  roundLotCents: toText(values.roundLotCents),
});

/**
 * Aporte padrão, reserva (SPEC-114), ordem mínima e múltiplo de arredondamento
 * (RN-09). Valida no cliente e envia só os quatro campos em centavos. O
 * múltiplo não aceita zero.
 */
export function PlanPreferencesForm({
  initial,
}: {
  initial: Record<Field, number>;
}) {
  const [texts, setTexts] = useState<Record<Field, string>>(() =>
    textsOf(initial),
  );
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({});
  const [status, setStatus] = useState<Status>("idle");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const nextErrors: Partial<Record<Field, string>> = {};
    const values: Partial<Record<Field, number>> = {};
    for (const { field } of FIELDS) {
      const cents = parseBRL(texts[field]);
      if (cents === null || (field === "roundLotCents" && cents === 0)) {
        nextErrors[field] = PERFIL_TEXT.invalid;
      } else {
        values[field] = cents;
      }
    }
    setErrors(nextErrors);
    setStatus("idle");
    if (Object.keys(nextErrors).length > 0) return;

    try {
      const response = await fetch("/api/preferencias", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(values),
      });
      if (!response.ok) {
        setStatus("failed");
        return;
      }
      const saved = (await response.json()) as Record<Field, number>;
      setTexts(textsOf(saved));
      setStatus("saved");
    } catch {
      setStatus("failed");
    }
  }

  return (
    <form onSubmit={submit} noValidate className={styles.form}>
      {FIELDS.map(({ field, label, note }) => (
        <div key={field} className={styles.field}>
          <label htmlFor={field} className={styles.label}>
            {label} (R$)
          </label>
          <input
            id={field}
            name={field}
            className={styles.input}
            inputMode="decimal"
            value={texts[field]}
            aria-invalid={errors[field] !== undefined}
            aria-describedby={
              [
                note ? `${field}-note` : null,
                errors[field] ? `${field}-error` : null,
              ]
                .filter(Boolean)
                .join(" ") || undefined
            }
            onChange={(event) =>
              setTexts((current) => ({
                ...current,
                [field]: event.target.value,
              }))
            }
          />
          {note ? (
            <p id={`${field}-note`} className={styles.note}>
              {note}
            </p>
          ) : null}
          {errors[field] ? (
            <p id={`${field}-error`} role="alert" className={styles.error}>
              {errors[field]}
            </p>
          ) : null}
        </div>
      ))}
      <PrimaryButton type="submit">{PERFIL_TEXT.save}</PrimaryButton>
      {status === "saved" ? (
        <p role="status" className={styles.status}>
          {PERFIL_TEXT.saved}
        </p>
      ) : null}
      {status === "failed" ? (
        <p role="alert" className={styles.error}>
          {PERFIL_TEXT.saveFailed}
        </p>
      ) : null}
    </form>
  );
}
