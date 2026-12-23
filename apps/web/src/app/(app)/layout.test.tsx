// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import AppLayout from "./layout";

vi.mock("next/navigation", () => ({ usePathname: () => "/" }));

afterEach(() => {
  vi.useRealTimers();
});

describe("casca das telas: nome do app (SPEC-32)", () => {
  it("mostra a competência do mês do plano em São Paulo (CA1, RN-03)", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-21T15:00:00Z"));
    render(
      <AppLayout>
        <p>conteúdo</p>
      </AppLayout>,
    );
    expect(screen.getByRole("banner")).toHaveTextContent("dez 2026");
  });

  it("muda a competência quando vira o mês (CA1, RN-03)", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-15T15:00:00Z"));
    render(
      <AppLayout>
        <p>conteúdo</p>
      </AppLayout>,
    );
    expect(screen.getByRole("banner")).toHaveTextContent("nov 2026");
  });

  it("o cabeçalho das telas mostra Ankyra", () => {
    render(
      <AppLayout>
        <p>conteúdo</p>
      </AppLayout>,
    );
    expect(screen.getByRole("banner")).toHaveTextContent("Ankyra");
  });

  it("CA10: o nome do app no cabeçalho leva a /perfil", () => {
    render(
      <AppLayout>
        <p>conteúdo</p>
      </AppLayout>,
    );
    expect(screen.getByRole("link", { name: "Ankyra" })).toHaveAttribute(
      "href",
      "/perfil",
    );
  });
});
