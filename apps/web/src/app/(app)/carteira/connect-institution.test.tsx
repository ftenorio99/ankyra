// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { ConnectionDto } from "../../../server/contracts/open-finance";
import { ConnectInstitution, isSyncStale } from "./connect-institution";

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
    ...overrides,
  };
}

afterEach(() => {
  cleanup();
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
