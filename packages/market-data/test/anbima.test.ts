import { describe, expect, it } from "vitest";
import {
  AnbimaError,
  fetchImaLevels,
  fetchImaMonthClose,
  parseImaCsv,
} from "../src/anbima";

const HEADER = "Índice;Data de Referência;Número Índice;Variação Diária(%)\n";

function csvWith(levels: { irfm: string; imab5: string; imab5p: string }) {
  return (
    HEADER +
    `IRF-M;31/08/2025;${levels.irfm};0,1;0,2\n` +
    `IMA-B 5;31/08/2025;${levels.imab5};0,1;0,2\n` +
    `IMA-B 5+;31/08/2025;${levels.imab5p};0,1;0,2\n`
  );
}

const NO_DATA = "Não há dados para a data informada\n";

/** Resposta do formulário da Anbima, em Latin-1, como a fonte devolve. */
function latin1Response(text: string): Response {
  return new Response(Buffer.from(text, "latin1"), { status: 200 });
}

/** `fetch` falso: responde pelo `Dt_Ref_Ver` do corpo e registra as datas pedidas. */
function fakeAnbima(byDate: Record<string, string>): {
  fetch: typeof fetch;
  requested: string[];
} {
  const requested: string[] = [];
  const fetchImpl = (async (_url: string, init?: RequestInit) => {
    const body = new URLSearchParams(String(init?.body ?? ""));
    const compact = body.get("Dt_Ref_Ver") ?? "";
    const date = `${compact.slice(0, 4)}-${compact.slice(4, 6)}-${compact.slice(6, 8)}`;
    requested.push(date);
    return latin1Response(byDate[date] ?? NO_DATA);
  }) as typeof fetch;
  return { fetch: fetchImpl, requested };
}

const sleep = async () => {};

describe("fetchImaMonthClose (CA9)", () => {
  // 31/08/2025 é domingo; 30/08 é sábado; 29/08 é sexta.
  it("com o último dia num domingo, não pede sábado nem domingo e usa a sexta", async () => {
    const fake = fakeAnbima({
      "2025-08-29": csvWith({ irfm: "1,0", imab5: "2,0", imab5p: "3,0" }),
    });
    const close = await fetchImaMonthClose("2025-08", {
      fetch: fake.fetch,
      sleep,
    });
    expect(close.date).toBe("2025-08-29");
    expect(fake.requested).toEqual(["2025-08-29"]);
  });

  it("com a sexta também sem dado (feriado), usa a quinta", async () => {
    const fake = fakeAnbima({
      "2025-08-28": csvWith({ irfm: "1,0", imab5: "2,0", imab5p: "3,0" }),
    });
    const close = await fetchImaMonthClose("2025-08", {
      fetch: fake.fetch,
      sleep,
    });
    expect(close.date).toBe("2025-08-28");
    expect(fake.requested).toEqual(["2025-08-29", "2025-08-28"]);
  });

  it("com dado só 11 dias antes do último dia, falha com schema sem pedir a 12ª data", async () => {
    const fake = fakeAnbima({
      "2025-08-20": csvWith({ irfm: "1,0", imab5: "2,0", imab5p: "3,0" }),
    });
    const attempt = fetchImaMonthClose("2025-08", { fetch: fake.fetch, sleep });
    await expect(attempt).rejects.toMatchObject({
      kind: "schema",
      detail: "no-close",
    });
    expect(fake.requested).not.toContain("2025-08-20");
    expect(fake.requested).toHaveLength(7);
  });
});

describe("parseImaCsv (CA10)", () => {
  it("lê o IMA-B 5+ e o número brasileiro 1.234,567890 como 1234.56789", () => {
    const levels = parseImaCsv(
      csvWith({
        irfm: "21.183,920926",
        imab5: "11.864,325383",
        imab5p: "1.234,567890",
      }),
    );
    expect(levels?.IMAB5P).toBe(1234.56789);
    expect(levels?.IRFM).toBeCloseTo(21183.920926, 9);
    expect(levels?.IMAB5).toBeCloseTo(11864.325383, 9);
  });

  it("CSV sem nenhuma das três linhas é sem dado (null)", () => {
    expect(parseImaCsv(NO_DATA)).toBeNull();
  });

  it("só IRF-M e IMA-B 5 é falha de esquema", () => {
    const text = HEADER + "IRF-M;31/08/2025;1,0\nIMA-B 5;31/08/2025;2,0\n";
    expect(() => parseImaCsv(text)).toThrow(AnbimaError);
    expect(() => parseImaCsv(text)).toThrow(/schema/);
  });

  it("linha repetida é falha de esquema", () => {
    const text =
      csvWith({ irfm: "1,0", imab5: "2,0", imab5p: "3,0" }) +
      "IRF-M;31/08/2025;9,0\n";
    expect(() => parseImaCsv(text)).toThrow(AnbimaError);
  });

  it("número inválido (abc) é falha de esquema", () => {
    const text = csvWith({ irfm: "abc", imab5: "2,0", imab5p: "3,0" });
    expect(() => parseImaCsv(text)).toThrow(AnbimaError);
  });
});

describe("fetchImaLevels", () => {
  it("manda o formulário com Dt_Ref e Dt_Ref_Ver da mesma data", async () => {
    let body = "";
    const fetchImpl = (async (_url: string, init?: RequestInit) => {
      body = String(init?.body ?? "");
      return latin1Response(NO_DATA);
    }) as typeof fetch;
    await fetchImaLevels("2026-10-30", { fetch: fetchImpl, sleep });
    const params = new URLSearchParams(body);
    expect(params.get("Dt_Ref")).toBe("30/10/2026");
    expect(params.get("Dt_Ref_Ver")).toBe("20261030");
    expect(params.get("saida")).toBe("csv");
  });

  it("status 500 tenta de novo e 403 falha na hora", async () => {
    let calls = 0;
    const fiveHundred = (async () => {
      calls += 1;
      return new Response("", { status: 500 });
    }) as typeof fetch;
    await expect(
      fetchImaLevels("2026-10-30", { fetch: fiveHundred, sleep }),
    ).rejects.toMatchObject({ kind: "http", status: 500 });
    expect(calls).toBe(3);

    calls = 0;
    const forbidden = (async () => {
      calls += 1;
      return new Response("", { status: 403 });
    }) as typeof fetch;
    await expect(
      fetchImaLevels("2026-10-30", { fetch: forbidden, sleep }),
    ).rejects.toMatchObject({ kind: "http", status: 403 });
    expect(calls).toBe(1);
  });
});

describe("parseImaCsv: nível maior que zero (SPEC-24)", () => {
  it("nível igual a zero ou negativo é falha de esquema", () => {
    expect(() =>
      parseImaCsv(csvWith({ irfm: "0", imab5: "2,0", imab5p: "3,0" })),
    ).toThrow(AnbimaError);
    expect(() =>
      parseImaCsv(csvWith({ irfm: "1,0", imab5: "-2,0", imab5p: "3,0" })),
    ).toThrow(AnbimaError);
  });
});
