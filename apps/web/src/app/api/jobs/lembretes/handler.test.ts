import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { sql } from "drizzle-orm";
import { getDb, getPool } from "../../../../db/client";
import { selicTarget } from "../../../../db/schema";
import { resetDb } from "../../../../../test/db";
import type {
  TelegramConfig,
  TelegramSendResult,
} from "../../../../server/notifications/telegram";
import { handleRemindersJob, type RemindersJobDeps } from "./handler";

const db = getDb();
const SECRET = "segredo-dos-jobs-de-teste-0123456789abcdef";
const TOKEN = "123456:token-secreto-do-bot";
const CHAT = "987654321";
const ENV = {
  JOBS_SECRET: SECRET,
  TELEGRAM_BOT_TOKEN: TOKEN,
  TELEGRAM_CHAT_ID: CHAT,
  ANKYRA_DOMAIN: "ankyra.example.com",
};
// 01/12/2026 20:10 em São Paulo: a Selic de 30/11 acabou de chegar.
const NOW = new Date("2026-12-01T23:10:00Z");

function request(authorization: string | undefined = `Bearer ${SECRET}`) {
  const headers = new Headers();
  if (authorization !== undefined) headers.set("authorization", authorization);
  return new Request("http://localhost/api/jobs/lembretes", {
    method: "POST",
    headers,
  });
}

function deps(
  env: Record<string, string | undefined> = ENV,
  results: TelegramSendResult[] = [{ ok: true }],
) {
  const texts: string[] = [];
  const lines: string[] = [];
  let call = 0;
  const send = vi.fn(async (config: TelegramConfig, text: string) => {
    expect(config).toStrictEqual({ token: TOKEN, chatId: CHAT });
    texts.push(text);
    const result = results[Math.min(call, results.length - 1)]!;
    call += 1;
    return result;
  });
  const dbFactory = vi.fn(() => db);
  const value: RemindersJobDeps = {
    env,
    db: dbFactory,
    now: () => NOW,
    send,
    log: (line) => lines.push(line),
  };
  return { deps: value, send, texts, lines, dbFactory };
}

async function seedSelic(points: Array<[string, string]>) {
  await db
    .insert(selicTarget)
    .values(points.map(([date, value]) => ({ date, value })));
}

async function seedClose(competence: string) {
  await db.execute(
    sql`INSERT INTO "user" (id, name, email) VALUES ('u1', 'Teste', 't@example.com')`,
  );
  await db.execute(sql`
    INSERT INTO month_closes (user_id, competence, methodology_version, signal_state, plan_type,
      outside_calendar, contribution_cents, value_before_cents, positions, computed_orders,
      executable_orders, min_order_cents, round_lot_cents, concluded_at)
    VALUES ('u1', ${competence}, 'v1', 'inside', 'contribution', false, 0, 0, '[]', '[]', '[]', 0, 0, now())`);
}

async function logged() {
  const result = await db.execute<{ kind: string; key: string }>(
    sql`SELECT kind, key FROM notification_log ORDER BY kind, key`,
  );
  return result.rows;
}

beforeEach(async () => {
  await db.execute(sql`DELETE FROM notification_log`);
  await db.execute(sql`DELETE FROM selic_target`);
  await resetDb();
});

afterAll(async () => {
  await getPool().end();
});

describe("POST /api/jobs/lembretes: autorização (SPEC-94 CA1)", () => {
  it("CA1: sem JOBS_SECRET responde 503 sem tocar no banco nem no Telegram", async () => {
    const {
      deps: d,
      send,
      dbFactory,
    } = deps({ ...ENV, JOBS_SECRET: undefined });
    expect((await handleRemindersJob(request(), d)).status).toBe(503);
    expect(dbFactory).not.toHaveBeenCalled();
    expect(send).not.toHaveBeenCalled();
  });

  it("CA1: com o Bearer errado responde 401 sem tocar no banco nem no Telegram", async () => {
    const { deps: d, send, dbFactory } = deps();
    expect((await handleRemindersJob(request("Bearer errado"), d)).status).toBe(
      401,
    );
    expect(dbFactory).not.toHaveBeenCalled();
    expect(send).not.toHaveBeenCalled();
  });
});

describe("POST /api/jobs/lembretes: envio (SPEC-94)", () => {
  it("RN-03 RF-64 CA2: envia o lembrete do plano uma vez e registra", async () => {
    await seedSelic([
      ["2026-06-18", "15.00"],
      ["2026-11-30", "15.00"],
    ]);
    const first = deps();
    const response = await handleRemindersJob(request(), first.deps);
    expect(response.status).toBe(200);
    expect(await response.json()).toStrictEqual({
      canal: "telegram",
      enviados: [{ tipo: "plan-available", chave: "2026-12" }],
      pendentes: [],
    });
    expect(first.texts).toStrictEqual([
      "O plano de dezembro está disponível. Tipo: aporte. Abra o Ankyra para conferir: https://ankyra.example.com/",
    ]);
    expect(await logged()).toStrictEqual([
      { kind: "plan-available", key: "2026-12" },
    ]);

    const second = deps();
    const again = await handleRemindersJob(request(), second.deps);
    expect(await again.json()).toMatchObject({ enviados: [] });
    expect(second.send).not.toHaveBeenCalled();
  });

  it("RN-23 CA3: sem a Selic cobrir fim, não envia", async () => {
    await seedSelic([
      ["2026-06-18", "15.00"],
      ["2026-11-27", "15.00"],
    ]);
    const { deps: d, send } = deps();
    expect(await (await handleRemindersJob(request(), d)).json()).toMatchObject(
      { enviados: [] },
    );
    expect(send).not.toHaveBeenCalled();
  });

  it("RN-24 CA3: com alvo concluído, não envia o lembrete", async () => {
    await seedSelic([
      ["2026-06-18", "15.00"],
      ["2026-11-30", "15.00"],
    ]);
    await seedClose("2026-12");
    const { deps: d, send } = deps();
    expect(await (await handleRemindersJob(request(), d)).json()).toMatchObject(
      { enviados: [] },
    );
    expect(send).not.toHaveBeenCalled();
  });

  it("RN-21 RF-35 CA4: avisa a mudança da Selic depois de fim, uma vez", async () => {
    await seedSelic([
      ["2026-06-18", "15.00"],
      ["2026-11-30", "15.00"],
      ["2026-12-01", "15.25"],
    ]);
    await seedClose("2026-12");
    const first = deps();
    expect(
      await (await handleRemindersJob(request(), first.deps)).json(),
    ).toMatchObject({
      enviados: [{ tipo: "selic-change", chave: "2026-12-01" }],
    });
    expect(first.texts[0]).toContain(
      "A meta Selic mudou em 01/12: de 15,00% para 15,25%.",
    );
    const second = deps();
    await handleRemindersJob(request(), second.deps);
    expect(second.send).not.toHaveBeenCalled();
  });

  it("CA5: duas execuções simultâneas mandam a mensagem uma vez só", async () => {
    await seedSelic([
      ["2026-06-18", "15.00"],
      ["2026-11-30", "15.00"],
    ]);
    const a = deps();
    const b = deps();
    await Promise.all([
      handleRemindersJob(request(), a.deps),
      handleRemindersJob(request(), b.deps),
    ]);
    expect(a.send.mock.calls.length + b.send.mock.calls.length).toBe(1);
    expect(await logged()).toHaveLength(1);
  });

  it("CA6: falha do Telegram responde 502, não registra e reenvia na próxima", async () => {
    await seedSelic([
      ["2026-06-18", "15.00"],
      ["2026-11-30", "15.00"],
    ]);
    const failing = deps(ENV, [{ ok: false, reason: "network" }]);
    const response = await handleRemindersJob(request(), failing.deps);
    expect(response.status).toBe(502);
    expect(await response.json()).toMatchObject({
      erro: { codigo: "telegram-indisponivel" },
      pendentes: [{ tipo: "plan-available", chave: "2026-12" }],
    });
    expect(await logged()).toStrictEqual([]);

    const retry = deps();
    expect((await handleRemindersJob(request(), retry.deps)).status).toBe(200);
    expect(retry.send).toHaveBeenCalledTimes(1);
    expect(await logged()).toHaveLength(1);
  });

  it("CA7: canal desligado responde 200 com os pendentes, sem enviar nem registrar", async () => {
    await seedSelic([
      ["2026-06-18", "15.00"],
      ["2026-11-30", "15.00"],
    ]);
    const { deps: d, send } = deps({
      JOBS_SECRET: SECRET,
      ANKYRA_DOMAIN: "ankyra.example.com",
    });
    const response = await handleRemindersJob(request(), d);
    expect(response.status).toBe(200);
    expect(await response.json()).toStrictEqual({
      canal: "desligado",
      pendentes: [{ tipo: "plan-available", chave: "2026-12" }],
    });
    expect(send).not.toHaveBeenCalled();
    expect(await logged()).toStrictEqual([]);
  });

  it("CA8: respostas, logs e textos sem token, chat nem dados da carteira", async () => {
    await seedSelic([
      ["2026-06-18", "15.00"],
      ["2026-11-30", "15.00"],
      ["2026-12-01", "15.25"],
    ]);
    const ok = deps();
    const okBody = await (await handleRemindersJob(request(), ok.deps)).text();
    await db.execute(sql`DELETE FROM notification_log`);
    const failing = deps(ENV, [{ ok: false, reason: "http" }]);
    const failBody = await (
      await handleRemindersJob(request(), failing.deps)
    ).text();
    const everything = [
      okBody,
      failBody,
      ...ok.texts,
      ...ok.lines,
      ...failing.lines,
    ].join("\n");
    expect(everything).not.toContain(TOKEN);
    expect(everything).not.toContain(CHAT);
    expect(everything).not.toMatch(/R\$|centavos|posiç/i);
  });
});
