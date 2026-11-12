import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const source = readFileSync(resolve(__dirname, "../../public/sw.js"), "utf-8");
// Sem os comentários, para a varredura olhar só o código.
const code = source.replace(/\/\/.*$/gm, "");

describe("service worker (CA5)", () => {
  it("não usa Cache Storage nem outro armazenamento", () => {
    expect(code).not.toMatch(/\bcaches\b/);
    expect(code).not.toMatch(/cache\.(put|add|addAll)\b/);
    expect(code).not.toMatch(/indexedDB|localStorage/);
  });

  it("não intercepta requisições", () => {
    expect(code).not.toMatch(/["']fetch["']/);
  });

  it("assume o controle ao ativar", () => {
    expect(code).toMatch(/skipWaiting\(\)/);
    expect(code).toMatch(/clients\.claim\(\)/);
  });
});
