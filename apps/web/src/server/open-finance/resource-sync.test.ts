import { describe, expect, it, vi } from "vitest";
import { PluggyApiError } from "./client";
import {
  collectResource,
  detailCollected,
  fetchAllPages,
  IGNORED_RECORD,
  IncompletePagesError,
  RESOURCE_DETAIL_KEY,
  RESOURCE_PRODUCT,
  itemNotReady,
  productAuthorization,
  productCollected,
  productSyncedAt,
  type CollectResourceInput,
} from "./resource-sync";

vi.mock("./resource-repository", () => ({
  recordResourceStatus: vi.fn(async () => undefined),
}));

const { recordResourceStatus } = await import("./resource-repository");

describe("regras por produto (SPEC-113)", () => {
  it("CA8: productAuthorization lê item.products", () => {
    expect(productAuthorization({ products: ["ACCOUNTS"] }, "accounts")).toBe(
      "authorized",
    );
    expect(
      productAuthorization({ products: ["INVESTMENTS"] }, "accounts"),
    ).toBe("not_authorized");
    expect(productAuthorization({ products: [] }, "accounts")).toBe(
      "not_authorized",
    );
    expect(productAuthorization({}, "accounts")).toBe("unknown");
    expect(productAuthorization({ products: null }, "accounts")).toBe(
      "unknown",
    );
  });

  it("productCollected generaliza a regra dos investimentos", () => {
    expect(
      productCollected(
        { status: "UPDATED", executionStatus: "SUCCESS" },
        "accounts",
      ),
    ).toBe(true);
    expect(
      productCollected(
        {
          status: "UPDATED",
          executionStatus: "PARTIAL_SUCCESS",
          statusDetail: { accounts: { isUpdated: true } },
        },
        "accounts",
      ),
    ).toBe(true);
    expect(
      productCollected(
        {
          status: "UPDATED",
          executionStatus: "PARTIAL_SUCCESS",
          statusDetail: { accounts: { isUpdated: false } },
        },
        "accounts",
      ),
    ).toBe(false);
    expect(
      productCollected(
        { status: "UPDATED", executionStatus: "PARTIAL_SUCCESS" },
        "accounts",
      ),
    ).toBe(false);
    expect(
      productCollected(
        { status: "UPDATED", executionStatus: "ERROR" },
        "accounts",
      ),
    ).toBe(false);
    expect(
      detailCollected(
        {
          status: "UPDATED",
          executionStatus: "PARTIAL_SUCCESS",
          statusDetail: { investments: { isUpdated: true } },
        },
        "investments",
      ),
    ).toBe(true);
  });

  it("productSyncedAt usa statusDetail e cai em item.lastUpdatedAt, nunca now()", () => {
    expect(
      productSyncedAt(
        {
          lastUpdatedAt: "2026-12-01T00:00:00Z",
          statusDetail: { accounts: { lastUpdatedAt: "2026-12-02T00:00:00Z" } },
        },
        "accounts",
      )?.toISOString(),
    ).toBe("2026-12-02T00:00:00.000Z");
    expect(
      productSyncedAt(
        { lastUpdatedAt: "2026-12-01T00:00:00Z" },
        "accounts",
      )?.toISOString(),
    ).toBe("2026-12-01T00:00:00.000Z");
    expect(productSyncedAt({}, "accounts")).toBeNull();
    expect(productSyncedAt({ lastUpdatedAt: "x" }, "accounts")).toBeNull();
  });

  it("CA10: itemNotReady reconhece pendência e erro do item", () => {
    for (const status of [
      "UPDATING",
      "WAITING_USER_INPUT",
      "WAITING_USER_ACTION",
      "LOGIN_ERROR",
      "OUTDATED",
    ]) {
      expect(itemNotReady({ status })).toBe(true);
    }
    expect(
      itemNotReady({
        status: "UPDATED",
        executionStatus: "USER_AUTHORIZATION_PENDING",
      }),
    ).toBe(true);
    expect(
      itemNotReady({ status: "UPDATED", executionStatus: "SUCCESS" }),
    ).toBe(false);
  });
});

describe("fetchAllPages", () => {
  it("junta todas as páginas", async () => {
    const pages = vi.fn(async (page: number) => ({
      results: [{ id: `r${page}` }],
      total: 3,
      totalPages: 3,
    }));
    expect(await fetchAllPages(pages)).toEqual([
      { id: "r1" },
      { id: "r2" },
      { id: "r3" },
    ]);
  });

  it.each([
    [
      "total divergente do recebido",
      [{ results: [{ id: "a" }], total: 2, totalPages: 1 }],
    ],
    ["total negativo", [{ results: [], total: -1, totalPages: 1 }]],
    ["totalPages fracionário", [{ results: [], total: 0, totalPages: 1.5 }]],
    [
      "metadados divergentes entre páginas",
      [
        { results: [{ id: "a" }], total: 2, totalPages: 2 },
        { results: [{ id: "b" }], total: 3, totalPages: 2 },
      ],
    ],
    [
      "id duplicado",
      [
        { results: [{ id: "a" }], total: 2, totalPages: 2 },
        { results: [{ id: "a" }], total: 2, totalPages: 2 },
      ],
    ],
  ])("página incompleta: %s", async (_, pages) => {
    await expect(
      fetchAllPages(async (page) => pages[page - 1]!),
    ).rejects.toBeInstanceOf(IncompletePagesError);
  });
});

describe("collectResource (SPEC-113)", () => {
  const READY = {
    status: "UPDATED",
    executionStatus: "SUCCESS",
    lastUpdatedAt: "2026-12-10T10:00:00Z",
  };

  function run(overrides: Partial<CollectResourceInput<string>> = {}) {
    const save = vi.fn(async (values: string[]) => ({
      status: "ok" as const,
      count: values.length,
    }));
    const fetchPage = vi.fn(async () => ({
      results: [{ id: "a" }, { id: "b" }],
      total: 2,
      totalPages: 1,
    }));
    const input: CollectResourceInput<string> = {
      db: {} as never,
      item: READY,
      itemId: "item",
      connectionId: "conn",
      resource: "accounts",
      fetchPage,
      normalize: (record) => String(record.id),
      save,
      ...overrides,
    };
    return { input, save, fetchPage };
  }

  it("coleta, normaliza e grava com a data da origem", async () => {
    const { input, save } = run();
    expect(await collectResource(input)).toEqual({ status: "ok", count: 2 });
    expect(save).toHaveBeenCalledWith(
      ["a", "b"],
      new Date("2026-12-10T10:00:00Z"),
    );
  });

  it("CA10: item pendente é skipped sem buscar nem gravar estado", async () => {
    vi.mocked(recordResourceStatus).mockClear();
    const { input, fetchPage } = run({ item: { status: "UPDATING" } });
    expect(await collectResource(input)).toEqual({ status: "skipped" });
    expect(fetchPage).not.toHaveBeenCalled();
    expect(recordResourceStatus).not.toHaveBeenCalled();
  });

  it("CA8: produto não autorizado não busca e grava not_authorized", async () => {
    vi.mocked(recordResourceStatus).mockClear();
    const { input, fetchPage } = run({
      item: { ...READY, products: ["INVESTMENTS"] },
    });
    expect(await collectResource(input)).toEqual({ status: "not_authorized" });
    expect(fetchPage).not.toHaveBeenCalled();
    expect(recordResourceStatus).toHaveBeenCalledWith(
      {},
      expect.objectContaining({
        status: "not_authorized",
        resource: "accounts",
        observedAt: new Date("2026-12-10T10:00:00Z"),
      }),
    );
  });

  it("CA8: 403 dá not_authorized", async () => {
    const { input } = run({
      fetchPage: async () => {
        throw new PluggyApiError("list accounts", 403);
      },
    });
    expect(await collectResource(input)).toEqual({ status: "not_authorized" });
  });

  it("CA11: 429 dá failed com rateLimited", async () => {
    const { input } = run({
      fetchPage: async () => {
        throw new PluggyApiError("list accounts", 429);
      },
    });
    expect(await collectResource(input)).toEqual({
      status: "failed",
      rateLimited: true,
    });
  });

  it.each([
    [
      "erro da API",
      {
        fetchPage: async () => {
          throw new PluggyApiError("list accounts", 500);
        },
      },
    ],
    ["registro rejeitado", { normalize: () => null }],
    [
      "normalização que lança",
      {
        normalize: () => {
          throw new Error("x");
        },
      },
    ],
    [
      "falta de data da origem",
      { item: { ...READY, lastUpdatedAt: undefined } },
    ],
    [
      "falha ao gravar",
      {
        save: async () => {
          throw new Error("db");
        },
      },
    ],
    [
      "produto não coletado",
      { item: { ...READY, executionStatus: "PARTIAL_SUCCESS" } },
    ],
  ] as Array<[string, Partial<CollectResourceInput<string>>]>)(
    "CA7: %s dá failed sem lançar e grava o estado",
    async (_, overrides) => {
      vi.mocked(recordResourceStatus).mockClear();
      const { input } = run(overrides);
      expect(await collectResource(input)).toEqual({ status: "failed" });
      expect(recordResourceStatus).toHaveBeenCalledWith(
        {},
        expect.objectContaining({ status: "failed" }),
      );
    },
  );

  it("CA7: falha ao gravar o estado também não lança", async () => {
    vi.mocked(recordResourceStatus).mockRejectedValueOnce(new Error("db"));
    const { input } = run({ normalize: () => null });
    expect(await collectResource(input)).toEqual({ status: "failed" });
  });
});

describe("recurso loans (SPEC-116)", () => {
  const ITEM = {
    status: "UPDATED",
    executionStatus: "PARTIAL_SUCCESS",
    lastUpdatedAt: "2026-12-10T10:00:00Z",
    products: ["INVESTMENTS", "LOANS"],
    statusDetail: {
      loans: { isUpdated: true, lastUpdatedAt: "2026-12-09T08:00:00Z" },
      accounts: { isUpdated: false },
    },
  };

  it("CA9: produto LOANS e chave loans do statusDetail", () => {
    expect(RESOURCE_PRODUCT.loans).toBe("LOANS");
    expect(RESOURCE_DETAIL_KEY.loans).toBe("loans");
    expect(productAuthorization(ITEM, "loans")).toBe("authorized");
    expect(productAuthorization({ products: ["ACCOUNTS"] }, "loans")).toBe(
      "not_authorized",
    );
  });

  it("CA8: PARTIAL_SUCCESS vale por produto e a data vem de statusDetail.loans", () => {
    expect(productCollected(ITEM, "loans")).toBe(true);
    expect(productCollected(ITEM, "accounts")).toBe(false);
    expect(
      productCollected(
        { ...ITEM, statusDetail: { loans: { isUpdated: false } } },
        "loans",
      ),
    ).toBe(false);
    expect(productSyncedAt(ITEM, "loans")).toEqual(
      new Date("2026-12-09T08:00:00Z"),
    );
  });

  it("CA3: registro ignorado não é gravado nem conta como rejeitado", async () => {
    const save = vi.fn(async (values: string[]) => ({
      status: "ok" as const,
      count: values.length,
    }));
    const outcome = await collectResource<string>({
      db: {} as never,
      item: ITEM,
      itemId: "item",
      connectionId: "conn",
      resource: "loans",
      fetchPage: async () => ({
        results: [{ id: "a" }, { id: "overdraft" }],
        total: 2,
        totalPages: 1,
      }),
      normalize: (record) =>
        record.id === "overdraft" ? IGNORED_RECORD : String(record.id),
      save,
    });
    expect(outcome).toEqual({ status: "ok", count: 1 });
    expect(save).toHaveBeenCalledWith(["a"], new Date("2026-12-09T08:00:00Z"));
  });
});
