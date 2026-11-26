import { describe, expect, it } from "vitest";
import { SgsError } from "../src/sgs";
import {
  CDI_MONTHLY_SERIES,
  IPCA_12M_SERIES,
  PTAX_MONTH_END_SERIES,
  fetchSgsMonthly,
} from "../src/bcb-monthly";

const sleep = async () => {};

function sgsFetch(body: unknown): typeof fetch {
  return (async () =>
    new Response(JSON.stringify(body), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    })) as typeof fetch;
}

describe("fetchSgsMonthly", () => {
  it("mapeia os pontos do dia 1º para competências e mantém o valor como texto", async () => {
    const points = await fetchSgsMonthly(
      CDI_MONTHLY_SERIES,
      { start: "2026-09", end: "2026-11-22" },
      {
        fetch: sgsFetch([
          { data: "01/09/2026", valor: "1.07" },
          { data: "01/10/2026", valor: "0.66" },
        ]),
        sleep,
      },
    );
    expect(points).toEqual([
      { competence: "2026-09", value: "1.07" },
      { competence: "2026-10", value: "0.66" },
    ]);
  });

  it("ponto que não cai no dia 1º é falha de esquema", async () => {
    await expect(
      fetchSgsMonthly(
        PTAX_MONTH_END_SERIES,
        { start: "2026-09", end: "2026-11-22" },
        { fetch: sgsFetch([{ data: "15/09/2026", valor: "5.2" }]), sleep },
      ),
    ).rejects.toBeInstanceOf(SgsError);
  });

  it("as séries usadas são o CDI mensal (4391) e a PTAX de fim de mês (3696)", () => {
    expect(CDI_MONTHLY_SERIES).toBe(4391);
    expect(PTAX_MONTH_END_SERIES).toBe(3696);
  });
});

describe("fetchSgsMonthly: faixa dos valores (SPEC-24)", () => {
  it("CDI igual a −100 é falha de esquema; −99,5 é aceito", async () => {
    await expect(
      fetchSgsMonthly(
        CDI_MONTHLY_SERIES,
        { start: "2026-09", end: "2026-11-22" },
        { fetch: sgsFetch([{ data: "01/09/2026", valor: "-100" }]), sleep },
      ),
    ).rejects.toMatchObject({ kind: "schema" });
    const ok = await fetchSgsMonthly(
      CDI_MONTHLY_SERIES,
      { start: "2026-09", end: "2026-11-22" },
      { fetch: sgsFetch([{ data: "01/09/2026", valor: "-99.5" }]), sleep },
    );
    expect(ok).toEqual([{ competence: "2026-09", value: "-99.5" }]);
  });

  it("nível PTAX igual a zero é falha de esquema", async () => {
    await expect(
      fetchSgsMonthly(
        PTAX_MONTH_END_SERIES,
        { start: "2026-09", end: "2026-11-22" },
        { fetch: sgsFetch([{ data: "01/09/2026", valor: "0" }]), sleep },
      ),
    ).rejects.toMatchObject({ kind: "schema" });
  });
});

describe("fetchSgsMonthly: IPCA em 12 meses (SPEC-58)", () => {
  const ipca = (valor: string) =>
    fetchSgsMonthly(
      IPCA_12M_SERIES,
      { start: "2026-09", end: "2026-11-22" },
      { fetch: sgsFetch([{ data: "01/09/2026", valor }]), sleep },
    );

  it("a série do IPCA em 12 meses é a 13522", () => {
    expect(IPCA_12M_SERIES).toBe(13522);
  });

  it("aceita IPCA negativo e zero, com o valor em texto", async () => {
    expect(await ipca("-0.25")).toEqual([
      { competence: "2026-09", value: "-0.25" },
    ]);
    expect(await ipca("0")).toEqual([{ competence: "2026-09", value: "0" }]);
  });

  it.each(["-100", "-150", "abc"])(
    "IPCA %s é falha de esquema",
    async (valor) => {
      await expect(ipca(valor)).rejects.toMatchObject({ kind: "schema" });
    },
  );
});
