import { describe, expect, it, vi } from "vitest";
import {
  dueJobs,
  formatResult,
  HEARTBEAT_FILE,
  JOB_NAMES,
  loop,
  runJob,
  saoPauloClock,
  SCHEDULE,
  writeHeartbeat,
} from "./scheduler.mjs";

const SECRET = "segredo-dos-jobs-de-teste-0123456789abcdef";
const env = { JOBS_SECRET: SECRET, JOBS_BASE_URL: "http://web:3000" };

// 12/12/2026 é sábado. São Paulo = UTC-3, sem horário de verão.
const at = (iso: string) => new Date(iso);

function fakeFetch(statuses: Array<number | "network">) {
  const calls: Array<{ url: string; init: RequestInit }> = [];
  const impl = vi.fn(async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    const next = statuses[Math.min(calls.length - 1, statuses.length - 1)];
    if (next === "network") throw new TypeError("fetch failed");
    return new Response(JSON.stringify({ corpo: "nao-deve-aparecer" }), {
      status: next,
    });
  });
  return { impl, calls };
}

const noSleep = async () => {};

describe("scheduler: agenda (SPEC-93 CA1)", () => {
  it("CA1: tem os jobs da rotina mensal e os lembretes (SPEC-94)", () => {
    expect(JOB_NAMES).toStrictEqual([
      "selic",
      "focus",
      "series-mensais",
      "open-finance",
      "lembretes",
    ]);
    expect(SCHEDULE).toHaveLength(6);
  });

  it("CA2: lê a hora no fuso de São Paulo", () => {
    expect(saoPauloClock(at("2026-12-12T23:00:00Z"))).toStrictEqual({
      day: 12,
      weekday: 6,
      hour: 20,
      minute: 0,
    });
  });

  it.each([
    ["2026-12-12T23:00:00Z", ["selic"]], // sábado 20:00
    ["2026-12-14T13:00:00Z", ["focus"]], // segunda 10:00
    ["2026-12-15T13:00:00Z", []], // terça 10:00
    ["2027-01-03T12:00:00Z", ["series-mensais"]], // dia 3, 09:00
    ["2027-01-06T12:00:00Z", ["series-mensais"]], // dia 6, 09:00
    ["2027-01-04T12:00:00Z", []], // dia 4, 09:00
    ["2026-12-12T10:00:00Z", ["open-finance"]], // 07:00
    ["2026-12-12T10:01:00Z", []], // 07:01
    ["2026-12-12T11:00:00Z", ["lembretes"]], // 08:00 (SPEC-94 CA9)
    ["2026-12-12T23:10:00Z", ["lembretes"]], // 20:10 (SPEC-94 CA9)
    ["2026-12-12T20:00:00Z", []], // 20:00 UTC = 17:00 em São Paulo
  ])("CA1: em %s dispara %j", (iso, expected) => {
    expect(dueJobs(at(iso))).toStrictEqual(expected);
  });
});

describe("scheduler: disparo (SPEC-93 CA3 a CA6)", () => {
  it("CA3: 200 faz um único POST com o Bearer na rota do job", async () => {
    const { impl, calls } = fakeFetch([200]);
    const result = await runJob("selic", {
      env,
      fetchImpl: impl,
      sleep: noSleep,
    });
    expect(result).toMatchObject({
      job: "selic",
      status: 200,
      ok: true,
      attempts: 1,
    });
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe("http://web:3000/api/jobs/selic");
    expect(calls[0].init.method).toBe("POST");
    expect(calls[0].init.headers).toStrictEqual({
      authorization: `Bearer ${SECRET}`,
    });
  });

  it("CA4: em 503 tenta 3 vezes, com esperas de 30 s e 2 min, e falha", async () => {
    const { impl, calls } = fakeFetch([503]);
    const sleep = vi.fn(noSleep);
    const result = await runJob("focus", { env, fetchImpl: impl, sleep });
    expect(result).toMatchObject({ status: 503, ok: false, attempts: 3 });
    expect(calls).toHaveLength(3);
    expect(sleep.mock.calls.map(([ms]) => ms)).toStrictEqual([30_000, 120_000]);
  });

  it("CA4: erro de rede seguido de 200 conta como sucesso na segunda tentativa", async () => {
    const { impl } = fakeFetch(["network", 200]);
    const result = await runJob("open-finance", {
      env,
      fetchImpl: impl,
      sleep: noSleep,
    });
    expect(result).toMatchObject({ status: 200, ok: true, attempts: 2 });
  });

  it("CA4: 502 também repete", async () => {
    const { calls, impl } = fakeFetch([502, 502, 200]);
    const result = await runJob("series-mensais", {
      env,
      fetchImpl: impl,
      sleep: noSleep,
    });
    expect(result).toMatchObject({ ok: true, attempts: 3 });
    expect(calls).toHaveLength(3);
  });

  it("CA4: 401 falha na primeira tentativa, sem repetir", async () => {
    const { impl, calls } = fakeFetch([401]);
    const result = await runJob("selic", {
      env,
      fetchImpl: impl,
      sleep: noSleep,
    });
    expect(result).toMatchObject({ status: 401, ok: false, attempts: 1 });
    expect(calls).toHaveLength(1);
  });

  it("CA5: job fora da lista é recusado sem requisição", async () => {
    const { impl } = fakeFetch([200]);
    await expect(
      runJob("../saude", { env, fetchImpl: impl, sleep: noSleep }),
    ).rejects.toThrow("Job desconhecido");
    expect(impl).not.toHaveBeenCalled();
  });

  it("recusa sem JOBS_SECRET, sem requisição", async () => {
    const { impl } = fakeFetch([200]);
    await expect(
      runJob("selic", { env: {}, fetchImpl: impl, sleep: noSleep }),
    ).rejects.toThrow("JOBS_SECRET");
    expect(impl).not.toHaveBeenCalled();
  });

  it("CA6: a linha de log não tem o segredo nem o corpo da resposta", async () => {
    const { impl } = fakeFetch([503]);
    const result = await runJob("selic", {
      env,
      fetchImpl: impl,
      sleep: noSleep,
    });
    const line = formatResult(result, at("2026-12-12T23:00:00Z"));
    expect(line).toBe(
      `2026-12-12 20:00:00 job=selic status=503 duracao=${result.durationMs}ms tentativas=3`,
    );
    expect(line).not.toContain(SECRET);
    expect(line).not.toContain("nao-deve-aparecer");
  });

  it("CA6: erro de rede aparece como erro-de-rede", () => {
    const line = formatResult(
      { job: "focus", status: 0, ok: false, attempts: 3, durationMs: 5 },
      at("2026-12-14T13:00:00Z"),
    );
    expect(line).toContain("status=erro-de-rede");
  });
});

describe("scheduler: batimento (SPEC-134 CA11)", () => {
  it("grava o batimento no caminho fixo, antes de cada espera do laço", async () => {
    const events: string[] = [];
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    // 03:17 em São Paulo: nenhum job da agenda é devido.
    await loop(env, {
      iterations: 3,
      now: () => at("2026-12-12T06:17:00Z"),
      heartbeat: () => events.push("batimento"),
      sleep: async () => {
        events.push("espera");
      },
    });
    log.mockRestore();
    expect(events).toEqual([
      "batimento",
      "espera",
      "batimento",
      "espera",
      "batimento",
      "espera",
    ]);
  });

  it("escreve a data no arquivo do healthcheck", () => {
    const writes: Array<[string, string]> = [];
    const ok = writeHeartbeat(
      (path: string, data: string) => writes.push([path, data]),
      at("2026-12-12T06:17:00Z"),
    );
    expect(ok).toBe(true);
    expect(HEARTBEAT_FILE).toBe("/tmp/ankyra-scheduler-heartbeat");
    expect(writes).toEqual([
      ["/tmp/ankyra-scheduler-heartbeat", "2026-12-12T06:17:00.000Z\n"],
    ]);
  });

  it("uma falha ao gravar vai para o log e não interrompe o laço", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    let sleeps = 0;
    await loop(env, {
      iterations: 2,
      now: () => at("2026-12-12T06:17:00Z"),
      heartbeat: () =>
        writeHeartbeat(() => {
          throw new Error("EROFS");
        }),
      sleep: async () => {
        sleeps += 1;
      },
    });
    expect(sleeps).toBe(2);
    expect(error).toHaveBeenCalledWith(
      "Não consegui gravar o batimento do agendador.",
    );
    error.mockRestore();
    log.mockRestore();
  });
});
