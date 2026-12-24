// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ConnectionDto } from "../../../server/contracts/open-finance";
import {
  ConnectInstitution,
  accountsStatusLabel,
  creditCardsStatusLabel,
  loansStatusLabel,
  transactionsStatusLabel,
} from "./connect-institution";
import { isSyncStale } from "../../../lib/freshness";

function conn(overrides: Partial<ConnectionDto> = {}): ConnectionDto {
  return {
    id: "c1",
    itemId: "11111111-1111-4111-8111-111111111111",
    connectorName: "Itaú",
    status: "UPDATED",
    executionStatus: "SUCCESS",
    imported: true,
    lastAcquired: true,
    lastRejected: 0,
    lastSyncedAt: "2026-12-08T12:00:00.000Z",
    accountsStatus: null,
    accountsSyncedAt: null,
    creditCardsStatus: null,
    creditCardsSyncedAt: null,
    loansStatus: null,
    loansSyncedAt: null,
    transactionsStatus: null,
    transactionsSyncedAt: null,
    ...overrides,
  };
}

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("frescor em ConnectInstitution (SPEC-85 CA7)", () => {
  it("isSyncStale usa limite inclusivo de 7 dias", () => {
    const now = new Date("2026-12-09T12:00:00.000Z");
    // Exatamente 7 dias atrás: ainda atualizada.
    expect(isSyncStale("2026-12-02T12:00:00.000Z", now)).toBe(false);
    // 7 dias + 1 segundo atrás: desatualizada.
    expect(isSyncStale("2026-12-02T11:59:59.000Z", now)).toBe(true);
    expect(isSyncStale(null, now)).toBe(false);
  });

  it("exibe aviso de desatualização quando passa de 7 dias e oculta quando recente", () => {
    const now = Date.now();
    const recent = new Date(now - 1 * 24 * 60 * 60 * 1000).toISOString();
    const stale = new Date(now - 10 * 24 * 60 * 60 * 1000).toISOString();

    render(
      <ConnectInstitution
        initialConnections={[conn({ lastSyncedAt: recent })]}
        environment="sandbox"
      />,
    );
    expect(screen.getByText(/Última sincronização:/)).toBeInTheDocument();
    expect(screen.queryByText(/Sincronização desatualizada/)).toBeNull();

    cleanup();
    render(
      <ConnectInstitution
        initialConnections={[conn({ lastSyncedAt: stale })]}
        environment="sandbox"
      />,
    );
    expect(
      screen.getByText(/Sincronização desatualizada \(há mais de 7 dias\)\./),
    ).toBeInTheDocument();
  });
});

describe("estado das contas (SPEC-113 CA15)", () => {
  it("rótulos de cada estado das contas", () => {
    expect(accountsStatusLabel("not_authorized")).toBe(
      "precisa autorizar contas",
    );
    expect(accountsStatusLabel("failed")).toBe(
      "contas não atualizadas na última tentativa",
    );
    expect(accountsStatusLabel("ok")).toBeNull();
    expect(accountsStatusLabel(null)).toBeNull();
  });

  it("texto da seção cita o saldo das contas", () => {
    render(
      <ConnectInstitution initialConnections={[]} environment="sandbox" />,
    );
    expect(
      screen.getByText(
        "Conecte uma instituição para trazer as posições e o saldo das contas automaticamente.",
      ),
    ).toBeInTheDocument();
  });

  it("com conexão ativa não repete o convite e oferece conectar outra (CA2)", () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        Response.json({ connections: [conn({ connectorName: "Itaú" })] }),
      ),
    );
    render(
      <ConnectInstitution
        initialConnections={[conn({ connectorName: "Itaú" })]}
        environment="sandbox"
      />,
    );
    expect(
      screen.queryByText(/Conecte uma instituição/),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Conectar outra instituição" }),
    ).toBeInTheDocument();
    expect(screen.getByText(/Itaú/)).toBeInTheDocument();
  });

  it("se a lista atualizada vier vazia, o convite volta (CA2)", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Response.json({ connections: [] })),
    );
    render(
      <ConnectInstitution
        initialConnections={[conn({ connectorName: "Itaú" })]}
        environment="sandbox"
      />,
    );
    expect(
      await screen.findByText(/Conecte uma instituição/),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Conectar instituição" }),
    ).toBeInTheDocument();
  });

  it("CA15: not_authorized mostra o estado, Sincronizar novamente e Reautorizar, que pede o token com o itemId e abre o widget", async () => {
    vi.stubEnv("NEXT_PUBLIC_FAKE_CONNECT", "1");
    const calls: Array<{ url: string; body: unknown }> = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        calls.push({
          url,
          body: init?.body ? JSON.parse(String(init.body)) : undefined,
        });
        if (url === "/api/open-finance/token") {
          return new Response(JSON.stringify({ connectToken: "tok" }), {
            status: 200,
          });
        }
        return new Response(
          JSON.stringify({
            connections: [conn({ accountsStatus: "not_authorized" })],
          }),
          { status: 200 },
        );
      }),
    );
    const connection = conn({ accountsStatus: "not_authorized" });
    render(
      <ConnectInstitution
        initialConnections={[connection]}
        environment="sandbox"
      />,
    );
    expect(screen.getByText(/precisa autorizar contas/)).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Sincronizar novamente" }),
    ).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Reautorizar" }));
    await waitFor(() =>
      expect(screen.getByTestId("fake-connect")).toBeInTheDocument(),
    );
    expect(calls).toContainEqual({
      url: "/api/open-finance/token",
      body: { itemId: connection.itemId },
    });
  });

  it("CA15: failed mostra o estado sem botão novo; ok não acrescenta nada", () => {
    render(
      <ConnectInstitution
        initialConnections={[
          conn({ id: "a", accountsStatus: "failed" }),
          conn({ id: "b", accountsStatus: "ok", connectorName: "Nubank" }),
        ]}
        environment="sandbox"
      />,
    );
    expect(
      screen.getByText(/contas não atualizadas na última tentativa/),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Reautorizar" })).toBeNull();
    expect(screen.queryByText(/precisa autorizar contas/)).toBeNull();
  });
});

describe("estado dos cartões (SPEC-115 CA14)", () => {
  it("rótulos de cada estado dos cartões", () => {
    expect(creditCardsStatusLabel("not_authorized")).toBe(
      "precisa autorizar cartões",
    );
    expect(creditCardsStatusLabel("failed")).toBe(
      "cartões não atualizados na última tentativa",
    );
    expect(creditCardsStatusLabel("ok")).toBeNull();
    expect(creditCardsStatusLabel(null)).toBeNull();
  });

  it("CA14: precisa autorizar cartões mostra um Reautorizar que pede o token com o itemId", async () => {
    vi.stubEnv("NEXT_PUBLIC_FAKE_CONNECT", "1");
    const calls: Array<{ url: string; body: unknown }> = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        calls.push({
          url,
          body: init?.body ? JSON.parse(String(init.body)) : undefined,
        });
        if (url === "/api/open-finance/token") {
          return new Response(JSON.stringify({ connectToken: "tok" }), {
            status: 200,
          });
        }
        return new Response(
          JSON.stringify({
            connections: [
              conn({
                accountsStatus: "ok",
                creditCardsStatus: "not_authorized",
              }),
            ],
          }),
          { status: 200 },
        );
      }),
    );
    const connection = conn({
      accountsStatus: "ok",
      creditCardsStatus: "not_authorized",
    });
    render(
      <ConnectInstitution
        initialConnections={[connection]}
        environment="sandbox"
      />,
    );
    expect(screen.getByText(/precisa autorizar cartões/)).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Reautorizar" })).toHaveLength(
      1,
    );
    await userEvent.click(screen.getByRole("button", { name: "Reautorizar" }));
    await waitFor(() =>
      expect(screen.getByTestId("fake-connect")).toBeInTheDocument(),
    );
    expect(calls).toContainEqual({
      url: "/api/open-finance/token",
      body: { itemId: connection.itemId },
    });
  });

  it("CA14: contas e cartões sem autorização juntam os estados com um só Reautorizar", () => {
    render(
      <ConnectInstitution
        initialConnections={[
          conn({
            accountsStatus: "not_authorized",
            creditCardsStatus: "not_authorized",
          }),
        ]}
        environment="sandbox"
      />,
    );
    expect(
      screen.getByText(/precisa autorizar contas · precisa autorizar cartões/),
    ).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Reautorizar" })).toHaveLength(
      1,
    );
  });

  it("CA14: cartões em falha mostram o estado sem botão novo; ok não acrescenta nada", () => {
    render(
      <ConnectInstitution
        initialConnections={[
          conn({ id: "a", creditCardsStatus: "failed" }),
          conn({ id: "b", creditCardsStatus: "ok", connectorName: "Nubank" }),
        ]}
        environment="sandbox"
      />,
    );
    expect(
      screen.getAllByText(/cartões não atualizados na última tentativa/),
    ).toHaveLength(1);
    expect(screen.queryByRole("button", { name: "Reautorizar" })).toBeNull();
    expect(screen.queryByText(/precisa autorizar cartões/)).toBeNull();
  });
});

describe("estado dos empréstimos (SPEC-116 CA9)", () => {
  it("rótulos de cada estado dos empréstimos", () => {
    expect(loansStatusLabel("not_authorized")).toBe(
      "precisa autorizar empréstimos",
    );
    expect(loansStatusLabel("failed")).toBe(
      "empréstimos não atualizados na última tentativa",
    );
    expect(loansStatusLabel("ok")).toBeNull();
    expect(loansStatusLabel(null)).toBeNull();
  });

  it("CA9: precisa autorizar empréstimos mostra Reautorizar e mantém Sincronizar novamente", async () => {
    vi.stubEnv("NEXT_PUBLIC_FAKE_CONNECT", "1");
    const calls: Array<{ url: string; body: unknown }> = [];
    const connection = conn({
      accountsStatus: "ok",
      creditCardsStatus: "ok",
      loansStatus: "not_authorized",
    });
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        calls.push({
          url,
          body: init?.body ? JSON.parse(String(init.body)) : undefined,
        });
        if (url === "/api/open-finance/token") {
          return new Response(JSON.stringify({ connectToken: "tok" }), {
            status: 200,
          });
        }
        return new Response(JSON.stringify({ connections: [connection] }), {
          status: 200,
        });
      }),
    );
    render(
      <ConnectInstitution
        initialConnections={[connection]}
        environment="sandbox"
      />,
    );
    expect(
      screen.getByText(/precisa autorizar empréstimos/),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Sincronizar novamente/ }),
    ).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Reautorizar" })).toHaveLength(
      1,
    );
    await userEvent.click(screen.getByRole("button", { name: "Reautorizar" }));
    await waitFor(() =>
      expect(screen.getByTestId("fake-connect")).toBeInTheDocument(),
    );
    expect(calls).toContainEqual({
      url: "/api/open-finance/token",
      body: { itemId: connection.itemId },
    });
  });

  it("CA9: contas e empréstimos sem autorização juntam os estados com um só Reautorizar", () => {
    render(
      <ConnectInstitution
        initialConnections={[
          conn({
            accountsStatus: "not_authorized",
            loansStatus: "not_authorized",
          }),
        ]}
        environment="sandbox"
      />,
    );
    expect(
      screen.getByText(
        /precisa autorizar contas · precisa autorizar empréstimos/,
      ),
    ).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Reautorizar" })).toHaveLength(
      1,
    );
  });

  it("CA9: empréstimos em falha mostram o estado sem botão novo; ok não acrescenta nada", () => {
    render(
      <ConnectInstitution
        initialConnections={[
          conn({ id: "a", loansStatus: "failed" }),
          conn({ id: "b", loansStatus: "ok", connectorName: "Nubank" }),
        ]}
        environment="sandbox"
      />,
    );
    expect(
      screen.getAllByText(/empréstimos não atualizados na última tentativa/),
    ).toHaveLength(1);
    expect(screen.queryByRole("button", { name: "Reautorizar" })).toBeNull();
    expect(screen.queryByText(/precisa autorizar empréstimos/)).toBeNull();
  });
});

describe("estado das transações (SPEC-118 CA16)", () => {
  it("CA16: rótulos das transações por estado; ok e nulo não acrescentam nada", () => {
    expect(transactionsStatusLabel("not_authorized")).toBe(
      "precisa autorizar transações",
    );
    expect(transactionsStatusLabel("failed")).toBe(
      "transações não atualizadas na última tentativa",
    );
    expect(transactionsStatusLabel("ok")).toBeNull();
    expect(transactionsStatusLabel(null)).toBeNull();
  });

  it("CA16: transações e cartões sem autorização juntam os estados com um só Reautorizar", () => {
    render(
      <ConnectInstitution
        initialConnections={[
          conn({
            creditCardsStatus: "not_authorized",
            transactionsStatus: "not_authorized",
          }),
        ]}
        environment="sandbox"
      />,
    );
    expect(
      screen.getByText(
        /precisa autorizar cartões · precisa autorizar transações/,
      ),
    ).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Reautorizar" })).toHaveLength(
      1,
    );
  });

  it("CA16: transações em falha mostram o estado sem Reautorizar", () => {
    render(
      <ConnectInstitution
        initialConnections={[conn({ transactionsStatus: "failed" })]}
        environment="sandbox"
      />,
    );
    expect(
      screen.getByText(/transações não atualizadas na última tentativa/),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Reautorizar" })).toBeNull();
  });

  it("CA13: a seção Open Finance tem a âncora open-finance", () => {
    const { container } = render(
      <ConnectInstitution initialConnections={[]} environment="sandbox" />,
    );
    expect(container.querySelector("section#open-finance")).not.toBeNull();
  });
});
