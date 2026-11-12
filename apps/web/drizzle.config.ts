import { resolve } from "node:path";
import { defineConfig } from "drizzle-kit";

// As variáveis ficam no .env da raiz; o drizzle-kit não as carrega sozinho.
try {
  process.loadEnvFile(resolve(process.cwd(), "../../.env"));
} catch {
  // Sem .env (por exemplo no CI): as variáveis já vêm do ambiente.
}

export default defineConfig({
  dialect: "postgresql",
  schema: "./src/db/schema.ts",
  out: "./drizzle",
  dbCredentials: { url: process.env.DATABASE_URL ?? "" },
});
