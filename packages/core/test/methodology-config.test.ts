import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const configPath = resolve(__dirname, "../../../config/metodologia-v1.json");

describe("config/metodologia-v1.json", () => {
  const config = JSON.parse(readFileSync(configPath, "utf-8")) as {
    target_weights: Record<string, number>;
  };
  const weights = Object.values(config.target_weights);

  it("tem seis classes com peso alvo", () => {
    expect(weights).toHaveLength(6);
  });

  it("tem pesos alvo que somam 1", () => {
    const sum = weights.reduce((total, weight) => total + weight, 0);
    expect(Math.abs(sum - 1)).toBeLessThan(1e-9);
  });
});
