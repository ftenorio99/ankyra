import { describe, expect, it } from "vitest";
import {
  type Position,
  classifyPosition,
  groupByClass,
  resolveMapping,
} from "../src";

function position(overrides: Partial<Position>): Position {
  return {
    code: "BOVA11",
    assetClass: "IBOV",
    mapping: "automatic",
    valueCents: 100_000,
    updatedAt: "2026-11-10",
    ...overrides,
  };
}

describe("classifyPosition (RN-13)", () => {
  it.each([
    ["BOVA11", "IBOV"],
    ["IBOB11", "IBOV"],
    ["B5P211", "IMAB5"],
    ["IB5M11", "IMAB5P"],
    ["B5MB11", "IMAB5P"],
    ["IRFM11", "IRFM"],
    ["WRLD11", "GLOBAL"],
    ["LFTS11", "CDI"],
  ] as const)(
    "RN-13: %s vai para %s com mapeamento automático",
    (code, assetClass) => {
      expect(classifyPosition(code)).toEqual({
        assetClass,
        mapping: "automatic",
      });
      expect(classifyPosition(`  ${code.toLowerCase()} `)).toEqual({
        assetClass,
        mapping: "automatic",
      });
    },
  );

  it.each([
    "LCI Banco X 2028",
    "LCA",
    "lca banco y",
    "Tesouro Selic 2029",
    "TESOURO  SELIC",
  ])("RN-13: %s vai para CDI pelo começo do código", (code) => {
    expect(classifyPosition(code)).toEqual({
      assetClass: "CDI",
      mapping: "automatic",
    });
  });

  it.each(["LCIX11", "CDB Banco Y", "Tesouro IPCA+ 2029", "XPTO11", ""])(
    "RN-13: %s fica pendente",
    (code) => {
      expect(classifyPosition(code)).toEqual({
        assetClass: null,
        mapping: "pending",
      });
    },
  );

  it("RN-13: código que não é texto lança RangeError", () => {
    expect(() => classifyPosition(42 as unknown as string)).toThrow(RangeError);
  });
});

describe("groupByClass (RN-13)", () => {
  it("RN-13: soma por classe e separa as posições sem classe", () => {
    const outside = position({
      code: "HGLG11",
      assetClass: null,
      mapping: "manual",
    });
    const pending = position({
      code: "CDB Banco Y",
      assetClass: null,
      mapping: "pending",
    });
    const result = groupByClass([
      position({ valueCents: 100_000 }),
      position({ code: "IBOB11", valueCents: 50_000 }),
      position({ code: "LCI Banco X", assetClass: "CDI", valueCents: 300_000 }),
      outside,
      pending,
    ]);
    expect(result.byClass).toEqual({
      CDI: 300_000,
      IMAB5: 0,
      IBOV: 150_000,
      IMAB5P: 0,
      IRFM: 0,
      GLOBAL: 0,
    });
    expect(result.outsideStrategy).toEqual([outside, pending]);
  });

  it("RN-13: sem posições, as seis classes ficam em zero", () => {
    expect(groupByClass([]).byClass).toEqual({
      CDI: 0,
      IMAB5: 0,
      IBOV: 0,
      IMAB5P: 0,
      IRFM: 0,
      GLOBAL: 0,
    });
  });

  it.each<[string, Partial<Position>]>([
    ["valor negativo", { valueCents: -1 }],
    ["valor não inteiro", { valueCents: 10.5 }],
    ["data inválida", { updatedAt: "2026-02-30" }],
    ["classe fora das seis", { assetClass: "FII" as never }],
    ["mapeamento desconhecido", { mapping: "auto" as never }],
  ])("RN-13: posição com %s lança RangeError", (_, overrides) => {
    expect(() => groupByClass([position(overrides)])).toThrow(RangeError);
  });
});

describe("resolveMapping (RN-13)", () => {
  it.each([
    [
      "BOVA11",
      { mapping: "automatic" },
      { assetClass: "IBOV", mapping: "automatic" },
    ],
    [
      "CDB Banco Y",
      { mapping: "automatic" },
      { assetClass: null, mapping: "pending" },
    ],
    [
      "BOVA11",
      { mapping: "manual", assetClass: "CDI" },
      { assetClass: "CDI", mapping: "manual" },
    ],
    [
      "BOVA11",
      { mapping: "manual", assetClass: "IBOV" },
      { assetClass: "IBOV", mapping: "manual" },
    ],
    [
      "BOVA11",
      { mapping: "manual", assetClass: null },
      { assetClass: null, mapping: "manual" },
    ],
  ] as const)("RN-13: %s com %j resolve para %j", (code, choice, expected) => {
    expect(resolveMapping(code, choice)).toEqual(expected);
  });

  it("RN-13: troca de código recalcula a escolha automática e mantém a manual", () => {
    expect(resolveMapping("XPTO11", { mapping: "automatic" })).toEqual({
      assetClass: null,
      mapping: "pending",
    });
    expect(
      resolveMapping("XPTO11", { mapping: "manual", assetClass: "CDI" }),
    ).toEqual({ assetClass: "CDI", mapping: "manual" });
    expect(
      resolveMapping("XPTO11", { mapping: "manual", assetClass: null }),
    ).toEqual({ assetClass: null, mapping: "manual" });
  });

  it("RN-13: classe fora de ASSET_CLASSES lança RangeError", () => {
    expect(() =>
      resolveMapping("BOVA11", {
        mapping: "manual",
        assetClass: "FII" as never,
      }),
    ).toThrow(RangeError);
    expect(() =>
      resolveMapping("BOVA11", { mapping: "pending" } as never),
    ).toThrow(RangeError);
  });
});
