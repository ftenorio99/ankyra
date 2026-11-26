// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ReadToggle } from "./read-toggle";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));

const fetchMock = vi.fn<typeof fetch>();
const FAILURE = "Não foi possível salvar. Tente de novo.";

describe("botão de leitura (SPEC-78 CA9)", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.resetAllMocks();
  });

  it.each([
    [false, "Não lida.", "Marcar como lida"],
    [true, "Lida.", "Desmarcar"],
  ])("com lida=%s mostra %s e %s", (read, state, button) => {
    render(<ReadToggle slug="01-teste" initialRead={read} />);
    expect(screen.getByText(state)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: button })).toBeEnabled();
  });

  it("fica desabilitado enquanto envia e mostra o novo estado", async () => {
    let answer: (response: Response) => void = () => {};
    fetchMock.mockReturnValue(
      new Promise<Response>((resolve) => {
        answer = resolve;
      }),
    );
    render(<ReadToggle slug="01-teste" initialRead={false} />);
    const button = screen.getByRole("button", { name: "Marcar como lida" });
    await userEvent.click(button);
    expect(button).toBeDisabled();
    await userEvent.click(button);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith("/api/aprender/01-teste/lida", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: '{"read":true}',
    });

    answer(new Response("{}", { status: 200 }));
    expect(await screen.findByText("Lida.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Desmarcar" })).toBeEnabled();
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it.each<[string, () => Promise<Response>]>([
    ["resposta de erro", async () => new Response("{}", { status: 503 })],
    ["falha de rede", () => Promise.reject(new TypeError("rede"))],
  ])("com %s mantém o estado e avisa", async (_, answer) => {
    fetchMock.mockImplementation(answer);
    render(<ReadToggle slug="01-teste" initialRead />);
    await userEvent.click(screen.getByRole("button", { name: "Desmarcar" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(FAILURE);
    expect(screen.getByText("Lida.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Desmarcar" })).toBeEnabled();
    expect(refresh).not.toHaveBeenCalled();
  });
});
