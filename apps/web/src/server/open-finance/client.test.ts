import { describe, expect, it, vi } from "vitest";
import {
  PluggyApiError,
  PluggyClient,
  PluggyResponseError,
  REQUESTED_PRODUCTS,
} from "./client";
import type { PluggyConfig } from "./config";

const config: PluggyConfig = {
  environment: "sandbox",
  apiBaseUrl: "https://api.pluggy.ai",
  clientId: "client",
  clientSecret: "secret",
};

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

type FetchCall = { url: string; init?: RequestInit };

describe("PluggyClient", () => {
  it("autentica e lista investimentos paginados por page/totalPages (CA13)", async () => {
    const calls: FetchCall[] = [];
    const fetchImpl = vi.fn(
      async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        calls.push({ url, init });
        if (url.endsWith("/auth")) return jsonResponse({ apiKey: "key" });
        if (url.includes("/investments")) {
          return url.includes("page=1")
            ? jsonResponse({ results: [{ id: "a" }], total: 2, totalPages: 2 })
            : jsonResponse({ results: [{ id: "b" }], total: 2, totalPages: 2 });
        }
        return jsonResponse({}, 404);
      },
    );
    const client = new PluggyClient(
      config,
      fetchImpl as unknown as typeof fetch,
      () => 0,
    );
    const page1 = await client.listInvestments("item", 1);
    const page2 = await client.listInvestments("item", 2);
    expect(page1.totalPages).toBe(2);
    expect(page1.results).toEqual([{ id: "a" }]);
    expect(page2.results).toEqual([{ id: "b" }]);
    // A API key fica no cabeçalho, nunca clientId/clientSecret na URL.
    expect(calls.some((c) => c.url.includes("clientId"))).toBe(false);
  });

  it("emite Connect Token com clientUserId e itemId (CA3)", async () => {
    let tokenBody: unknown;
    const fetchImpl = vi.fn(
      async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url.endsWith("/auth")) return jsonResponse({ apiKey: "key" });
        if (url.endsWith("/connect_token")) {
          tokenBody = JSON.parse(String(init?.body));
          return jsonResponse({ accessToken: "token" });
        }
        return jsonResponse({}, 404);
      },
    );
    const client = new PluggyClient(
      config,
      fetchImpl as unknown as typeof fetch,
      () => 0,
    );
    const token = await client.createConnectToken({
      clientUserId: "user",
      itemId: "item-1",
    });
    expect(token).toBe("token");
    expect(tokenBody).toEqual({
      products: [...REQUESTED_PRODUCTS],
      itemId: "item-1",
      options: { clientUserId: "user" },
    });
  });

  it("erro HTTP vira PluggyApiError com o status", async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({}, 404));
    const client = new PluggyClient(
      config,
      fetchImpl as unknown as typeof fetch,
      () => 0,
    );
    await expect(client.getItem("item")).rejects.toMatchObject({
      name: "PluggyApiError",
      status: 404,
    });
    expect(PluggyApiError).toBeDefined();
  });

  it("resposta fora do esquema vira PluggyResponseError", async () => {
    const fetchImpl = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith("/auth")) return jsonResponse({ wrong: true });
      return jsonResponse({}, 404);
    });
    const client = new PluggyClient(
      config,
      fetchImpl as unknown as typeof fetch,
      () => 0,
    );
    await expect(client.getItem("item")).rejects.toBeInstanceOf(
      PluggyResponseError,
    );
  });

  it("página de investimentos sem metadados válidos vira PluggyResponseError", async () => {
    // `total` não inteiro e `page` ausente: o esquema recusa antes de paginar.
    const fetchImpl = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith("/auth")) return jsonResponse({ apiKey: "key" });
      return jsonResponse({ results: [], total: 2.5, totalPages: 1 });
    });
    const client = new PluggyClient(
      config,
      fetchImpl as unknown as typeof fetch,
      () => 0,
    );
    await expect(client.listInvestments("item", 1)).rejects.toBeInstanceOf(
      PluggyResponseError,
    );
  });

  it("SPEC-113 CA4: Connect Token sem itemId também pede REQUESTED_PRODUCTS", async () => {
    let tokenBody: unknown;
    const fetchImpl = vi.fn(
      async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url.endsWith("/auth")) return jsonResponse({ apiKey: "key" });
        tokenBody = JSON.parse(String(init?.body));
        return jsonResponse({ accessToken: "token" });
      },
    );
    const client = new PluggyClient(
      config,
      fetchImpl as unknown as typeof fetch,
      () => 0,
    );
    await client.createConnectToken({ clientUserId: "user" });
    expect(tokenBody).toEqual({
      products: [
        "INVESTMENTS",
        "ACCOUNTS",
        "CREDIT_CARDS",
        "TRANSACTIONS",
        "LOANS",
      ],
      options: { clientUserId: "user" },
    });
  });

  it("SPEC-113 CA4: listAccounts chama /accounts com itemId, page e pageSize e a API key", async () => {
    const calls: FetchCall[] = [];
    const fetchImpl = vi.fn(
      async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        calls.push({ url, init });
        if (url.endsWith("/auth")) return jsonResponse({ apiKey: "key" });
        return jsonResponse({
          page: 2,
          results: [{ id: "acc-1" }],
          total: 1,
          totalPages: 1,
        });
      },
    );
    const client = new PluggyClient(
      config,
      fetchImpl as unknown as typeof fetch,
      () => 0,
    );
    const page = await client.listAccounts("item-9", 2);
    expect(page).toEqual({
      results: [{ id: "acc-1" }],
      total: 1,
      totalPages: 1,
    });
    const call = calls.find((c) => c.url.includes("/accounts"));
    const url = new URL(call!.url);
    expect(url.pathname).toBe("/accounts");
    expect(url.searchParams.get("itemId")).toBe("item-9");
    expect(url.searchParams.get("page")).toBe("2");
    expect(url.searchParams.get("pageSize")).toBe("500");
    expect(call!.init?.method).toBe("GET");
    expect((call!.init?.headers as Record<string, string>)["X-API-KEY"]).toBe(
      "key",
    );
  });

  it("SPEC-113 CA4: listAccounts lança PluggyApiError com o status e sem dados", async () => {
    const fetchImpl = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith("/auth")) return jsonResponse({ apiKey: "key" });
      return jsonResponse({ results: [] }, 403);
    });
    const client = new PluggyClient(
      config,
      fetchImpl as unknown as typeof fetch,
      () => 0,
    );
    const error = await client.listAccounts("item", 1).catch((e) => e);
    expect(error).toBeInstanceOf(PluggyApiError);
    expect(error).toMatchObject({ status: 403, operation: "list accounts" });
  });

  it("SPEC-113 CA4: página de contas malformada vira PluggyResponseError", async () => {
    const fetchImpl = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith("/auth")) return jsonResponse({ apiKey: "key" });
      return jsonResponse({ results: "x", total: -1, totalPages: 1 });
    });
    const client = new PluggyClient(
      config,
      fetchImpl as unknown as typeof fetch,
      () => 0,
    );
    await expect(client.listAccounts("item", 1)).rejects.toBeInstanceOf(
      PluggyResponseError,
    );
  });

  it("SPEC-116 CA1: listLoans chama /loans com itemId, page e pageSize e a API key", async () => {
    const calls: FetchCall[] = [];
    const fetchImpl = vi.fn(
      async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        calls.push({ url, init });
        if (url.endsWith("/auth")) return jsonResponse({ apiKey: "key" });
        return jsonResponse({
          page: 3,
          results: [{ id: "loan-1" }],
          total: 1,
          totalPages: 1,
        });
      },
    );
    const client = new PluggyClient(
      config,
      fetchImpl as unknown as typeof fetch,
      () => 0,
    );
    const page = await client.listLoans("item-7", 3);
    expect(page).toEqual({
      results: [{ id: "loan-1" }],
      total: 1,
      totalPages: 1,
    });
    const call = calls.find((c) => c.url.includes("/loans"));
    const url = new URL(call!.url);
    expect(url.pathname).toBe("/loans");
    expect(url.searchParams.get("itemId")).toBe("item-7");
    expect(url.searchParams.get("page")).toBe("3");
    expect(url.searchParams.get("pageSize")).toBe("500");
    expect(call!.init?.method).toBe("GET");
    expect((call!.init?.headers as Record<string, string>)["X-API-KEY"]).toBe(
      "key",
    );
  });

  it("SPEC-116 CA1: listLoans lança PluggyApiError com a operação e o status", async () => {
    const fetchImpl = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith("/auth")) return jsonResponse({ apiKey: "key" });
      return jsonResponse({ results: [] }, 500);
    });
    const client = new PluggyClient(
      config,
      fetchImpl as unknown as typeof fetch,
      () => 0,
    );
    const error = await client.listLoans("item", 1).catch((e) => e);
    expect(error).toBeInstanceOf(PluggyApiError);
    expect(error).toMatchObject({ status: 500, operation: "list loans" });
  });

  it("SPEC-116 CA1: página de empréstimos malformada vira PluggyResponseError", async () => {
    const fetchImpl = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith("/auth")) return jsonResponse({ apiKey: "key" });
      return jsonResponse({
        results: [{ id: "x" }],
        total: 1.5,
        totalPages: 1,
      });
    });
    const client = new PluggyClient(
      config,
      fetchImpl as unknown as typeof fetch,
      () => 0,
    );
    const error = await client.listLoans("item", 1).catch((e) => e);
    expect(error).toBeInstanceOf(PluggyResponseError);
    expect(error).toMatchObject({ operation: "list loans" });
  });

  describe("listTransactions (SPEC-117 CA4)", () => {
    function clientWith(
      respond: (url: URL) => Response,
      calls: FetchCall[] = [],
    ) {
      const fetchImpl = vi.fn(
        async (input: RequestInfo | URL, init?: RequestInit) => {
          const url = String(input);
          calls.push({ url, init });
          if (url.endsWith("/auth")) return jsonResponse({ apiKey: "key" });
          return respond(new URL(url));
        },
      );
      return new PluggyClient(
        config,
        fetchImpl as unknown as typeof fetch,
        () => 0,
      );
    }

    it("chama /v2/transactions com accountId, dateFrom, dateTo e a API key e extrai o cursor de next", async () => {
      const calls: FetchCall[] = [];
      const client = clientWith(
        () =>
          jsonResponse({
            results: [{ id: "tx-1" }],
            next: "?accountId=acc-1&dateFrom=2026-10-31&after=cursor%2B2",
          }),
        calls,
      );
      const page = await client.listTransactions("acc-1", {
        dateFrom: "2026-10-31",
        dateTo: "2027-01-01",
      });
      expect(page).toEqual({ results: [{ id: "tx-1" }], after: "cursor+2" });
      const call = calls.find((c) => c.url.includes("/transactions"));
      const url = new URL(call!.url);
      expect(url.pathname).toBe("/v2/transactions");
      expect(url.searchParams.get("accountId")).toBe("acc-1");
      expect(url.searchParams.get("dateFrom")).toBe("2026-10-31");
      expect(url.searchParams.get("dateTo")).toBe("2027-01-01");
      expect(url.searchParams.has("after")).toBe(false);
      expect(url.searchParams.has("page")).toBe(false);
      expect(call!.init?.method).toBe("GET");
      expect((call!.init?.headers as Record<string, string>)["X-API-KEY"]).toBe(
        "key",
      );
    });

    it("extrai o after do next no formato real (query string relativa com cursor codificado) e não manda parâmetros fora da lista", async () => {
      // Formato observado no Cata-Centavo e na documentação: `next` começa com
      // "?", não tem host nem caminho e traz só accountId e o cursor.
      const accountId = "562b795d-1653-429f-be86-74ead9502813";
      const cursor = "eyJpZCI6IjEyMyIsImRhdGUiOiIyMDI2LTEyLTA1In0=/+";
      const calls: FetchCall[] = [];
      let hop = 0;
      const client = clientWith(() => {
        hop += 1;
        return jsonResponse({
          results: [{ id: `tx-${hop}` }],
          next:
            hop === 1
              ? `?accountId=${accountId}&after=${encodeURIComponent(cursor)}`
              : null,
        });
      }, calls);
      const query = { dateFrom: "2026-10-31", dateTo: "2027-01-01" };
      const first = await client.listTransactions(accountId, query);
      expect(first.after).toBe(cursor);
      const second = await client.listTransactions(accountId, {
        ...query,
        after: first.after,
      });
      expect(second).toEqual({ results: [{ id: "tx-2" }], after: null });

      const urls = calls
        .filter((c) => c.url.includes("/transactions"))
        .map((c) => new URL(c.url));
      expect(urls).toHaveLength(2);
      for (const url of urls) {
        expect(url.pathname).toBe("/v2/transactions");
        // Só os parâmetros documentados: a API recusa os outros com 400
        // (`pageSize`, `page`, `from`, `to`...).
        for (const key of url.searchParams.keys()) {
          expect(["accountId", "dateFrom", "dateTo", "after"]).toContain(key);
        }
      }
      expect(urls[1]!.searchParams.get("after")).toBe(cursor);
      expect(urls[1]!.searchParams.get("accountId")).toBe(accountId);
    });

    it("aceita next também como URL completa e recusa next sem cursor", async () => {
      const client = clientWith(() =>
        jsonResponse({
          results: [],
          next: "https://api.example.test/v2/transactions?accountId=a&after=c1",
        }),
      );
      expect(
        (await client.listTransactions("a", { dateFrom: "x", dateTo: "y" }))
          .after,
      ).toBe("c1");
    });

    it("manda o cursor em after e devolve after nulo quando next é nulo", async () => {
      const calls: FetchCall[] = [];
      const client = clientWith(
        () => jsonResponse({ results: [], next: null }),
        calls,
      );
      const page = await client.listTransactions("acc-1", {
        dateFrom: "2026-10-31",
        dateTo: "2027-01-01",
        after: "abc&x=1",
      });
      expect(page).toEqual({ results: [], after: null });
      const url = new URL(calls.at(-1)!.url);
      expect(url.searchParams.get("after")).toBe("abc&x=1");
      expect(url.searchParams.has("x")).toBe(false);
    });

    it("next sem after vira PluggyResponseError", async () => {
      const client = clientWith(() =>
        jsonResponse({ results: [], next: "?accountId=acc-1" }),
      );
      const error = await client
        .listTransactions("acc-1", { dateFrom: "a", dateTo: "b" })
        .catch((e) => e);
      expect(error).toBeInstanceOf(PluggyResponseError);
      expect(error).toMatchObject({ operation: "list transactions" });
    });

    it("resposta malformada vira PluggyResponseError sem dado da transação", async () => {
      const client = clientWith(() =>
        jsonResponse({
          results: [{ id: "tx-1", description: "SEGREDO-DESCRICAO" }],
          total: 1,
        }),
      );
      const error = await client
        .listTransactions("acc-secreta", { dateFrom: "a", dateTo: "b" })
        .catch((e) => e);
      expect(error).toBeInstanceOf(PluggyResponseError);
      expect(String(error.message)).not.toMatch(/SEGREDO|acc-secreta|tx-1/);
    });

    it("erro HTTP vira PluggyApiError com operação e status, sem o accountId", async () => {
      const client = clientWith(() =>
        jsonResponse({ message: "SEGREDO-DESCRICAO" }, 429),
      );
      const error = await client
        .listTransactions("acc-secreta", { dateFrom: "a", dateTo: "b" })
        .catch((e) => e);
      expect(error).toBeInstanceOf(PluggyApiError);
      expect(error).toMatchObject({
        status: 429,
        operation: "list transactions",
      });
      expect(String(error.message)).not.toMatch(/SEGREDO|acc-secreta/);
    });
  });

  it("SPEC-115: listBills chama /bills com accountId, page e pageSize e valida a fatura", async () => {
    const calls: FetchCall[] = [];
    const bill = {
      id: "bill-1",
      dueDate: "2026-12-20T00:00:00.000Z",
      billClosingDate: "2026-12-10T00:00:00.000Z",
      totalAmount: 604.2444,
      totalAmountCurrencyCode: "BRL",
      minimumPaymentAmount: 120,
      payments: [{ amount: 10, paymentDate: "2026-12-12", valueType: "X" }],
    };
    const fetchImpl = vi.fn(
      async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        calls.push({ url, init });
        if (url.endsWith("/auth")) return jsonResponse({ apiKey: "key" });
        return jsonResponse({
          page: 1,
          results: [bill],
          total: 1,
          totalPages: 1,
        });
      },
    );
    const client = new PluggyClient(
      config,
      fetchImpl as unknown as typeof fetch,
      () => 0,
    );
    const page = await client.listBills("card-1");
    expect(page).toEqual({ results: [bill], total: 1, totalPages: 1 });
    const call = calls.find((c) => c.url.includes("/bills"));
    const url = new URL(call!.url);
    expect(url.pathname).toBe("/bills");
    expect(url.searchParams.get("accountId")).toBe("card-1");
    expect(url.searchParams.get("page")).toBe("1");
    expect(url.searchParams.get("pageSize")).toBe("500");
    expect(call!.init?.method).toBe("GET");
  });

  it("SPEC-115: fatura sem vencimento ou com valor não numérico vira PluggyResponseError", async () => {
    for (const bad of [
      { id: "b", totalAmount: 1 },
      { id: "b", dueDate: "2026-12-20", totalAmount: "1" },
      { id: "b", dueDate: "2026-12-20", payments: [{ amount: "x" }] },
    ]) {
      const fetchImpl = vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.endsWith("/auth")) return jsonResponse({ apiKey: "key" });
        return jsonResponse({ results: [bad], total: 1, totalPages: 1 });
      });
      const client = new PluggyClient(
        config,
        fetchImpl as unknown as typeof fetch,
        () => 0,
      );
      await expect(client.listBills("card")).rejects.toBeInstanceOf(
        PluggyResponseError,
      );
    }
  });

  it("SPEC-115: listBills lança PluggyApiError com o status", async () => {
    const fetchImpl = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith("/auth")) return jsonResponse({ apiKey: "key" });
      return jsonResponse({}, 429);
    });
    const client = new PluggyClient(
      config,
      fetchImpl as unknown as typeof fetch,
      () => 0,
    );
    await expect(client.listBills("card")).rejects.toMatchObject({
      status: 429,
      operation: "list bills",
    });
  });
});
