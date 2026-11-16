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

describe("layout raiz: nome do app (SPEC-32)", () => {
  it("o título padrão é Ankyra", () => {
    expect(metadata.title).toBe("Ankyra");
  });
});
