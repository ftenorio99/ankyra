import { describe, expect, it } from "vitest";
import {
  assertCents,
  roundToMultiple,
  splitProportionally,
  sumCents,
} from "../src";

describe("dinheiro em centavos (ADR 0007)", () => {
  describe("assertCents e sumCents (CA12)", () => {
    it.each([1.5, Number.NaN, Number.POSITIVE_INFINITY, 2 ** 53])(
      "recusa %s",
      (value) => {
        expect(() => assertCents(value)).toThrow(RangeError);
      },
    );

    it("aceita inteiros seguros, inclusive negativos e zero", () => {
      expect(() => assertCents(0)).not.toThrow();
      expect(() => assertCents(-185542)).not.toThrow();
      expect(() => assertCents(Number.MAX_SAFE_INTEGER)).not.toThrow();
    });

    it("soma lista vazia como 0 e soma valores", () => {
      expect(sumCents([])).toBe(0);
      expect(sumCents([100, 250, -50])).toBe(300);
    });

    it("recusa parcela que não é inteira", () => {
      expect(() => sumCents([100, 0.5])).toThrow(RangeError);
    });
  });

  describe("RN-09: arredondamento ao múltiplo mais próximo (CA10)", () => {
    it.each([
      [185542, 1000, 186000],
      [44578, 1000, 45000],
      [-185542, 1000, -186000],
      [500, 1000, 1000],
      [-500, 1000, -1000],
      [499, 1000, 0],
      [-499, 1000, 0],
      [186000, 1000, 186000],
      [12345, 1, 12345],
      [0, 1000, 0],
    ])("%i com múltiplo %i dá %i", (value, multiple, expected) => {
      expect(roundToMultiple(value, multiple)).toBe(expected);
    });

    it("não devolve -0", () => {
      expect(Object.is(roundToMultiple(-499, 1000), 0)).toBe(true);
    });

    it.each([0, -1000, 0.5])("recusa múltiplo %s", (multiple) => {
      expect(() => roundToMultiple(1000, multiple)).toThrow(RangeError);
    });
  });

  describe("repartição proporcional fecha a soma ao centavo (CA11)", () => {
    it("deixa o resíduo em CDI por padrão", () => {
      const shares = splitProportionally(100001, {
        CDI: 1,
        IBOV: 1,
        GLOBAL: 1,
      });
      expect(shares).toEqual({ CDI: 33333, IBOV: 33334, GLOBAL: 33334 });
      expect(sumCents(Object.values(shares))).toBe(100001);
    });

    it("deixa o resíduo na classe indicada", () => {
      const shares = splitProportionally(
        100001,
        { CDI: 1, IBOV: 1, GLOBAL: 1 },
        "GLOBAL",
      );
      expect(shares).toEqual({ CDI: 33334, IBOV: 33334, GLOBAL: 33333 });
    });

    it("reparte os pesos da v1 com soma exata", () => {
      const weights = {
        CDI: 0.4,
        IMAB5: 0.2,
        IBOV: 0.1,
        IMAB5P: 0.05,
        IRFM: 0.05,
        GLOBAL: 0.2,
      };
      const shares = splitProportionally(500001, weights);
      expect(sumCents(Object.values(shares))).toBe(500001);
      expect(shares.IMAB5).toBe(100000);
    });

    it("total 0 dá todas as partes 0", () => {
      expect(splitProportionally(0, { CDI: 0.5, IBOV: 0.5 })).toEqual({
        CDI: 0,
        IBOV: 0,
      });
    });

    it("aceita total negativo com a mesma regra", () => {
      const shares = splitProportionally(-100001, {
        CDI: 1,
        IBOV: 1,
        GLOBAL: 1,
      });
      expect(shares).toEqual({ CDI: -33333, IBOV: -33334, GLOBAL: -33334 });
    });

    it("registra o resíduo negativo quando a classe do resíduo tem peso 0", () => {
      expect(splitProportionally(1, { A: 0.5, B: 0.5, CDI: 0 })).toEqual({
        A: 1,
        B: 1,
        CDI: -1,
      });
    });

    it("recusa soma dos pesos 0, peso negativo e classe do resíduo ausente", () => {
      expect(() => splitProportionally(100, { CDI: 0, IBOV: 0 })).toThrow(
        RangeError,
      );
      expect(() => splitProportionally(100, { CDI: 1, IBOV: -0.1 })).toThrow(
        RangeError,
      );
      expect(() => splitProportionally(100, { IBOV: 1, GLOBAL: 1 })).toThrow(
        RangeError,
      );
      expect(() => splitProportionally(100, { CDI: Number.NaN })).toThrow(
        RangeError,
      );
    });

    it.each([Number.MAX_SAFE_INTEGER, -Number.MAX_SAFE_INTEGER])(
      "recusa parte calculada que não é inteiro seguro (total %s)",
      (total) => {
        // Pesos enormes estouram total × peso para infinito antes da divisão.
        expect(() =>
          splitProportionally(total, { IBOV: 1e300, CDI: 1e300 }),
        ).toThrow(/valor em centavos inválido/);
      },
    );
  });
});
