// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import AppLayout from "./layout";

vi.mock("next/navigation", () => ({ usePathname: () => "/" }));

describe("casca das telas: nome do app (SPEC-32)", () => {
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
