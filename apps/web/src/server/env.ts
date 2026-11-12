import { z } from "zod";

const envSchema = z.object({
  DATABASE_URL: z.string().min(1, "DATABASE_URL é obrigatória"),
  BETTER_AUTH_SECRET: z
    .string()
    .min(32, "BETTER_AUTH_SECRET precisa ter ao menos 32 caracteres"),
  BETTER_AUTH_URL: z.url("BETTER_AUTH_URL precisa ser uma URL"),
});

export type Env = z.infer<typeof envSchema>;

/** Lê e valida as variáveis de ambiente, falhando cedo se faltar alguma. Nunca imprime os valores. */
export function readEnv(
  source: Record<string, string | undefined> = process.env,
): Env {
  const result = envSchema.safeParse(source);
  if (!result.success) {
    const names = [
      ...new Set(result.error.issues.map((issue) => String(issue.path[0]))),
    ];
    throw new Error(
      `Variáveis de ambiente ausentes ou inválidas: ${names.join(", ")}`,
    );
  }
  return result.data;
}
