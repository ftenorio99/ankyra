import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { count, eq } from "drizzle-orm";
import { getDb, getPool } from "../../db/client";
import { preferences, session, user } from "../../db/schema";
import { resetDb } from "../../../test/db";
import { handleAuthRequest } from "./auth";

const password = "senha-bem-longa-123";
const email = "pessoa@exemplo.com";
let ipCounter = 0;

function post(
  path: string,
  body: unknown,
  headers: Record<string, string> = {},
) {
  ipCounter += 1;
  return handleAuthRequest(
    new Request(`http://localhost:3000/api/auth${path}`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: "http://localhost:3000",
        "x-forwarded-for": `10.0.0.${ipCounter}`,
        ...headers,
      },
      body: JSON.stringify(body),
    }),
  );
}

const signUp = (
  data: Record<string, unknown> = {},
  headers?: Record<string, string>,
) =>
  post(
    "/sign-up/email",
    { email, password, name: "Usuário", ...data },
    headers,
  );

const signIn = (
  data: Record<string, unknown> = {},
  headers?: Record<string, string>,
) => post("/sign-in/email", { email, password, ...data }, headers);

const total = async () =>
  (await getDb().select({ total: count() }).from(user))[0]?.total ?? 0;

describe("autenticação de usuário único", () => {
  beforeEach(async () => {
    await resetDb();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });
  afterAll(async () => {
    await getPool().end();
  });

  it("CA3: o primeiro cadastro cria o usuário e as preferências com os padrões", async () => {
    const response = await signUp();
    expect(response.status).toBe(200);
    expect(await total()).toBe(1);
    const [prefs] = await getDb().select().from(preferences);
    expect(prefs).toMatchObject({
      theme: "system",
      defaultContributionCents: 500000,
      minOrderCents: 10000,
      roundLotCents: 1000,
      methodologyVersion: "v1",
    });
  });

  it("CA4: o segundo cadastro responde 403 e não cria usuário", async () => {
    expect((await signUp()).status).toBe(200);
    const second = await signUp({ email: "outra@exemplo.com" });
    expect(second.status).toBe(403);
    expect(await total()).toBe(1);
  });

  it("CA4: dois cadastros simultâneos resultam em exatamente um usuário", async () => {
    const results = await Promise.all([
      signUp(),
      signUp({ email: "outra@exemplo.com" }),
    ]);
    const statuses = results.map((response) => response.status).sort();
    expect(statuses).toEqual([200, 403]);
    expect(await total()).toBe(1);
  });

  it("CA5: senha com menos de 12 caracteres responde 400 e não cria usuário", async () => {
    const response = await signUp({ password: "curta-123" });
    expect(response.status).toBe(400);
    expect((await response.json()).message).toMatch(/12 caracteres/);
    expect(await total()).toBe(0);
  });

  it("CA4: o segundo cadastro responde 403 com a mensagem de cadastro encerrado", async () => {
    expect((await signUp()).status).toBe(200);
    const second = await signUp({ email: "outra@exemplo.com" });
    expect(second.status).toBe(403);
    const body = await second.json();
    expect(body.code).toBe("SIGN_UP_CLOSED");
    expect(body.message).toBe("O cadastro está encerrado.");
  });

  it("CA6: credencial errada responde 401 com a mesma mensagem para e-mail inexistente e senha errada", async () => {
    await signUp();
    const wrongPassword = await signIn({ password: "outra-senha-errada" });
    const unknownEmail = await signIn({ email: "ninguem@exemplo.com" });
    expect(wrongPassword.status).toBe(401);
    expect(unknownEmail.status).toBe(401);
    const a = await wrongPassword.json();
    const b = await unknownEmail.json();
    expect(a.message).toBe("E-mail ou senha incorretos.");
    expect(a).toEqual(b);
  });

  it("CA7: a sexta tentativa em 60 s responde 429, e depois da janela volta a funcionar", async () => {
    await signUp();
    const headers = { "x-forwarded-for": "203.0.113.9" };
    for (let attempt = 0; attempt < 5; attempt += 1) {
      expect(
        (await signIn({ password: "senha-errada-123" }, headers)).status,
      ).toBe(401);
    }
    const blocked = await signIn({ password: "senha-errada-123" }, headers);
    expect(blocked.status).toBe(429);
    expect((await blocked.json()).message).toBe(
      "Muitas tentativas. Tente de novo em instantes.",
    );

    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(Date.now() + 61_000);
    expect((await signIn({}, headers)).status).toBe(200);
  });

  it("CA7: sem x-forwarded-for, ou com vários IPs na cadeia, o limite continua valendo", async () => {
    await signUp();
    const tryWrong = (headers: Record<string, string>) =>
      signIn({ password: "senha-errada-123" }, headers);
    const noHeader = { "x-forwarded-for": "" };
    for (let attempt = 0; attempt < 5; attempt += 1) {
      expect((await tryWrong(noHeader)).status).toBe(401);
    }
    expect((await tryWrong(noHeader)).status).toBe(429);

    // Cadeia com IPs diferentes à esquerda: conta o último, o do proxy.
    const chain = (first: string) => ({
      "x-forwarded-for": `${first}, 198.51.100.7`,
    });
    for (let attempt = 0; attempt < 5; attempt += 1) {
      expect((await tryWrong(chain(`192.0.2.${attempt}`))).status).toBe(401);
    }
    expect((await tryWrong(chain("192.0.2.200"))).status).toBe(429);
  });

  it("o cookie de sessão sai HttpOnly e com SameSite", async () => {
    const response = await signUp();
    const cookie = response.headers
      .getSetCookie()
      .find((value) => value.includes("session_token"));
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=Lax/i);
  });

  it("CA10: sair encerra a sessão no banco", async () => {
    const created = await signUp();
    const cookie = created.headers
      .getSetCookie()
      .map((value) => value.split(";")[0])
      .join("; ");
    expect(await getDb().select().from(session)).toHaveLength(1);
    const response = await post("/sign-out", {}, { cookie });
    expect(response.status).toBe(200);
    expect(await getDb().select().from(session)).toHaveLength(0);
  });

  it("CA14: nenhum dado pessoal aparece nos logs de um login inválido e de um cadastro", async () => {
    const spies = (["log", "info", "warn", "error", "debug"] as const).map(
      (method) => vi.spyOn(console, method).mockImplementation(() => {}),
    );
    await signUp();
    await signIn({ password: "senha-errada-123" });
    await signUp({ email: "outra@exemplo.com" });
    const logged = JSON.stringify(spies.flatMap((spy) => spy.mock.calls));
    for (const secret of [
      email,
      "outra@exemplo.com",
      password,
      "senha-errada-123",
    ]) {
      expect(logged).not.toContain(secret);
    }
  });

  it("não deixa a linha de preferências órfã ao apagar o usuário", async () => {
    await signUp();
    await getDb().delete(user).where(eq(user.email, email));
    expect(await getDb().select().from(preferences)).toHaveLength(0);
  });
});
