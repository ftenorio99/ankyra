import { ASSET_CLASSES } from "@ankyra/core";
import { NextRequest } from "next/server";
import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { sql } from "drizzle-orm";
import { resetDb } from "../../../test/db";
import { GET as getEvolution } from "../../app/api/evolucao/route";
import { GET as getToday } from "../../app/api/hoje/route";
import { GET as getClose } from "../../app/api/plano/fechamentos/[competence]/route";
import { GET as getCloses } from "../../app/api/plano/fechamentos/route";
import { GET as getPositions } from "../../app/api/posicoes/route";
import { getDb, getPool } from "../../db/client";
import { user } from "../../db/schema";
import { proxy } from "../../proxy";
import { handleAuthRequest } from "../auth/auth";
import { createMonthCloseRepository } from "../plan/month-close-repository";
import { createPositionsRepository } from "../positions/repository";
import { apiKeyPrefix, generateApiKey, hashApiKey } from "./key";
import { createApiKeysRepository } from "./repository";

const db = getDb();
const NOW = new Date("2026-12-14T15:00:00Z");
const COMPETENCE = "2026-12";
/** Primeiro mês da avaliação: sem ele fechado, a evolução não tem cota real. */
const FIRST_COMPETENCE = "2026-11";
const ORIGIN = "http://localhost:3000";

const zeros = Object.fromEntries(ASSET_CLASSES.map((c) => [c, 0])) as Record<
  (typeof ASSET_CLASSES)[number],
  number
>;

/** Cadastra o usuário e devolve o cookie da sessão e o `id` dele. */
async function signUp(): Promise<{ cookie: string; userId: string }> {
  const response = await handleAuthRequest(
    new Request(`${ORIGIN}/api/auth/sign-up/email`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: ORIGIN,
        "x-forwarded-for": "10.9.5.1",
      },
      body: JSON.stringify({
        email: "chave@example.test",
        password: "senha-bem-longa-123",
        name: "Teste",
      }),
    }),
  );
  expect(response.status).toBe(200);
  const cookie = response.headers
    .getSetCookie()
    .map((value) => value.split(";")[0])
    .join("; ");
  const [row] = await db.select({ id: user.id }).from(user);
  return { cookie, userId: row!.id };
}

async function seed(userId: string): Promise<string> {
  await createPositionsRepository(db).replace(
    userId,
    [
      {
        code: "BOVA11",
        description: "Ibovespa",
        assetClass: "IBOV",
        mapping: "automatic",
        valueCents: 4_000_000,
        averagePriceCents: null,
        quantity: null,
      },
    ],
    NOW,
  );
  const closeValues = {
    methodologyVersion: "v1",
    signal: { state: "inside" as const, lastChange: null, changePp: null },
    planType: "contribution" as const,
    outsideCalendar: false,
    contributionCents: 500_000,
    valueBeforeCents: 4_000_000,
    positions: {
      items: [
        {
          code: "BOVA11",
          assetClass: "IBOV" as const,
          mapping: "automatic" as const,
          valueCents: 4_000_000,
        },
      ],
      byClass: { ...zeros, IBOV: 4_000_000 },
    },
    computedOrders: { ...zeros, CDI: 500_000 },
    executableOrders: { ...zeros, CDI: 500_000 },
    preferences: { minOrderCents: 10_000, roundLotCents: 1_000 },
    concludedAt: NOW,
  };
  const closes = createMonthCloseRepository(db);
  for (const competence of [FIRST_COMPETENCE, COMPETENCE]) {
    await closes.insert(userId, { ...closeValues, competence });
  }
  const key = generateApiKey();
  await createApiKeysRepository(db).create({
    userId,
    name: "notebook",
    prefix: apiKeyPrefix(key),
    keyHash: hashApiKey(key),
    now: NOW,
  });
  return key;
}

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  await db.execute(sql`DELETE FROM monthly_returns`);
  await db.execute(sql`DELETE FROM selic_target`);
  await resetDb();
});

afterEach(() => {
  vi.useRealTimers();
});

afterAll(async () => {
  await resetDb();
  await getPool().end();
});

type Case = {
  path: string;
  get: (request: Request) => Promise<Response>;
  /** Trecho que só existe com os dados do dono da chave. */
  expected: object;
};

const CASES: Case[] = [
  {
    path: "/api/hoje",
    get: getToday,
    expected: { completion: { key: "month-closed" }, totalCents: 4_000_000 },
  },
  {
    path: "/api/posicoes",
    get: getPositions,
    expected: { positions: [{ code: "BOVA11", valueCents: 4_000_000 }] },
  },
  {
    path: "/api/evolucao",
    get: getEvolution,
    expected: { points: [{ month: "2026-10", real: 100 }] },
  },
  {
    path: "/api/plano/fechamentos",
    get: getCloses,
    expected: {
      closes: [{ competence: COMPETENCE }, { competence: FIRST_COMPETENCE }],
    },
  },
  {
    path: `/api/plano/fechamentos/${COMPETENCE}`,
    get: (request) =>
      getClose(request, {
        params: Promise.resolve({ competence: COMPETENCE }),
      }),
    expected: { competence: COMPETENCE, contributionCents: 500_000 },
  },
];

describe("rotas liberadas para chave, com o banco (SPEC-95 CA7)", () => {
  it.each(CASES)(
    "CA7: GET $path responde com a chave o mesmo corpo que responde à sessão",
    async ({ path, get, expected }) => {
      const { cookie, userId } = await signUp();
      const key = await seed(userId);
      const url = `${ORIGIN}${path}`;
      const authorization = `Bearer ${key}`;

      const passed = await proxy(
        new NextRequest(url, { headers: { authorization } }),
      );
      expect(passed.headers.get("x-middleware-next")).toBe("1");

      const bySession = await get(new Request(url, { headers: { cookie } }));
      const byKey = await get(new Request(url, { headers: { authorization } }));
      expect(bySession.status).toBe(200);
      expect(byKey.status).toBe(200);
      const body = await byKey.json();
      expect(body).toEqual(await bySession.json());
      expect(body).toMatchObject(expected);

      const anonymous = await get(new Request(url));
      expect(anonymous.status).toBe(401);
    },
  );
});
