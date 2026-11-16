// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => undefined }),
}));

import DesignPage from "./page";

describe("/_design (CA3)", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("em desenvolvimento mostra os 13 componentes e o controle de tema", async () => {
    vi.stubEnv("NODE_ENV", "development");
    render(await DesignPage());
    expect(screen.getByRole("banner")).toHaveTextContent("Ankyra");
    expect(
      screen.getByRole("navigation", { name: "Principal" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1 })).toBeInTheDocument();
    expect(screen.getAllByRole("heading", { level: 2 }).length).toBeGreaterThan(
      5,
    );
    expect(screen.getByText("R$ 152.340,00")).toBeInTheDocument();
    expect(screen.getAllByRole("img").length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText("IMA-B 5")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Por que aporte\?/ }),
    ).toHaveAttribute("aria-expanded");
    expect(screen.getByRole("group", { name: "Modo" })).toBeInTheDocument();
    expect(screen.getByLabelText("Quanto vai aportar")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Concluir o mês" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Simular" })).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Informe suas posições" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("group", { name: "Tema" })).toBeInTheDocument();
  });

  it("em produção responde 404", async () => {
    vi.stubEnv("NODE_ENV", "production");
    await expect(DesignPage()).rejects.toThrow(
      /NEXT_HTTP_ERROR_FALLBACK;404|NEXT_NOT_FOUND/,
    );
  });
});
