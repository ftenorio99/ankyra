// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import ProfilePage from "./page";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), refresh: vi.fn() }),
}));

// O Perfil lê as preferências da sessão no servidor (SPEC-50).
const session = vi.hoisted(() => ({ prefs: null as unknown }));
vi.mock("../../../server/preferences/session-preferences", () => ({
  loadSessionPreferences: async () => session.prefs,
}));

vi.mock("../../../server/api-keys/session-keys", () => ({
  loadSessionApiKeys: async () => [],
}));

const PREFS = {
  theme: "dark",
  defaultContributionCents: 500_000,
  minOrderCents: 10_000,
  roundLotCents: 1_000,
  reserveCents: 200_000,
  methodologyVersion: "v1",
};

async function renderWith(prefs: unknown = PREFS) {
  session.prefs = prefs;
  render(await ProfilePage());
}

describe("Perfil (SPEC-50 CA6, CA12)", () => {
  it("CA6: mostra as seções, a versão da metodologia e o aviso do rodapé", async () => {
    await renderWith();
    for (const label of ["Tema", "Plano", "Metodologia", "Avisos"]) {
      expect(screen.getByRole("heading", { name: label })).toBeInTheDocument();
    }
    expect(screen.getByText("Metodologia v1")).toBeInTheDocument();
    expect(
      screen.getByText(
        "O Ankyra registra uma metodologia pessoal em teste. Não é recomendação de investimento.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Exportar/)).toBeNull();
  });

  it("CA6: os campos mostram os valores gravados", async () => {
    await renderWith();
    expect(screen.getByLabelText(/Aporte padrão/)).toHaveValue("5.000,00");
    expect(screen.getByLabelText(/Ordem mínima/)).toHaveValue("100,00");
    expect(screen.getByLabelText(/Múltiplo de arredondamento/)).toHaveValue(
      "10,00",
    );
  });

  it("SPEC-114 CA7: a reserva abre com o valor salvo, depois do aporte padrão, com a nota", async () => {
    await renderWith();
    const reserve = screen.getByLabelText(/Reserva/);
    expect(reserve).toHaveValue("2.000,00");
    expect(reserve).toHaveAccessibleDescription(
      "Valor que fica na conta e não entra no aporte sugerido pelo saldo.",
    );
    const inputs = screen.getAllByRole("textbox").map((input) => input.id);
    expect(inputs.indexOf("reserveCents")).toBe(
      inputs.indexOf("defaultContributionCents") + 1,
    );
  });

  it("SPEC-119 CA12: a seção Open Finance, antes de Avisos, leva aos eventos", async () => {
    await renderWith();
    const headings = screen
      .getAllByRole("heading", { level: 2 })
      .map((heading) => heading.textContent);
    expect(headings.indexOf("Open Finance")).toBe(
      headings.indexOf("Avisos") - 1,
    );
    const link = screen.getByRole("link", {
      name: /Eventos do Open Finance/,
    });
    expect(link).toHaveAttribute("href", "/perfil/eventos");
    expect(link).toHaveTextContent("Eventos do Open Finance →");
  });

  it("SPEC-81 CA7: não tem link 'por quê?'", async () => {
    await renderWith();
    expect(screen.queryByRole("link", { name: /^Por quê\?/ })).toBeNull();
  });

  it("CA12: o botão Sair é o da casca das telas", async () => {
    await renderWith();
    expect(screen.getByRole("button", { name: "Sair" })).toBeInTheDocument();
  });
});
