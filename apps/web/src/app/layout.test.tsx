import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const cookieValue = vi.hoisted(() => ({
  current: undefined as string | undefined,
}));

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) =>
      name === "theme" && cookieValue.current !== undefined
        ? { value: cookieValue.current }
        : undefined,
  }),
}));

// O tema salvo do usuário, só lido quando não há cookie (SPEC-50 CA8).
const sessionTheme = vi.hoisted(() => ({
  current: undefined as "light" | "dark" | undefined,
  calls: 0,
}));
vi.mock("../server/preferences/session-preferences", () => ({
  readSessionTheme: async () => {
    sessionTheme.calls += 1;
    return sessionTheme.current;
  },
}));

import RootLayout, { metadata } from "./layout";

async function html() {
  return renderToStaticMarkup(await RootLayout({ children: <p>oi</p> }));
}

describe("layout raiz: tema no servidor (CA9)", () => {
  beforeEach(() => {
    cookieValue.current = undefined;
  });

  it('com theme=dark a resposta já traz data-theme="dark"', async () => {
    cookieValue.current = "dark";
    expect(await html()).toContain('<html lang="pt-BR" data-theme="dark">');
  });

  it('com theme=light traz data-theme="light"', async () => {
    cookieValue.current = "light";
    expect(await html()).toContain('data-theme="light"');
  });

  it.each([undefined, "azul", ""])(
    "sem cookie ou com valor inválido (%s) não traz o atributo",
    async (value) => {
      cookieValue.current = value;
      const markup = await html();
      expect(markup).toContain('<html lang="pt-BR">');
      expect(markup).not.toContain("data-theme");
    },
  );
});

describe("layout raiz: tema salvo do usuário (SPEC-50 CA8)", () => {
  beforeEach(() => {
    cookieValue.current = undefined;
    sessionTheme.current = undefined;
    sessionTheme.calls = 0;
  });

  it("sem cookie e com tema salvo, o primeiro quadro usa o tema do banco", async () => {
    sessionTheme.current = "dark";
    expect(await html()).toContain('data-theme="dark"');
  });

  it("com cookie, o cookie vale e o banco nem é consultado", async () => {
    cookieValue.current = "light";
    sessionTheme.current = "dark";
    expect(await html()).toContain('data-theme="light"');
    expect(sessionTheme.calls).toBe(0);
  });

  it("sem cookie e sem sessão (ou com o sistema), não traz o atributo", async () => {
    expect(await html()).not.toContain("data-theme");
  });
});

describe("layout raiz: nome do app (SPEC-32)", () => {
  it("o título padrão é Ankyra", () => {
    expect(metadata.title).toBe("Ankyra");
  });
});
