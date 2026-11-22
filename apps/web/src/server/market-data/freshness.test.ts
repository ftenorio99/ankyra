import {
  AnbimaError,
  OlindaError,
  SgsError,
  YahooError,
} from "@ankyra/market-data";
import { describe, expect, it } from "vitest";
import { freshnessErrorCode } from "./freshness";

const window = { start: "2026-11-01", end: "2026-11-19" };

describe("freshnessErrorCode", () => {
  it("grava http com o status quando o erro traz o status", () => {
    const error = new SgsError({
      kind: "http",
      series: 432,
      window,
      status: 503,
    });
    expect(freshnessErrorCode(error)).toBe("http 503");
  });

  it("http sem status cai em unexpected, a única saída da tabela da spec", () => {
    const error = new SgsError({ kind: "http", series: 432, window });
    expect(freshnessErrorCode(error)).toBe("unexpected");
  });

  it("network, timeout e schema gravam o próprio tipo", () => {
    for (const kind of ["network", "timeout", "schema"] as const) {
      const error = new SgsError({ kind, series: 432, window });
      expect(freshnessErrorCode(error)).toBe(kind);
    }
  });

  it("qualquer outro erro grava unexpected", () => {
    expect(freshnessErrorCode(new Error("qualquer coisa"))).toBe("unexpected");
  });

  it("OlindaError: http com status, http sem status, network, timeout e schema", () => {
    expect(
      freshnessErrorCode(new OlindaError({ kind: "http", status: 503 })),
    ).toBe("http 503");
    expect(freshnessErrorCode(new OlindaError({ kind: "http" }))).toBe(
      "unexpected",
    );
    for (const kind of ["network", "timeout", "schema"] as const) {
      expect(freshnessErrorCode(new OlindaError({ kind }))).toBe(kind);
    }
  });
});

describe("freshnessErrorCode para as fontes de mercado (CA19)", () => {
  it("AnbimaError e YahooError seguem a mesma tabela do SGS", () => {
    expect(
      freshnessErrorCode(new AnbimaError({ kind: "http", status: 503 })),
    ).toBe("http 503");
    expect(freshnessErrorCode(new AnbimaError({ kind: "network" }))).toBe(
      "network",
    );
    expect(
      freshnessErrorCode(
        new AnbimaError({ kind: "schema", detail: "no-close" }),
      ),
    ).toBe("schema");
    expect(freshnessErrorCode(new YahooError({ kind: "timeout" }))).toBe(
      "timeout",
    );
    expect(freshnessErrorCode(new YahooError({ kind: "http" }))).toBe(
      "unexpected",
    );
  });
});
