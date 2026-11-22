import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { getDb, getPool } from "../../db/client";
import {
  olindaResponse,
  recordedFocusResponse,
  recordedFocusRows,
} from "../../../test/fake-olinda";
import { fakeFetch, sgsResponse } from "../../../test/fake-sgs";
import { runFocusJob } from "./focus-job";
import { readFocusSelicOutlook } from "./focus-selic";
import { readFreshness } from "./freshness";

const db = getDb();
const T1 = new Date("2026-11-23T13:00:00Z");
const T2 = new Date("2026-11-30T13:00:00Z");
const T3 = new Date("2026-12-07T13:00:00Z");

type FocusRow = { survey_date: string; meeting: string; median: string };

async function focusRows(): Promise<FocusRow[]> {
  const result = await db.execute<FocusRow>(
    sql`SELECT survey_date::text AS survey_date, meeting, median::text AS median FROM focus_selic ORDER BY survey_date, meeting`,
  );
  return result.rows;
}

async function focusFreshness() {
  const rows = await readFreshness(db);
  return rows.find((row) => row.source === "focus");
}

function run(
  now: Date,
  responses: Parameters<typeof fakeFetch>[0],
  lines: string[] = [],
) {
  const fake = fakeFetch(responses);
  return runFocusJob({
    db,
    now,
    fetch: fake.fetch,
    sleep: async () => {},
    log: (line) => lines.push(line),
  });
}

/** Só a pesquisa da data dada, como se fosse a mais recente do Olinda. */
const survey = (date: string) => olindaResponse(recordedFocusRows(date));

const failing = (count: number, response: () => Response) =>
  Array.from({ length: count }, () => response);

beforeEach(async () => {
  await db.execute(sql`DELETE FROM focus_selic`);
  await db.execute(sql`DELETE FROM source_freshness`);
});

afterAll(async () => {
  await getPool().end();
});

describe("runFocusJob — primeira carga (CA8)", () => {
  it("grava as reuniões da pesquisa mais recente e o frescor", async () => {
    const result = await run(T1, [recordedFocusResponse()]);
    expect(result).toEqual({
      ok: true,
      surveyDate: "2026-11-13",
      meetings: 16,
      coversUntil: "2026-11-13",
      outlook: {
        surveyDate: "2026-11-13",
        next: { meeting: "R8/2026", median: "13.7500" },
        eighthAhead: { meeting: "R7/2027", median: "13.0000" },
      },
    });
    const rows = await focusRows();
    expect(rows).toHaveLength(16);
    expect(rows.every((row) => row.survey_date === "2026-11-13")).toBe(true);
    expect(rows).toContainEqual({
      survey_date: "2026-11-13",
      meeting: "R8/2026",
      median: "13.7500",
    });
    expect(await focusFreshness()).toEqual({
      source: "focus",
      lastSuccessAt: T1,
      lastAttemptAt: T1,
      coversUntil: "2026-11-13",
      error: null,
    });
  });
});

describe("runFocusJob — idempotência (CA9)", () => {
  it("a segunda execução muda só os timestamps", async () => {
    const first = await run(T1, [recordedFocusResponse()]);
    const before = await focusRows();
    const second = await run(T2, [recordedFocusResponse()]);
    expect(second).toEqual(first);
    expect(await focusRows()).toEqual(before);
    expect(await focusFreshness()).toEqual({
      source: "focus",
      lastSuccessAt: T2,
      lastAttemptAt: T2,
      coversUntil: "2026-11-13",
      error: null,
    });
  });
});

describe("runFocusJob — pesquisas diferentes", () => {
  it("pesquisa nova convive com a anterior e cobreAte avança (CA10)", async () => {
    await run(T1, [survey("2026-11-12")]);
    const result = await run(T2, [survey("2026-11-13")]);
    expect(result).toMatchObject({
      ok: true,
      surveyDate: "2026-11-13",
      coversUntil: "2026-11-13",
      outlook: {
        surveyDate: "2026-11-13",
        next: { meeting: "R8/2026" },
      },
    });
    const dates = new Set((await focusRows()).map((row) => row.survey_date));
    expect([...dates]).toEqual(["2026-11-12", "2026-11-13"]);
    expect((await focusFreshness())?.coversUntil).toBe("2026-11-13");
  });

  it("revisão da mesma pesquisa atualiza a mediana e remove a reunião ausente (CA11)", async () => {
    await run(T1, [survey("2026-11-12")]);
    await run(T2, [survey("2026-11-13")]);
    const before12 = (await focusRows()).filter(
      (row) => row.survey_date === "2026-11-12",
    );

    const revised = recordedFocusRows("2026-11-13")
      .filter((row) => row.Reuniao !== "R7/2028")
      .map((row) =>
        row.Reuniao === "R8/2026" ? { ...row, Mediana: 13.5 } : row,
      );
    const result = await run(T3, [olindaResponse(revised)]);
    expect(result).toMatchObject({
      ok: true,
      meetings: 15,
      outlook: { next: { meeting: "R8/2026", median: "13.5000" } },
    });

    const after = await focusRows();
    const after13 = after.filter((row) => row.survey_date === "2026-11-13");
    expect(after13).toHaveLength(15);
    expect(after13.map((row) => row.meeting)).not.toContain("R7/2028");
    expect(after13).toContainEqual({
      survey_date: "2026-11-13",
      meeting: "R8/2026",
      median: "13.5000",
    });
    expect(after.filter((row) => row.survey_date === "2026-11-12")).toEqual(
      before12,
    );
  });

  it("pesquisa mais antiga que a gravada não recua cobreAte nem a leitura (CA12)", async () => {
    await run(T1, [survey("2026-11-13")]);
    const outlook13 = await readFocusSelicOutlook(db);
    const result = await run(T2, [survey("2026-11-12")]);
    expect(result).toEqual({
      ok: true,
      surveyDate: "2026-11-12",
      meetings: 16,
      coversUntil: "2026-11-13",
      outlook: outlook13,
    });
    expect(outlook13?.surveyDate).toBe("2026-11-13");
    const rows12 = (await focusRows()).filter(
      (row) => row.survey_date === "2026-11-12",
    );
    expect(rows12).toHaveLength(16);
    expect((await focusFreshness())?.coversUntil).toBe("2026-11-13");
  });
});

describe("runFocusJob — falha da fonte (CA13, CA14)", () => {
  it("mantém o dado e o último sucesso e grava http 503, network e schema", async () => {
    await run(T1, [recordedFocusResponse()]);
    const before = await focusRows();
    const cases: Array<[Parameters<typeof fakeFetch>[0], string]> = [
      [failing(3, () => sgsResponse({}, 503)), "http 503"],
      [
        failing(3, () => {
          throw new TypeError("fetch failed");
        }),
        "network",
      ],
      [[sgsResponse({ inesperado: true })], "schema"],
    ];
    for (const [responses, code] of cases) {
      const result = await run(T2, responses);
      expect(result).toEqual({ ok: false, reason: "source" });
      expect(await focusRows()).toEqual(before);
      expect(await focusFreshness()).toEqual({
        source: "focus",
        lastSuccessAt: T1,
        lastAttemptAt: T2,
        coversUntil: "2026-11-13",
        error: code,
      });
    }
  });

  it("um sucesso depois da falha limpa o erro (CA14)", async () => {
    await run(
      T1,
      failing(3, () => sgsResponse({}, 503)),
    );
    expect(await focusFreshness()).toEqual({
      source: "focus",
      lastSuccessAt: null,
      lastAttemptAt: T1,
      coversUntil: null,
      error: "http 503",
    });
    await run(T2, [recordedFocusResponse()]);
    expect(await focusFreshness()).toEqual({
      source: "focus",
      lastSuccessAt: T2,
      lastAttemptAt: T2,
      coversUntil: "2026-11-13",
      error: null,
    });
  });
});

describe("runFocusJob — falha inesperada (CA15)", () => {
  it("grava unexpected e não vaza a mensagem do erro", async () => {
    await run(T1, [recordedFocusResponse()]);
    const lines: string[] = [];
    const result = await runFocusJob({
      db,
      now: T3,
      load: async () => {
        throw new Error("detalhe-marcador");
      },
      log: (line) => lines.push(line),
    });
    expect(result).toEqual({ ok: false, reason: "unexpected" });
    expect(JSON.stringify(result)).not.toContain("detalhe-marcador");
    expect(lines.join("\n")).not.toContain("detalhe-marcador");
    expect(lines.join("\n")).toContain("erro=unexpected classe=Error");
    expect(await focusFreshness()).toEqual({
      source: "focus",
      lastSuccessAt: T1,
      lastAttemptAt: T3,
      coversUntil: "2026-11-13",
      error: "unexpected",
    });
  });
});

describe("runFocusJob — só informativo", () => {
  it("RN-20: não toca selic_target, o frescor da Selic nem preferences (CA17)", async () => {
    await db.execute(sql`DELETE FROM "user"`);
    await db.execute(sql`DELETE FROM selic_target`);
    await db.execute(
      sql`INSERT INTO selic_target (date, value) VALUES ('2026-11-19', 15.00)`,
    );
    await db.execute(
      sql`INSERT INTO source_freshness (source, last_success_at, last_attempt_at, covers_until, error) VALUES ('selic', '2026-11-22T23:00:00Z', '2026-11-22T23:00:00Z', '2026-11-19', NULL)`,
    );
    await db.execute(
      sql`INSERT INTO "user" (id, name, email) VALUES ('u-rn20', 'Teste', 'rn20@example.com')`,
    );
    await db.execute(
      sql`INSERT INTO preferences (user_id, default_contribution_cents) VALUES ('u-rn20', 123400)`,
    );
    const snapshot = async () => ({
      selic: (
        await db.execute(
          sql`SELECT date::text, value::text FROM selic_target ORDER BY date`,
        )
      ).rows,
      freshness: (await readFreshness(db)).find(
        (row) => row.source === "selic",
      ),
      preferences: (
        await db.execute(
          sql`SELECT row_to_json(p)::text AS json FROM preferences p`,
        )
      ).rows,
    });
    try {
      const before = await snapshot();
      const result = await run(T1, [recordedFocusResponse()]);
      expect(result.ok).toBe(true);
      expect(await snapshot()).toEqual(before);
    } finally {
      await db.execute(sql`DELETE FROM "user"`);
      await db.execute(sql`DELETE FROM selic_target`);
    }
  });
});
