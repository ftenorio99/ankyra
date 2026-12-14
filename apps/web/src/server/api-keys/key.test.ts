import { describe, expect, it } from "vitest";
import {
  apiKeyPrefix,
  generateApiKey,
  hashApiKey,
  isApiKeyFormat,
  readBearer,
} from "./key";

describe("chave de API (SPEC-95 CA1, CA3)", () => {
  it("CA1: ank_ + 43 caracteres base64url, e o prefixo são os 8 primeiros", () => {
    const key = generateApiKey();
    expect(key).toMatch(/^ank_[A-Za-z0-9_-]{43}$/);
    expect(isApiKeyFormat(key)).toBe(true);
    expect(apiKeyPrefix(key)).toBe(key.slice(0, 8));
    expect(generateApiKey()).not.toBe(key);
  });

  it("CA3: o hash é um SHA-256 hexadecimal que não contém a chave", () => {
    const key = generateApiKey();
    const hash = hashApiKey(key);
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(hash).not.toContain(key);
    expect(hashApiKey(key)).toBe(hash);
  });

  it.each([
    "",
    "ank_",
    "ank_curta",
    `ank_${"a".repeat(44)}`,
    `xyz_${"a".repeat(43)}`,
  ])("CA8: %j não tem o formato de uma chave", (value) => {
    expect(isApiKeyFormat(value)).toBe(false);
  });
});

describe("readBearer", () => {
  const read = (authorization?: string) =>
    readBearer(
      new Headers(authorization === undefined ? {} : { authorization }),
    );

  it("devolve o valor do Bearer, e vazio quando o esquema vem sem valor", () => {
    expect(read("Bearer abc")).toBe("abc");
    expect(read("bearer   abc ")).toBe("abc");
    expect(read("Bearer")).toBe("");
  });

  it("CA11: sem cabeçalho ou com outro esquema, não há Bearer", () => {
    expect(read()).toBeUndefined();
    expect(read("Basic dXNlcjpzZW5oYQ==")).toBeUndefined();
    expect(read("Bearerabc")).toBeUndefined();
  });
});
