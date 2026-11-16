import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  ASSET_CLASSES,
  MethodologyError,
  getBlocks,
  loadMethodology,
} from "../src";

const configPath = resolve(__dirname, "../../../config/metodologia-v1.json");
const raw = readFileSync(configPath, "utf-8");

/** Cópia nova do JSON da v1, para cada caso alterar só em memória. */
function v1(): Record<string, unknown> & {
  target_weights: Record<string, number>;
  brazil_block: string[];
} {
  return JSON.parse(raw);
}

function issuesOf(json: unknown): readonly string[] {
  try {
    loadMethodology(json);
  } catch (error) {
    expect(error).toBeInstanceOf(MethodologyError);
    return (error as MethodologyError).issues;
  }
  throw new Error("esperava MethodologyError");
}

describe("RN-01: carga da metodologia v1 (CA1)", () => {
  it("RN-01: aceita a v1 e devolve os valores do arquivo", () => {
    const json = v1();
    const methodology = loadMethodology(json);
    expect(methodology.name).toBe(json.name);
    expect(methodology.version).toBe("v1");
    expect(methodology.frozenAt).toBe(json.frozen_at);
    expect(methodology.trackingStart).toBe(json.tracking_start);
    expect(methodology.targetWeights).toEqual(json.target_weights);
    expect(methodology.brazilBlock).toEqual(json.brazil_block);
    expect(methodology.selicCycleRule).toBe(json.selic_cycle_rule);
    expect(methodology.rebalancing).toBe(json.rebalancing);
    expect(methodology.vehicles).toEqual(json.vehicles);
    expect(methodology.benchmarks).toEqual(json.benchmarks);
    expect(methodology.reviewCriteria).toBe(json.review_criteria);
  });

  it("RN-01: pesos da v1 são CDI 0,40 · IMAB5 0,20 · IBOV 0,10 · IMAB5P 0,05 · IRFM 0,05 · GLOBAL 0,20", () => {
    expect(loadMethodology(v1()).targetWeights).toEqual({
      CDI: 0.4,
      IMAB5: 0.2,
      IBOV: 0.1,
      IMAB5P: 0.05,
      IRFM: 0.05,
      GLOBAL: 0.2,
    });
  });

  it("não altera o objeto recebido", () => {
    const json = v1();
    loadMethodology(json);
    expect(json).toEqual(JSON.parse(raw));
  });
});

describe("RN-01: validação da metodologia (CA2)", () => {
  it("RN-01: recusa soma dos pesos diferente de 1", () => {
    const json = v1();
    json.target_weights.CDI = 0.41;
    expect(issuesOf(json)).toEqual([
      expect.stringMatching(/^target_weights: a soma/),
    ]);
  });

  it("RN-01: recusa peso negativo", () => {
    const json = v1();
    json.target_weights.IBOV = -0.1;
    json.target_weights.CDI = 0.6;
    expect(issuesOf(json)).toEqual(["target_weights.IBOV: peso negativo"]);
  });

  it("RN-01: recusa peso maior que 1 e peso que não é número", () => {
    const json = v1();
    json.target_weights.CDI = 1.2;
    (json.target_weights as Record<string, unknown>).IMAB5 = "0.2";
    expect(issuesOf(json)).toEqual([
      "target_weights.CDI: peso maior que 1",
      "target_weights.IMAB5: peso precisa ser um número finito",
    ]);
  });

  it("RN-01: recusa classe ausente e classe desconhecida em target_weights", () => {
    const json = v1();
    delete json.target_weights.IRFM;
    json.target_weights.OURO = 0.05;
    const issues = issuesOf(json);
    expect(issues).toContain("target_weights.OURO: classe desconhecida");
    expect(issues).toContain("target_weights.IRFM: classe ausente");
  });

  it("RN-02: recusa classe desconhecida no bloco Brasil", () => {
    const json = v1();
    json.brazil_block = ["IBOV", "IMAB5P", "IRFM", "OURO"];
    expect(issuesOf(json)).toEqual([
      'brazil_block[3]: classe desconhecida "OURO"',
    ]);
  });

  it("RN-02: recusa CDI no bloco Brasil", () => {
    const json = v1();
    json.brazil_block = ["IBOV", "IMAB5P", "IRFM", "CDI"];
    expect(issuesOf(json)).toEqual([
      "brazil_block[3]: CDI pertence a outro bloco",
    ]);
  });

  it("RN-02: recusa bloco Brasil vazio, com repetição ou que deixa classe sem bloco", () => {
    const empty = v1();
    empty.brazil_block = [];
    expect(issuesOf(empty)).toEqual(["brazil_block: lista vazia"]);

    const repeated = v1();
    repeated.brazil_block = ["IBOV", "IMAB5P", "IRFM", "IBOV"];
    expect(issuesOf(repeated)).toEqual([
      "brazil_block[3]: classe repetida IBOV",
    ]);

    const missing = v1();
    missing.brazil_block = ["IBOV", "IMAB5P"];
    expect(issuesOf(missing)).toEqual([
      "brazil_block: IRFM fica fora de todos os blocos",
    ]);
  });

  it("recusa frozen_at inválida", () => {
    const json = v1();
    json.frozen_at = "2026-02-30";
    expect(issuesOf(json)).toEqual(['frozen_at: data inválida "2026-02-30"']);
  });

  it("recusa tracking_start inválida", () => {
    const json = v1();
    json.tracking_start = "2026-13";
    expect(issuesOf(json)).toEqual([
      'tracking_start: competência inválida "2026-13"',
    ]);
  });

  it("recusa chave a mais e campo ausente", () => {
    const json = v1();
    json.pesos_alvo = {};
    delete json.review_criteria;
    expect(issuesOf(json)).toEqual([
      "pesos_alvo: chave desconhecida",
      "review_criteria: campo ausente",
    ]);
  });

  it("recusa nome vazio, versão fora do formato e textos vazios", () => {
    const json = v1();
    json.name = " ";
    json.version = "1";
    json.rebalancing = "";
    expect(issuesOf(json)).toEqual([
      "name: precisa ser um texto não vazio",
      'version: formato precisa ser v<n>, recebido "1"',
      "rebalancing: precisa ser um texto não vazio",
    ]);
  });

  it("recusa vehicles sem uma classe e benchmarks sem LCI92", () => {
    const json = v1();
    delete (json.vehicles as Record<string, string>).GLOBAL;
    delete (json.benchmarks as Record<string, string>).LCI92;
    expect(issuesOf(json)).toEqual([
      "vehicles.GLOBAL: precisa ser um texto não vazio",
      "benchmarks.LCI92: precisa ser um texto não vazio",
    ]);
  });

  it("recusa o que não é objeto", () => {
    expect(issuesOf(null)).toEqual(["metodologia: precisa ser um objeto"]);
    expect(issuesOf([])).toEqual(["metodologia: precisa ser um objeto"]);
  });
});

describe("RN-01: tolerância de 1e-9 na soma dos pesos (CA3)", () => {
  it.each([1e-9, -1e-9])("RN-01: aceita soma afastada %s de 1", (delta) => {
    const json = v1();
    json.target_weights.CDI = 0.4 + delta;
    expect(() => loadMethodology(json)).not.toThrow();
  });

  it.each([1.000001e-9, -1.000001e-9, 1.1e-9, -1.1e-9, 2e-9])(
    "RN-01: recusa soma afastada %s de 1",
    (delta) => {
      const json = v1();
      json.target_weights.CDI = 0.4 + delta;
      expect(issuesOf(json)).toEqual([
        expect.stringMatching(/^target_weights: a soma/),
      ]);
    },
  );
});

describe("vários problemas num único erro (CA4)", () => {
  it("junta um item por problema", () => {
    const json = v1();
    json.version = "versão 1";
    json.target_weights.IBOV = -0.1;
    json.brazil_block = ["IBOV", "IMAB5P", "IRFM", "GLOBAL"];
    json.extra = true;
    const issues = issuesOf(json);
    expect(issues).toHaveLength(4);
    expect(issues).toEqual(
      expect.arrayContaining([
        "extra: chave desconhecida",
        'version: formato precisa ser v<n>, recebido "versão 1"',
        "target_weights.IBOV: peso negativo",
        "brazil_block[3]: GLOBAL pertence a outro bloco",
      ]),
    );
  });

  it("a mensagem do erro lista os problemas", () => {
    const json = v1();
    json.extra = true;
    expect(() => loadMethodology(json)).toThrow(
      /metodologia inválida:\n- extra: chave desconhecida/,
    );
  });
});

describe("RN-02: blocos (CA5)", () => {
  it("RN-02: compõe Âncora, Inflação, Brasil e Mundo da v1", () => {
    expect(getBlocks(loadMethodology(v1()))).toEqual({
      anchor: ["CDI"],
      inflation: ["IMAB5"],
      brazil: ["IBOV", "IMAB5P", "IRFM"],
      world: ["GLOBAL"],
    });
  });

  it("RN-02: cada classe aparece em exatamente um bloco", () => {
    const blocks = getBlocks(loadMethodology(v1()));
    const all = Object.values(blocks).flat();
    expect([...all].sort()).toEqual([...ASSET_CLASSES].sort());
    expect(new Set(all).size).toBe(all.length);
  });

  it("RN-02: o bloco Brasil segue a ordem do arquivo", () => {
    const json = v1();
    json.brazil_block = ["IRFM", "IBOV", "IMAB5P"];
    expect(getBlocks(loadMethodology(json)).brazil).toEqual([
      "IRFM",
      "IBOV",
      "IMAB5P",
    ]);
  });
});
