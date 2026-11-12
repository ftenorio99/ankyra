import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  EXAMPLE_BLOCKS,
  EXAMPLE_CONTRIBUTION_CENTS,
  EXAMPLE_ORDERS,
  EXAMPLE_TOTAL_CENTS,
} from ".";

const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);

describe("dados de exemplo (CA9)", () => {
  it("os blocos somam o total da carteira de exemplo, em centavos inteiros", () => {
    expect(EXAMPLE_TOTAL_CENTS).toBe(47_200_000);
    expect(sum(EXAMPLE_BLOCKS.map((block) => block.valueCents))).toBe(
      EXAMPLE_TOTAL_CENTS,
    );
    for (const block of EXAMPLE_BLOCKS) {
      expect(Number.isInteger(block.valueCents), block.name).toBe(true);
      expect(sum(block.assets.map((asset) => asset.valueCents))).toBe(
        block.valueCents,
      );
      for (const asset of block.assets) {
        expect(Number.isInteger(asset.valueCents), asset.code).toBe(true);
      }
    }
  });

  it("os pesos de exemplo são os dos vetores de teste", () => {
    expect(
      EXAMPLE_BLOCKS.map((block) => [block.name, block.currentPercent]),
    ).toEqual([
      ["Âncora", 38.1],
      ["Inflação", 20.1],
      ["Brasil", 18.4],
      ["Mundo", 23.3],
    ]);
  });

  it("as ordens de exemplo somam o aporte, em centavos inteiros", () => {
    expect(sum(EXAMPLE_ORDERS.map((order) => order.valueCents))).toBe(
      EXAMPLE_CONTRIBUTION_CENTS,
    );
    for (const order of EXAMPLE_ORDERS) {
      expect(Number.isInteger(order.valueCents)).toBe(true);
    }
  });

  it("nada em example-data importa @ancora/core nem calcula com funções", () => {
    const dir = resolve(__dirname);
    const files = readdirSync(dir).filter(
      (name) => name.endsWith(".ts") && !name.includes(".test."),
    );
    for (const name of files) {
      const source = readFileSync(resolve(dir, name), "utf-8");
      expect(source, name).not.toMatch(/@ancora\/core|packages\/core/);
      expect(source, name).not.toMatch(/\bfunction\b|=>|Math\./);
    }
  });
});
