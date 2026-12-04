import { describe, expect, it, vi } from "vitest";
import { PluggyApiError, PluggyClient, PluggyResponseError } from "./client";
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
});
