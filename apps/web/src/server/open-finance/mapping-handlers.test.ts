import { describe, expect, it, vi } from "vitest";
import type { Database } from "../../db/client";
import {
  handleGetInvestments,
  handlePatchInvestmentMapping,
  type MappingHandlerDeps,
} from "./mapping-handlers";
import * as repository from "./repository";

const INV_ID = "11111111-1111-4111-8111-111111111111";

function deps(userId: string | null = "user-1"): MappingHandlerDeps {
  return {
    getUserId: async () => userId,
    db: {} as Database,
  };
}

function sampleRow(
  overrides: Partial<repository.InvestmentReviewRow> = {},
): repository.InvestmentReviewRow {
  return {
    id: INV_ID,
    connectionId: "22222222-2222-4222-8222-222222222222",
    connectorName: "Itaú",
    sourceInvestmentId: "src-1",
    code: "CDB1",
    name: "CDB Banco Inter",
    type: "FIXED_INCOME",
    subtype: "CDB",
    balanceCents: 100_000,
    amountOriginalCents: 100_000,
    currencyCode: "BRL",
    mappingStatus: "suggested",
    mappingSource: "automatic",
    assetClass: null,
    suggestedAssetClass: "CDI",
    observedAt: new Date("2026-12-09T12:00:00Z"),
    ...overrides,
  };
}

describe("mapping-handlers (SPEC-84 CA1)", () => {
  it("GET sem sessão responde 401", async () => {
    const res = await handleGetInvestments(deps(null));
    expect(res.status).toBe(401);
  });

  it("GET devolve lista e contador pendingCount", async () => {
    const spy = vi
      .spyOn(repository, "listInvestmentsForReview")
      .mockResolvedValue([
        sampleRow({ id: "a", mappingStatus: "suggested" }),
        sampleRow({
          id: "b",
          mappingStatus: "pending",
          suggestedAssetClass: null,
        }),
        sampleRow({
          id: "c",
          mappingStatus: "mapped",
          assetClass: "IBOV",
          suggestedAssetClass: null,
        }),
      ]);
    const res = await handleGetInvestments(deps("user-1"));
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      investments: unknown[];
      pendingCount: number;
    };
    expect(body.investments).toHaveLength(3);
    expect(body.pendingCount).toBe(2);
    spy.mockRestore();
  });

  it("PATCH valida sessão, UUID, JSON e regras do corpo", async () => {
    expect(
      (
        await handlePatchInvestmentMapping(
          new Request("http://test", { method: "PATCH", body: "{}" }),
          INV_ID,
          deps(null),
        )
      ).status,
    ).toBe(401);

    expect(
      (
        await handlePatchInvestmentMapping(
          new Request("http://test", { method: "PATCH", body: "{}" }),
          "nao-uuid",
          deps("user-1"),
        )
      ).status,
    ).toBe(400);

    expect(
      (
        await handlePatchInvestmentMapping(
          new Request("http://test", { method: "PATCH", body: "{" }),
          INV_ID,
          deps("user-1"),
        )
      ).status,
    ).toBe(400);

    expect(
      (
        await handlePatchInvestmentMapping(
          new Request("http://test", {
            method: "PATCH",
            body: JSON.stringify({ mappingStatus: "mapped", assetClass: null }),
          }),
          INV_ID,
          deps("user-1"),
        )
      ).status,
    ).toBe(400);

    expect(
      (
        await handlePatchInvestmentMapping(
          new Request("http://test", {
            method: "PATCH",
            body: JSON.stringify({
              mappingStatus: "outside_strategy",
              assetClass: "CDI",
            }),
          }),
          INV_ID,
          deps("user-1"),
        )
      ).status,
    ).toBe(400);
  });

  it("PATCH responde 404 quando investimento não pertence ao usuário", async () => {
    const spy = vi
      .spyOn(repository, "updateInvestmentMapping")
      .mockResolvedValue(null);
    const res = await handlePatchInvestmentMapping(
      new Request("http://test", {
        method: "PATCH",
        body: JSON.stringify({ mappingStatus: "mapped", assetClass: "CDI" }),
      }),
      INV_ID,
      deps("user-1"),
    );
    expect(res.status).toBe(404);
    spy.mockRestore();
  });
});
