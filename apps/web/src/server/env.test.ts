import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { readEnv } from "./env";

const valid = {
  DATABASE_URL: "postgres://usuario:senha@localhost:5432/ancora",
  BETTER_AUTH_SECRET: "x".repeat(32),
  BETTER_AUTH_URL: "http://localhost:3000",
};

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.(ts|tsx)$/.test(name) && !/\.test\./.test(name) ? [path] : [];
  });
}

describe("variáveis de ambiente", () => {
  it("aceita um ambiente completo", () => {
    expect(readEnv(valid).BETTER_AUTH_URL).toBe("http://localhost:3000");
  });

  it("falha citando só os nomes das variáveis que faltam, sem imprimir valores", () => {
    expect(() => readEnv({ ...valid, BETTER_AUTH_SECRET: "curto" })).toThrow(
      /BETTER_AUTH_SECRET/,
    );
    try {
      readEnv({ ...valid, BETTER_AUTH_SECRET: "segredo-curto-demais" });
    } catch (error) {
      expect(String(error)).not.toContain("segredo-curto-demais");
    }
    expect(() => readEnv({})).toThrow(/DATABASE_URL/);
  });

  it("CA12: toda variável lida em apps/web/src consta no .env.example", () => {
    const example = readFileSync(
      resolve(__dirname, "../../../../.env.example"),
      "utf-8",
    );
    const documented = new Set(
      [...example.matchAll(/^([A-Z][A-Z0-9_]*)=/gm)].map((match) => match[1]),
    );
    const used = new Set<string>();
    for (const file of sourceFiles(resolve(__dirname, ".."))) {
      for (const match of readFileSync(file, "utf-8").matchAll(
        /process\.env\.([A-Z][A-Z0-9_]*)/g,
      )) {
        used.add(match[1] as string);
      }
    }
    const schemaKeys = [
      ...readFileSync(resolve(__dirname, "env.ts"), "utf-8").matchAll(
        /^\s+([A-Z][A-Z0-9_]+):\s*z\./gm,
      ),
    ].map((match) => match[1] as string);
    // NODE_ENV vem do próprio Next.js e do Node, não do .env.
    const runtime = new Set(["NODE_ENV"]);
    for (const name of [...used, ...schemaKeys].filter(
      (name) => !runtime.has(name),
    )) {
      expect(documented, `${name} falta no .env.example`).toContain(name);
    }
    for (const name of [
      "DATABASE_URL",
      "BETTER_AUTH_SECRET",
      "BETTER_AUTH_URL",
      "POSTGRES_USER",
      "POSTGRES_PASSWORD",
      "POSTGRES_DB",
    ]) {
      expect(documented).toContain(name);
    }
    expect(example).not.toMatch(/^BETTER_AUTH_SECRET=.+/m);
  });
});
