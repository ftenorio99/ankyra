import { describe, expect, it } from "vitest";
import { civilDateInSaoPaulo } from "./civil-date";

describe("civilDateInSaoPaulo (CA5)", () => {
  it("antes da meia-noite local ainda é o dia anterior", () => {
    expect(civilDateInSaoPaulo(new Date("2026-11-23T02:30:00Z"))).toBe(
      "2026-11-22",
    );
  });

  it("na meia-noite local já é o dia seguinte", () => {
    expect(civilDateInSaoPaulo(new Date("2026-11-23T03:00:00Z"))).toBe(
      "2026-11-23",
    );
  });
});
