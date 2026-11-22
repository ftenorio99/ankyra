import { timingSafeEqual } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { isAuthorizedJobRequest, readJobsSecret } from "./auth";

vi.mock("node:crypto", async (importOriginal) => {
  const actual = await importOriginal<typeof import("node:crypto")>();
  return { ...actual, timingSafeEqual: vi.fn(actual.timingSafeEqual) };
});

const SECRET = "s".repeat(32);

describe("readJobsSecret (CA2)", () => {
  it("devolve null sem a variável, com ela vazia ou com 31 caracteres", () => {
    expect(readJobsSecret({})).toBeNull();
    expect(readJobsSecret({ JOBS_SECRET: "" })).toBeNull();
    expect(readJobsSecret({ JOBS_SECRET: "s".repeat(31) })).toBeNull();
  });

  it("devolve o segredo com 32 caracteres ou mais", () => {
    expect(readJobsSecret({ JOBS_SECRET: SECRET })).toBe(SECRET);
    expect(readJobsSecret({ JOBS_SECRET: `${SECRET}xyz` })).toBe(
      `${SECRET}xyz`,
    );
  });
});

describe("isAuthorizedJobRequest (CA4)", () => {
  it("aceita só Bearer com o segredo exato", () => {
    expect(isAuthorizedJobRequest(`Bearer ${SECRET}`, SECRET)).toBe(true);
  });

  it("recusa sem cabeçalho, outro esquema, sem valor ou com valor diferente", () => {
    for (const header of [
      null,
      "",
      `Basic ${SECRET}`,
      SECRET,
      "Bearer ",
      "Bearer",
      `bearer ${SECRET}`,
      `Bearer ${SECRET}x`,
      `Bearer ${"t".repeat(32)}`,
    ]) {
      expect(isAuthorizedJobRequest(header, SECRET)).toBe(false);
    }
  });

  it("compara os resumos SHA-256 (32 bytes) com timingSafeEqual", () => {
    const spy = vi.mocked(timingSafeEqual);
    spy.mockClear();
    isAuthorizedJobRequest("Bearer x", SECRET);
    expect(spy).toHaveBeenCalledTimes(1);
    const [received, expected] = spy.mock.calls[0] as [Buffer, Buffer];
    expect(received.length).toBe(32);
    expect(expected.length).toBe(32);
  });

  it("não lança com valores de tamanho diferente do segredo", () => {
    expect(() => isAuthorizedJobRequest("Bearer x", SECRET)).not.toThrow();
    expect(() =>
      isAuthorizedJobRequest(`Bearer ${"x".repeat(500)}`, SECRET),
    ).not.toThrow();
  });
});
