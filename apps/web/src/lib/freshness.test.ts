import { describe, expect, it } from "vitest";
import { isSyncStale } from "./freshness";

describe("isSyncStale (SPEC-118)", () => {
  it("RN-14: limite inclusivo de 7 dias; sem data ou inválida não é antigo", () => {
    const now = new Date("2026-12-09T12:00:00.000Z");
    expect(isSyncStale("2026-12-02T12:00:00.000Z", now)).toBe(false);
    expect(isSyncStale("2026-12-02T11:59:59.000Z", now)).toBe(true);
    expect(isSyncStale(null, now)).toBe(false);
    expect(isSyncStale("x", now)).toBe(false);
  });
});
