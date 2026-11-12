import { defineConfig } from "vitest/config";
import { testDatabaseUrl } from "./test/test-url.mts";

// Testes de auth e de esquema usam o Postgres do Compose, no banco `ancora_test`.
export default defineConfig({
  test: {
    globalSetup: ["./test/global-setup.ts"],
    // Os testes de componente pedem jsdom com o comentário `@vitest-environment jsdom` no topo do arquivo.
    setupFiles: ["./test/setup-dom.ts"],
    // Os arquivos que usam o banco compartilham as mesmas tabelas: nada de paralelismo entre eles.
    fileParallelism: false,
    env: {
      DATABASE_URL: testDatabaseUrl(),
      BETTER_AUTH_SECRET: "segredo-de-teste-segredo-de-teste-0123456789",
      BETTER_AUTH_URL: "http://localhost:3000",
    },
  },
});
