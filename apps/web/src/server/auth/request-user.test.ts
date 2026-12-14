import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeApiKeysRepository } from "../api-keys/fakes";
import { apiKeyPrefix, generateApiKey, hashApiKey } from "../api-keys/key";

const state = vi.hoisted(() => ({
  sessionUserId: null as string | null,
  repository: undefined as unknown,
}));

vi.mock("./session", () => ({
  readSessionUserId: async () => state.sessionUserId,
}));
vi.mock("../../db/client", () => ({ getDb: () => ({}) }));
vi.mock("../api-keys/repository", () => ({
  createApiKeysRepository: () => state.repository,
}));

import { readRequestUserId } from "./request-user";

const KEY = generateApiKey();

const call = (method: string, path: string, authorization?: string) =>
  new Request(`http://localhost${path}`, {
    method,
    headers: authorization ? { authorization } : {},
  });

beforeEach(async () => {
  const { repository } = fakeApiKeysRepository();
  await repository.create({
    userId: "key-owner",
    name: "notebook",
    prefix: apiKeyPrefix(KEY),
    keyHash: hashApiKey(KEY),
    now: new Date(),
  });
  state.repository = repository;
  state.sessionUserId = "session-user";
});

describe("readRequestUserId (SPEC-95 CA7, CA10)", () => {
  it("CA7: com chave válida numa rota liberada, devolve o dono da chave", async () => {
    expect(
      await readRequestUserId(call("GET", "/api/hoje", `Bearer ${KEY}`)),
    ).toBe("key-owner");
  });

  it("sem Bearer, vale a sessão", async () => {
    expect(await readRequestUserId(call("GET", "/api/hoje"))).toBe(
      "session-user",
    );
    expect(await readRequestUserId(call("GET", "/api/hoje", "Basic abc"))).toBe(
      "session-user",
    );
  });

  it("CA10: com Bearer, o cookie nunca vale", async () => {
    const invalid = `Bearer ${generateApiKey()}`;
    expect(
      await readRequestUserId(call("GET", "/api/hoje", invalid)),
    ).toBeNull();
    expect(
      await readRequestUserId(call("PUT", "/api/posicoes", `Bearer ${KEY}`)),
    ).toBeNull();
    expect(
      await readRequestUserId(
        call("GET", "/api/preferencias", `Bearer ${KEY}`),
      ),
    ).toBeNull();
    expect(
      await readRequestUserId(call("GET", "/api/hoje", "Bearer")),
    ).toBeNull();
  });
});
