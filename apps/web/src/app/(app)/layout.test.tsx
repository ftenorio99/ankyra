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
    expect(screen.getByRole("banner")).not.toHaveTextContent("Âncora");
  });
});
