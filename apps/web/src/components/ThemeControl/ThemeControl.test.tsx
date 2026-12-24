// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";
import { ThemeControl } from "./ThemeControl";

afterEach(() => {
  document.cookie = "theme=; path=/; max-age=0";
  delete document.documentElement.dataset.theme;
});

describe("ThemeControl", () => {
  it("Escuro grava o cookie e o data-theme na hora; Sistema apaga os dois", async () => {
    const user = userEvent.setup();
    render(<ThemeControl />);
    expect(screen.getByRole("radio", { name: "Sistema" })).toBeChecked();
    await user.click(screen.getByRole("radio", { name: "Escuro" }));
    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(document.cookie).toContain("theme=dark");
    await user.click(screen.getByRole("radio", { name: "Sistema" }));
    expect(document.documentElement.dataset.theme).toBeUndefined();
    expect(document.cookie).not.toContain("theme=");
  });

  it("começa na escolha vinda do servidor", () => {
    render(<ThemeControl initial="light" />);
    expect(screen.getByRole("radio", { name: "Claro" })).toBeChecked();
  });

  it("legenda oculta mantém o grupo acessível como Tema (CA1)", () => {
    const { container } = render(<ThemeControl legendHidden />);
    expect(screen.getByRole("group", { name: "Tema" })).toBeInTheDocument();
    expect(container.querySelector("legend")).toHaveClass(/srOnly/);
  });
});
