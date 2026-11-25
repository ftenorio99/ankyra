import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { type TaxPosition, estimateSaleTax, taxTreatment } from "../src/tax";

function position(
  code: string,
  valueCents: number,
  quantity: number | null = null,
  averagePriceCents: number | null = null,
): TaxPosition {
  return { code, valueCents, quantity, averagePriceCents };
}

describe("taxTreatment (CA1)", () => {
  it.each([
    "LFTS11",
    "B5P211",
    "BOVA11",
    "IBOB11",
    "IB5M11",
    "B5MB11",
    "IRFM11",
    "WRLD11",
    " bova11 ",
    "Wrld11",
  ])("RN-15: %s é ETF", (code) => {
    expect(taxTreatment(code)).toBe("etf");
  });

  it.each(["LCI Banco X 2028", "LCA", "  lca   banco y "])(
    "RN-15: %s é isenta",
    (code) => {
      expect(taxTreatment(code)).toBe("exempt");
    },
  );

  it.each([
    "LCIX11",
    "Tesouro Selic 2029",
    "CDB Banco Y",
    "PETR4",
    "constructor",
  ])("RN-15: o app não calcula %s", (code) => {
    expect(taxTreatment(code)).toBe("not-calculated");
  });
});

describe("estimateSaleTax", () => {
  it("RN-15: venda de ETF com ganho paga 15% do ganho (CA2)", () => {
    expect(
      estimateSaleTax(200_000, [position("BOVA11", 1_000_000, 100, 8_000)]),
    ).toEqual({
      estimatedCents: 6_000,
      exemptCents: 0,
      notCalculatedCents: 0,
      missingData: [],
    });
  });

  it.each([
    ["preço igual ao médio", 10_000],
    ["perda", 12_000],
  ])("RN-15: %s dá zero, não ausente (CA3)", (_, averagePrice) => {
    expect(
      estimateSaleTax(200_000, [
        position("BOVA11", 1_000_000, 100, averagePrice),
      ]).estimatedCents,
    ).toBe(0);
  });

  it.each([
    ["sem quantidade", null, 8_000, ["quantity"]],
    ["sem preço médio", 100, null, ["averagePrice"]],
    ["sem os dois", null, null, ["quantity", "averagePrice"]],
  ])("RN-15: ETF %s fica sem estimativa (CA4)", (_, q, a, missing) => {
    expect(
      estimateSaleTax(200_000, [position("BOVA11", 1_000_000, q, a)]),
    ).toEqual({
      estimatedCents: null,
      exemptCents: 0,
      notCalculatedCents: 0,
      missingData: [{ code: "BOVA11", missing }],
    });
  });

  it("RN-15: classe mista divide a venda pelo valor de cada posição (CA5)", () => {
    const positions = [
      position("LCI Banco X", 300_000),
      position("LFTS11", 600_000, 40, 14_000),
      position("Tesouro Selic 2029", 100_000),
    ];
    expect(estimateSaleTax(100_000, positions)).toEqual({
      estimatedCents: 600,
      exemptCents: 30_000,
      notCalculatedCents: 10_000,
      missingData: [],
    });
  });

  it("RN-15: a perda de uma posição não abate o ganho de outra (CA6)", () => {
    const positions = [
      position("BOVA11", 1_000_000, 100, 8_000),
      position("IBOB11", 500_000, 50, 12_000),
    ];
    expect(estimateSaleTax(300_000, positions).estimatedCents).toBe(6_000);
  });

  it("RN-15: o centavo que sobra vai à primeira de restos iguais (CA7)", () => {
    // Um tratamento por posição deixa ver a parte de cada uma: 34 / 33 / 33.
    expect(
      estimateSaleTax(100, [
        position("LCI A", 1_000),
        position("CDB B", 1_000),
        position("BOVA11", 1_000),
      ]),
    ).toMatchObject({ exemptCents: 34, notCalculatedCents: 33 });
    expect(
      estimateSaleTax(100, [
        position("CDB B", 1_000),
        position("LCI A", 1_000),
        position("CDB C", 1_000),
      ]),
    ).toMatchObject({ exemptCents: 33, notCalculatedCents: 67 });
  });

  it("RN-15: o centavo que sobra vai à de maior resto (CA7)", () => {
    // Partes exatas: 3,33… e 6,66…
    expect(
      estimateSaleTax(10, [position("LCI A", 1), position("CDB B", 2)]),
    ).toMatchObject({ exemptCents: 3, notCalculatedCents: 7 });
  });

  it("RN-15: posição com valor zero recebe nada e não entra na venda (CA7)", () => {
    expect(
      estimateSaleTax(100, [
        position("BOVA11", 0),
        position("LCI Vazia", 0),
        position("CDB B", 500),
      ]),
    ).toEqual({
      estimatedCents: null,
      exemptCents: 0,
      notCalculatedCents: 100,
      missingData: [],
    });
  });

  it("RN-15: as partes sempre somam a venda (CA7)", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 99_999_999_999_999 }),
        fc.array(fc.integer({ min: 0, max: 99_999_999_999_999 }), {
          minLength: 1,
          maxLength: 20,
        }),
        (sale, values) => {
          const result = estimateSaleTax(
            sale,
            values.map((value, i) =>
              position(i % 2 === 0 ? `LCI ${i}` : `CDB ${i}`, value),
            ),
          );
          expect(result.exemptCents + result.notCalculatedCents).toBe(sale);
        },
      ),
    );
  });

  it("RN-15: arredonda ao centavo com empate para longe de zero (CA8)", () => {
    // 15% × 100 × 100 / 1.000 = 1,5 centavo.
    expect(
      estimateSaleTax(100, [position("BOVA11", 1_000, 1, 900)]).estimatedCents,
    ).toBe(2);
  });

  it("RN-15: não perde precisão com valores no limite (CA8)", () => {
    const value = 99_999_999_999_999;
    // 15% de (value − 1) = 14.999.999.999.999,7.
    expect(
      estimateSaleTax(value, [position("BOVA11", value, 1, 1)]).estimatedCents,
    ).toBe(15_000_000_000_000);
    // Preço médio × quantidade muito além do inteiro seguro: perda.
    expect(
      estimateSaleTax(value, [
        position("BOVA11", value, 1_000_000_000_000, value),
      ]).estimatedCents,
    ).toBe(0);
  });

  it.each([
    ["sem posição", []],
    ["com soma zero", [position("BOVA11", 0, 1, 1)]],
  ])("RN-15: classe %s não é calculada (CA9)", (_, positions) => {
    expect(estimateSaleTax(500, positions)).toEqual({
      estimatedCents: null,
      exemptCents: 0,
      notCalculatedCents: 500,
      missingData: [],
    });
  });

  it("RN-15: venda maior que a classe é estimada sem limitar a parte (CA9)", () => {
    // Venda de 2.000 sobre posição de 1.000 com ganho de 50%.
    expect(
      estimateSaleTax(2_000, [position("BOVA11", 1_000, 1, 500)])
        .estimatedCents,
    ).toBe(150);
  });

  it.each([
    ["venda zero", 0, [position("BOVA11", 1)]],
    ["venda negativa", -1, [position("BOVA11", 1)]],
    ["venda fracionária", 1.5, [position("BOVA11", 1)]],
    ["valor negativo", 1, [position("BOVA11", -1)]],
    ["quantidade zero", 1, [position("BOVA11", 1, 0, 1)]],
    ["quantidade fracionária", 1, [position("BOVA11", 1, 1.5, 1)]],
    ["preço médio zero", 1, [position("BOVA11", 1, 1, 0)]],
  ])("RN-15: %s lança RangeError", (_, sale, positions) => {
    expect(() => estimateSaleTax(sale, positions)).toThrow(RangeError);
  });
});
