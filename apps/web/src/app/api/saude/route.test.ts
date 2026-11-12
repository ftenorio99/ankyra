import { describe, expect, it } from "vitest";
import { GET } from "./route";

describe("GET /api/saude", () => {
  it("responde 200 com exatamente { ok: true }", async () => {
    const response = GET();
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true });
  });
});
