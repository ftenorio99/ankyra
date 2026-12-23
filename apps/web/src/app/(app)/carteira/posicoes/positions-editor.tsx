"use client";

import {
  ASSET_CLASSES,
  type AssetClass,
  classifyPosition,
  taxTreatment,
} from "@ankyra/core";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import {
  PrimaryButton,
  SecondaryButton,
  Section,
  ValueField,
} from "../../../../components";
import { formatBRL, parseBRL } from "../../../../lib/format";
import {
  POSITION_MESSAGES,
  type FieldProvenance,
  type PositionDto,
  type PositionInput,
  type PositionOrigin,
  type PositionsResponse,
  duplicateCodeIndexes,
  putPositionsSchema,
} from "../../../../server/contracts/positions";
import { OutsideStrategyList } from "./outside-strategy-list";
import styles from "./positions.module.css";

/** Escolha do `<select>` de classe: pela regra, uma classe ou fora da estratégia. */
type ClassOption = "rule" | "outside" | AssetClass;

type Row = {
  key: string;
  id?: string;
  origin: PositionOrigin;
  code: string;
  description: string;
  classOption: ClassOption;
  value: string;
  averagePrice: string;
  averagePriceSource: FieldProvenance | null;
  quantity: string;
  quantitySource: FieldProvenance | null;
};

type Field =
  "code" | "description" | "valueCents" | "averagePriceCents" | "quantity";
type RowErrors = Partial<Record<Field | "remove", string>>;

const FIELDS: readonly Field[] = [
  "code",
  "description",
  "valueCents",
  "averagePriceCents",
  "quantity",
];

const centsToText = (cents: number) => formatBRL(cents).replace("R$ ", "");

const quantityFormat = new Intl.NumberFormat("pt-BR");
// Só dígitos, com pontos de milhar opcionais: "1500" ou "1.500".
const QUANTITY_INPUT = /^(\d{1,3}(\.\d{3})+|\d+)$/;

/** Vazio é `null`; texto que não é inteiro vira NaN, que o esquema recusa. */
function parseQuantity(text: string): number | null {
  const trimmed = text.trim();
  if (trimmed === "") return null;
  return QUANTITY_INPUT.test(trimmed)
    ? Number(trimmed.replace(/\./g, ""))
    : Number.NaN;
}

function toRow(position: PositionDto): Row {
  return {
    key: position.id,
    id: position.id,
    origin: position.origin,
    code: position.code,
    description: position.description,
    classOption:
      position.mapping !== "manual"
        ? "rule"
        : (position.assetClass ?? "outside"),
    value: centsToText(position.valueCents),
    averagePrice:
      position.averagePriceCents === null
        ? ""
        : centsToText(position.averagePriceCents),
    averagePriceSource: position.averagePriceSource,
    quantity:
      position.quantity === null
        ? ""
        : quantityFormat.format(position.quantity),
    quantitySource: position.quantitySource,
  };
}

function toInput(row: Row): PositionInput {
  const averagePrice = row.averagePrice.trim();
  const base = {
    ...(row.id !== undefined && { id: row.id }),
    code: row.code,
    ...(row.description.trim() !== "" && { description: row.description }),
    // Texto que não é valor vira NaN, que o esquema recusa com a frase do campo.
    valueCents: parseBRL(row.value) ?? Number.NaN,
    averagePriceCents:
      averagePrice === "" ? null : (parseBRL(averagePrice) ?? Number.NaN),
    quantity: parseQuantity(row.quantity),
  };
  if (row.classOption === "rule") return { ...base, mapping: "automatic" };
  return {
    ...base,
    mapping: "manual",
    assetClass: row.classOption === "outside" ? null : row.classOption,
  };
}

/** Valida as linhas com o esquema da API; devolve os erros por linha. */
function validate(rows: readonly Row[]): Record<string, RowErrors> {
  const errors: Record<string, RowErrors> = {};
  const add = (index: number, field: Field, message: string) => {
    const key = rows[index]!.key;
    errors[key] ??= {};
    errors[key][field] ??= message;
  };
  const parsed = putPositionsSchema.safeParse({
    positions: rows.map(toInput),
  });
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      const [, index, field] = issue.path;
      if (typeof index === "number" && FIELDS.includes(field as Field)) {
        add(index, field as Field, issue.message);
      }
    }
  }
  for (const index of duplicateCodeIndexes(rows)) {
    add(index, "code", POSITION_MESSAGES.duplicateCode);
  }
  return errors;
}

/** Tira o erro de código de uma linha, mantendo os demais erros dela. */
function withoutCodeError(rowErrors: RowErrors): RowErrors {
  if (rowErrors.code === undefined) return rowErrors;
  const rest = { ...rowErrors };
  delete rest.code;
  return rest;
}

function replaceRowErrors(
  errors: Record<string, RowErrors>,
  key: string,
  rowErrors: RowErrors,
): Record<string, RowErrors> {
  const next = { ...errors };
  if (Object.keys(rowErrors).length === 0) {
    delete next[key];
    return next;
  }
  next[key] = rowErrors;
  return next;
}

/**
 * Limpa erros de código que deixaram de valer quando as linhas mudam: o erro
 * do campo editado e o aviso de duplicata de linhas que não duplicam mais.
 */
function reconcileCodeErrors(
  rows: readonly Row[],
  errors: Record<string, RowErrors>,
  editedKey?: string,
): Record<string, RowErrors> {
  const duplicatedKeys = new Set(
    duplicateCodeIndexes(rows).map((index) => rows[index]!.key),
  );
  let next = errors;
  for (const [key, rowErrors] of Object.entries(errors)) {
    if (rowErrors.code === undefined) continue;
    const staleDuplicate =
      rowErrors.code === POSITION_MESSAGES.duplicateCode &&
      !duplicatedKeys.has(key);
    if (key !== editedKey && !staleDuplicate) continue;
    next = replaceRowErrors(next, key, withoutCodeError(rowErrors));
  }
  return next;
}

// Chave das linhas ainda não gravadas; só precisa ser única na página.
let newRowCount = 0;

function newRow(): Row {
  newRowCount += 1;
  return {
    key: `new-${newRowCount}`,
    origin: "manual",
    code: "",
    description: "",
    classOption: "rule",
    value: "",
    averagePrice: "",
    averagePriceSource: null,
    quantity: "",
    quantitySource: null,
  };
}

async function apiMessage(response: Response): Promise<string> {
  const body = (await response.json().catch(() => null)) as {
    erro?: { mensagem?: string };
  } | null;
  return (
    body?.erro?.mensagem ??
    "Não foi possível falar com o servidor. Tente de novo."
  );
}

/**
 * Editor das posições (`/carteira/posicoes`): a lista inteira é salva com um
 * `PUT`; a remoção de uma posição gravada pede confirmação e usa `DELETE`.
 */
export function PositionsEditor({
  initialPositions,
}: {
  initialPositions: readonly PositionDto[];
}) {
  const router = useRouter();
  const [rows, setRows] = useState<Row[]>(() =>
    initialPositions.length > 0 ? initialPositions.map(toRow) : [newRow()],
  );
  const [saved, setSaved] = useState<readonly PositionDto[]>(initialPositions);
  const [errors, setErrors] = useState<Record<string, RowErrors>>({});
  const [status, setStatus] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [focusInvalid, setFocusInvalid] = useState(0);
  const [pendingRemoval, setPendingRemoval] = useState<Row | null>(null);
  const editorRef = useRef<HTMLDivElement>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const selects = useRef(new Map<string, HTMLSelectElement>());

  useEffect(() => {
    if (focusInvalid === 0) return;
    editorRef.current
      ?.querySelector<HTMLElement>('[aria-invalid="true"]')
      ?.focus();
  }, [focusInvalid]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (pendingRemoval && !dialog.open) {
      if (typeof dialog.showModal === "function") dialog.showModal();
      else dialog.setAttribute("open", "");
    } else if (!pendingRemoval && dialog.open) {
      if (typeof dialog.close === "function") dialog.close();
      else dialog.removeAttribute("open");
    }
  }, [pendingRemoval]);

  const update = (key: string, change: Partial<Row>) => {
    const nextRows = rows.map((row) =>
      row.key === key ? { ...row, ...change } : row,
    );
    setRows(nextRows);
    if (change.code !== undefined) {
      setErrors((current) => reconcileCodeErrors(nextRows, current, key));
    }
  };

  const dropRow = (key: string) => {
    const nextRows = rows.filter((row) => row.key !== key);
    setRows(nextRows);
    setErrors((current) => {
      const rest = { ...current };
      delete rest[key];
      return reconcileCodeErrors(nextRows, rest);
    });
  };

  const remove = (row: Row) => {
    if (row.id === undefined) dropRow(row.key);
    else setPendingRemoval(row);
  };

  const confirmRemoval = async () => {
    const row = pendingRemoval;
    setPendingRemoval(null);
    if (!row?.id) return;
    let response: Response;
    try {
      response = await fetch(`/api/posicoes/${row.id}`, { method: "DELETE" });
    } catch {
      response = new Response(null, { status: 503 });
    }
    if (response.ok) {
      dropRow(row.key);
      setSaved((current) => current.filter((p) => p.id !== row.id));
      router.refresh();
      return;
    }
    const message = await apiMessage(response);
    setErrors((current) => ({
      ...current,
      [row.key]: { ...current[row.key], remove: message },
    }));
  };

  const save = async () => {
    setStatus(null);
    const found = validate(rows);
    setErrors(found);
    if (Object.keys(found).length > 0) {
      setFocusInvalid((n) => n + 1);
      return;
    }
    setSaving(true);
    try {
      const response = await fetch("/api/posicoes", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ positions: rows.map(toInput) }),
      }).catch(() => new Response(null, { status: 503 }));
      if (!response.ok) {
        setStatus(await apiMessage(response));
        return;
      }
      const body = (await response.json()) as PositionsResponse;
      setSaved(body.positions);
      setRows(
        body.positions.length > 0 ? body.positions.map(toRow) : [newRow()],
      );
      setStatus("Posições salvas.");
      router.refresh();
    } finally {
      setSaving(false);
    }
  };

  const mapPosition = (id: string) => {
    const select = selects.current.get(id);
    select?.scrollIntoView?.({ block: "center" });
    select?.focus();
  };

  return (
    <>
      <Section label="Suas posições">
        <div ref={editorRef} className={styles.editor}>
          {rows.map((row, index) => (
            <PositionRowEditor
              key={row.key}
              row={row}
              index={index}
              errors={errors[row.key] ?? {}}
              onChange={(change) => update(row.key, change)}
              onRemove={() => remove(row)}
              selectRef={(element) => {
                if (element && row.id) selects.current.set(row.id, element);
                else if (row.id) selects.current.delete(row.id);
              }}
            />
          ))}
        </div>
        <div className={styles.actions}>
          <SecondaryButton
            onClick={() => setRows((current) => [...current, newRow()])}
          >
            Adicionar posição
          </SecondaryButton>
          <PrimaryButton onClick={save} disabled={rows.length === 0 || saving}>
            Salvar posições
          </PrimaryButton>
        </div>
        <p role="status" className={styles.status}>
          {status}
        </p>
      </Section>

      <OutsideStrategyList positions={saved} onMap={mapPosition} />

      <dialog
        ref={dialogRef}
        className={styles.dialog}
        aria-labelledby="remove-dialog-title"
        onCancel={() => setPendingRemoval(null)}
      >
        <p id="remove-dialog-title" className={styles.dialogText}>
          Remover {pendingRemoval?.code}? A posição sai da carteira.
        </p>
        <div className={styles.actions}>
          <PrimaryButton onClick={confirmRemoval}>Remover</PrimaryButton>
          <SecondaryButton onClick={() => setPendingRemoval(null)}>
            Cancelar
          </SecondaryButton>
        </div>
      </dialog>
    </>
  );
}

const ORIGIN_LABEL: Record<PositionOrigin, string> = {
  open_finance: "Open Finance",
  csv: "CSV",
  manual: "Manual",
};

function fieldProvenanceHint(
  origin: PositionOrigin,
  source: FieldProvenance | null,
  emptyOpenFinanceEtfMessage?: string,
): string | null {
  if (source === "institution") return "Da instituição";
  if (origin === "open_finance" && source === "manual") {
    return "Informado por você";
  }
  return emptyOpenFinanceEtfMessage ?? null;
}

function PositionRowEditor({
  row,
  index,
  errors,
  onChange,
  onRemove,
  selectRef,
}: {
  row: Row;
  index: number;
  errors: RowErrors;
  onChange: (change: Partial<Row>) => void;
  onRemove: () => void;
  selectRef: (element: HTMLSelectElement | null) => void;
}) {
  const id = useId();
  const suggested = classifyPosition(row.code).assetClass;
  const isEtf =
    row.code.trim() !== "" && taxTreatment(row.code.trim()) === "etf";
  const averagePriceHint = fieldProvenanceHint(
    row.origin,
    row.averagePriceSource,
    row.origin === "open_finance" && isEtf && row.averagePrice.trim() === ""
      ? "Sem preço médio na instituição — informe para estimar imposto"
      : undefined,
  );
  const quantityHint = fieldProvenanceHint(row.origin, row.quantitySource);
  const errorId = (field: string) => `${id}-${field}-error`;
  const describe = (field: Field) =>
    errors[field]
      ? { "aria-invalid": true, "aria-describedby": errorId(field) }
      : {};
  return (
    <fieldset
      className={styles.row}
      id={row.id ? `posicao-${row.id}` : undefined}
    >
      <legend className={styles.legend}>
        {row.code.trim() || `Posição ${index + 1}`}
      </legend>
      <p className={styles.detail}>Origem: {ORIGIN_LABEL[row.origin]}</p>
      <div className={styles.field}>
        <label htmlFor={`${id}-code`} className={styles.fieldLabel}>
          Código
        </label>
        <input
          id={`${id}-code`}
          className={styles.input}
          value={row.code}
          autoComplete="off"
          onChange={(event) => onChange({ code: event.target.value })}
          {...describe("code")}
        />
        {errors.code ? (
          <p id={errorId("code")} className={styles.error}>
            {errors.code}
          </p>
        ) : null}
      </div>
      <div className={styles.field}>
        <label htmlFor={`${id}-description`} className={styles.fieldLabel}>
          Descrição
        </label>
        <input
          id={`${id}-description`}
          className={styles.input}
          value={row.description}
          autoComplete="off"
          onChange={(event) => onChange({ description: event.target.value })}
          {...describe("description")}
        />
        {errors.description ? (
          <p id={errorId("description")} className={styles.error}>
            {errors.description}
          </p>
        ) : null}
      </div>
      <div className={styles.field}>
        <label htmlFor={`${id}-class`} className={styles.fieldLabel}>
          Classe
        </label>
        <select
          id={`${id}-class`}
          ref={selectRef}
          className={styles.select}
          value={row.classOption}
          onChange={(event) =>
            onChange({ classOption: event.target.value as ClassOption })
          }
        >
          <option value="rule">Pela regra: {suggested ?? "sem classe"}</option>
          {ASSET_CLASSES.map((assetClass) => (
            <option key={assetClass} value={assetClass}>
              {assetClass}
            </option>
          ))}
          <option value="outside">Fora da estratégia</option>
        </select>
      </div>
      <ValueField
        label="Valor"
        prefix="R$"
        value={row.value}
        onChange={(value) => onChange({ value })}
        error={errors.valueCents}
      />
      <div className={styles.field}>
        <ValueField
          label="Preço médio"
          prefix="R$"
          value={row.averagePrice}
          onChange={(averagePrice) => onChange({ averagePrice })}
          error={errors.averagePriceCents}
        />
        {averagePriceHint ? (
          <p className={styles.detail}>{averagePriceHint}</p>
        ) : null}
      </div>
      <div className={styles.field}>
        <ValueField
          label="Quantidade"
          value={row.quantity}
          onChange={(quantity) => onChange({ quantity })}
          error={errors.quantity}
        />
        {quantityHint ? <p className={styles.detail}>{quantityHint}</p> : null}
      </div>
      <div>
        <SecondaryButton onClick={onRemove}>Remover</SecondaryButton>
        {errors.remove ? <p className={styles.error}>{errors.remove}</p> : null}
      </div>
    </fieldset>
  );
}
