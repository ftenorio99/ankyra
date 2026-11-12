import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { APIError } from "better-auth/api";
import { nextCookies } from "better-auth/next-js";
import { count } from "drizzle-orm";
import { getDb } from "../../db/client";
import * as schema from "../../db/schema";
import { readEnv } from "../env";
import { messageFor } from "./messages";

function createAuth() {
  const env = readEnv();
  const db = getDb();

  return betterAuth({
    secret: env.BETTER_AUTH_SECRET,
    baseURL: env.BETTER_AUTH_URL,
    database: drizzleAdapter(db, { provider: "pg", schema }),
    emailAndPassword: {
      enabled: true,
      minPasswordLength: 12,
      autoSignIn: true,
    },
    rateLimit: {
      enabled: true,
      storage: "database",
      customRules: { "/sign-in/email": { window: 60, max: 5 } },
    },
    databaseHooks: {
      user: {
        create: {
          // Usuário único (RNF-05): depois do primeiro, o cadastro é recusado.
          before: async () => {
            if (await hasUser()) {
              throw new APIError("FORBIDDEN", { message: messageFor(403) });
            }
          },
          after: async (created) => {
            await db.insert(schema.preferences).values({ userId: created.id });
          },
        },
      },
    },
    plugins: [nextCookies()],
  });
}

export type Auth = ReturnType<typeof createAuth>;

let instance: Auth | undefined;

/** Instância única do Better Auth, criada na primeira chamada (o build não exige as variáveis). */
export function getAuth(): Auth {
  instance ??= createAuth();
  return instance;
}

async function hasUser(): Promise<boolean> {
  const [row] = await getDb().select({ total: count() }).from(schema.user);
  return (row?.total ?? 0) > 0;
}

/**
 * Atende `/api/auth/*` e troca a mensagem de erro por uma em português.
 * Num cadastro perdido na corrida, o índice `single_user` barra o insert e o Better Auth devolve 422:
 * como já existe um usuário, a resposta correta é 403 (ADR 0009).
 */
export async function handleAuthRequest(request: Request): Promise<Response> {
  const response = await getAuth().handler(request);
  if (
    response.ok ||
    !response.headers.get("content-type")?.includes("application/json")
  ) {
    return response;
  }
  const body = (await response
    .clone()
    .json()
    .catch(() => null)) as { code?: string; message?: string } | null;

  let status = response.status;
  let code = body?.code;
  const isSignUp = new URL(request.url).pathname.endsWith("/sign-up/email");
  if (isSignUp && status !== 400 && status !== 403 && (await hasUser())) {
    status = 403;
    code = "SIGN_UP_CLOSED";
  }

  const headers = new Headers(response.headers);
  headers.delete("content-length");
  return new Response(
    JSON.stringify({ ...body, code, message: messageFor(status, code) }),
    { status, headers },
  );
}
