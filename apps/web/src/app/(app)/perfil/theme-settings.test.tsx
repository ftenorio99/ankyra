// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ThemeSettings } from "./theme-settings";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  document.cookie = "theme=; path=/; max-age=0";
  delete document.documentElement.dataset.theme;
});

describe("ThemeSettings (SPEC-50 CA7)", () => {
  it("CA7: escolher Escuro aplica o tema, grava o cookie e faz PATCH com o tema", async () => {
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(new Response("{}", { status: 200 }));
    const user = userEvent.setup();
    render(<ThemeSettings />);
    await user.click(screen.getByRole("radio", { name: "Escuro" }));
    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(document.cookie).toContain("theme=dark");
    await waitFor(() => expect(fetchSpy).toHaveBeenCalledTimes(1));
    const [url, init] = fetchSpy.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("/api/preferencias");
    expect(JSON.parse(init.body as string)).toEqual({ theme: "dark" });
  });

  it("CA7: se o PATCH falhar, mostra a mensagem e mantém a escolha", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response("{}", { status: 503 }),
    );
    const user = userEvent.setup();
    render(<ThemeSettings />);
    await user.click(screen.getByRole("radio", { name: "Claro" }));
    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent(
        "Não foi possível salvar o tema agora. Tente de novo.",
      ),
    );
    expect(screen.getByRole("radio", { name: "Claro" })).toBeChecked();
  });
});
