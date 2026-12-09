import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getDb } from "../../db/client";
import { readSessionUserId } from "../auth/session";
import type { InvestmentReviewDto } from "../contracts/open-finance";
import { toInvestmentReviewDto } from "./mapping-handlers";
import {
  countInvestmentReviewSummary,
  listInvestmentsForReview,
} from "./repository";

/** Investimentos sincronizados do usuário da sessão para `/carteira/mapeamento`. */
export async function loadSessionInvestmentsReview(): Promise<
  InvestmentReviewDto[]
> {
  const userId = await readSessionUserId(await headers());
  if (userId === null) redirect("/entrar");
  const rows = await listInvestmentsForReview(getDb(), userId);
  return rows.map(toInvestmentReviewDto);
}

/** Resumo de pendências de mapeamento do usuário da sessão para `/carteira`. */
export async function loadSessionInvestmentReviewSummary(): Promise<{
  totalCount: number;
  pendingCount: number;
}> {
  const userId = await readSessionUserId(await headers());
  if (userId === null) return { totalCount: 0, pendingCount: 0 };
  return countInvestmentReviewSummary(getDb(), userId);
}
