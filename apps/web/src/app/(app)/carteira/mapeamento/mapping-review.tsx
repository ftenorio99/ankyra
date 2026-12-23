"use client";

import {
  ASSET_CLASSES,
  type AggregatorMappingStatus,
  type AssetClass,
} from "@ankyra/core";
import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  ActionLink,
  PrimaryButton,
  SecondaryButton,
  Section,
} from "../../../../components";
import { formatBRL } from "../../../../lib/format";
import type {
  InvestmentMappingUpdatedResponse,
  InvestmentReviewDto,
  OpenFinanceError,
} from "../../../../server/contracts/open-finance";
import styles from "./mapping-review.module.css";

type ChoiceValue = AssetClass | "outside_strategy";

const CLASS_LABELS: Record<AssetClass, string> = {
  CDI: "CDI",
  IMAB5: "IMAB5",
  IBOV: "IBOV",
  IMAB5P: "IMAB5P",
  IRFM: "IRFM",
  GLOBAL: "GLOBAL",
};

const STATUS_LABELS: Record<AggregatorMappingStatus, string> = {
  suggested: "Sugerido",
  pending: "Pendente",
  mapped: "Mapeado",
  outside_strategy: "Fora da estratégia",
};

function initialChoice(item: InvestmentReviewDto): ChoiceValue {
  if (item.mappingStatus === "outside_strategy") return "outside_strategy";
  if (item.assetClass !== null) return item.assetClass;
  if (item.suggestedAssetClass !== null) return item.suggestedAssetClass;
  return "CDI";
}

function formatForeignAmount(
  cents: number | null,
  currency: string | null,
): string {
  const code = currency ?? "Moeda estrangeira";
  if (cents === null)
    return `${code} — moeda estrangeira, não entra no cálculo`;
  const formatted = (cents / 100).toLocaleString("pt-BR", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return `${code} ${formatted} — moeda estrangeira, não entra no cálculo`;
}

function sortForReview(
  items: readonly InvestmentReviewDto[],
): InvestmentReviewDto[] {
  const priority = (status: AggregatorMappingStatus): number =>
    status === "suggested" || status === "pending" ? 0 : 1;
  return [...items].sort((a, b) => {
    const diff = priority(a.mappingStatus) - priority(b.mappingStatus);
    if (diff !== 0) return diff;
    return a.name.localeCompare(b.name, "pt-BR");
  });
}

export function MappingReview({
  initialInvestments,
}: {
  initialInvestments: InvestmentReviewDto[];
}) {
  const router = useRouter();
  const [items, setItems] = useState<InvestmentReviewDto[]>(() =>
    sortForReview(initialInvestments),
  );
  const [choices, setChoices] = useState<Record<string, ChoiceValue>>(() =>
    Object.fromEntries(
      initialInvestments.map((item) => [item.id, initialChoice(item)]),
    ),
  );
  const [savingId, setSavingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function saveMapping(id: string, choice: ChoiceValue) {
    setError(null);
    setSavingId(id);
    const payload =
      choice === "outside_strategy"
        ? { mappingStatus: "outside_strategy" as const, assetClass: null }
        : { mappingStatus: "mapped" as const, assetClass: choice };
    try {
      const response = await fetch(`/api/open-finance/investimentos/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!response.ok) {
        let message = "Não foi possível salvar o mapeamento.";
        try {
          const data = (await response.json()) as OpenFinanceError;
          if (data?.erro?.mensagem) message = data.erro.mensagem;
        } catch {
          // Mantém mensagem padrão se o corpo não for JSON.
        }
        setError(message);
        return;
      }
      const data = (await response.json()) as InvestmentMappingUpdatedResponse;
      setItems((current) =>
        sortForReview(
          current.map((item) => (item.id === id ? data.investment : item)),
        ),
      );
      setChoices((current) => ({
        ...current,
        [id]: initialChoice(data.investment),
      }));
      router.refresh();
    } catch {
      setError("Não foi possível salvar o mapeamento. Tente novamente.");
    } finally {
      setSavingId(null);
    }
  }

  if (items.length === 0) {
    return (
      <Section label="Investimentos sincronizados">
        <div className={styles.empty}>
          <p>
            Nenhum investimento sincronizado via Open Finance para revisar no
            momento.
          </p>
          <ActionLink href="/carteira">Voltar para a Carteira</ActionLink>
        </div>
      </Section>
    );
  }

  const pendingItems = items.filter(
    (item) =>
      item.mappingStatus === "suggested" || item.mappingStatus === "pending",
  );
  const reviewedItems = items.filter(
    (item) =>
      item.mappingStatus === "mapped" ||
      item.mappingStatus === "outside_strategy",
  );

  function renderItem(item: InvestmentReviewDto) {
    const busy = savingId === item.id;
    const choice = choices[item.id] ?? initialChoice(item);
    const statusLabel =
      item.mappingStatus === "suggested" && item.suggestedAssetClass
        ? `${STATUS_LABELS[item.mappingStatus]}: ${CLASS_LABELS[item.suggestedAssetClass]}`
        : item.mappingStatus === "mapped" && item.assetClass
          ? `${STATUS_LABELS[item.mappingStatus]}: ${CLASS_LABELS[item.assetClass]}`
          : STATUS_LABELS[item.mappingStatus];

    return (
      <li key={item.id} className={styles.item}>
        <div className={styles.header}>
          <div className={styles.titleGroup}>
            <span className={styles.name}>{item.name}</span>
            <span className={styles.meta}>
              {[item.code, item.connectorName].filter(Boolean).join(" · ") ||
                "Instituição conectada"}
            </span>
          </div>
          <div className={styles.valueGroup}>
            <span className={styles.value}>
              {item.balanceCents !== null
                ? formatBRL(item.balanceCents)
                : formatForeignAmount(
                    item.amountOriginalCents,
                    item.currencyCode,
                  )}
            </span>
            <span className={styles.status}>{statusLabel}</span>
          </div>
        </div>
        {item.balanceCents === null && (
          <p className={styles.foreignNote}>
            Ativo em moeda estrangeira: a classificação é salva, mas não entra
            no cálculo da carteira.
          </p>
        )}
        <div className={styles.controls}>
          {item.mappingStatus === "suggested" &&
            item.suggestedAssetClass !== null && (
              <PrimaryButton
                type="button"
                disabled={busy}
                onClick={() => saveMapping(item.id, item.suggestedAssetClass!)}
              >
                {`Confirmar ${CLASS_LABELS[item.suggestedAssetClass]}`}
              </PrimaryButton>
            )}
          <select
            className={styles.select}
            aria-label={`Classe para ${item.name}`}
            value={choice}
            disabled={busy}
            onChange={(event) =>
              setChoices((current) => ({
                ...current,
                [item.id]: event.target.value as ChoiceValue,
              }))
            }
          >
            {ASSET_CLASSES.map((assetClass) => (
              <option key={assetClass} value={assetClass}>
                {CLASS_LABELS[assetClass]}
              </option>
            ))}
            <option value="outside_strategy">Fora da estratégia</option>
          </select>
          <SecondaryButton
            type="button"
            disabled={busy}
            onClick={() => saveMapping(item.id, choice)}
          >
            {busy ? "Salvando..." : "Salvar"}
          </SecondaryButton>
        </div>
      </li>
    );
  }

  return (
    <>
      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
      {pendingItems.length > 0 && (
        <Section label={`Aguardando revisão (${pendingItems.length})`}>
          <ul className={styles.list}>{pendingItems.map(renderItem)}</ul>
        </Section>
      )}
      {reviewedItems.length > 0 && (
        <Section label={`Já classificados (${reviewedItems.length})`}>
          <ul className={styles.list}>{reviewedItems.map(renderItem)}</ul>
        </Section>
      )}
    </>
  );
}
