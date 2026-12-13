import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  userId: null as string | null,
  theme: "system" as "system" | "light" | "dark",
  failing: false,
}));

vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("next/navigation", () => ({ redirect: () => undefined }));
vi.mock("../../db/client", () => ({ getDb: () => ({}) }));
vi.mock("../auth/session", () => ({
  readSessionUserId: async () => state.userId,
}));
vi.mock("./repository", () => ({
  createPreferencesRepository: () => ({
    read: async () => {
      if (state.failing) throw new TypeError("banco fora");
      return {
        theme: state.theme,
        defaultContributionCents: 500_000,
        minOrderCents: 10_000,
        roundLotCents: 1_000,
        reserveCents: 0,
      };
    },
    update: async () => {
      throw new Error("não usado");
    },
  }),
}));

import { readSessionTheme } from "./session-preferences";

describe("readSessionTheme (SPEC-50 CA8)", () => {
  beforeEach(() => {
    state.userId = "user-1";
    state.theme = "system";
    state.failing = false;
  });

  it("sem sessão, não há tema salvo", async () => {
    state.userId = null;
    expect(await readSessionTheme()).toBeUndefined();
  });

  it("com sessão e tema escuro salvo, devolve dark", async () => {
    state.theme = "dark";
    expect(await readSessionTheme()).toBe("dark");
  });

  it("com o sistema salvo, não há tema para o primeiro quadro", async () => {
    state.theme = "system";
    expect(await readSessionTheme()).toBeUndefined();
  });

  it("uma falha do banco vira ausência de tema, sem derrubar o layout", async () => {
    state.failing = true;
    expect(await readSessionTheme()).toBeUndefined();
  });
});
