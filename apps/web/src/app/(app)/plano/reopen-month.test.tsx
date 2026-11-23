// @vitest-environment jsdom
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ReopenMonth } from "./reopen-month";

const navigation = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: navigation.refresh }),
}));

const fetchMock = vi.fn();

beforeEach(() => {
  fetchMock.mockReset();
  navigation.refresh.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("Reabrir o mês", () => {
  it("CA16: pede confirmação e 'Cancelar' volta ao botão sem requisição", () => {
    render(<ReopenMonth competence="2026-11" />);
    fireEvent.click(screen.getByRole("button", { name: "Reabrir o mês" }));
    expect(
      screen.getByText(
        "O fechamento fica no histórico, marcado como reaberto, e o plano volta a ser calculado.",
      ),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(
      screen.getByRole("button", { name: "Reabrir o mês" }),
    ).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("CA16: 'Confirmar reabertura' envia uma requisição e, com 200, atualiza a página", async () => {
    fetchMock.mockResolvedValue(new Response("{}", { status: 200 }));
    render(<ReopenMonth competence="2026-11" />);
    fireEvent.click(screen.getByRole("button", { name: "Reabrir o mês" }));
    fireEvent.click(
      screen.getByRole("button", { name: "Confirmar reabertura" }),
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      "/api/plano/fechamentos/2026-11/reabrir",
    );
    await waitFor(() => expect(navigation.refresh).toHaveBeenCalledTimes(1));
  });

  it("CA16: falha mostra a mensagem e mantém a confirmação disponível", async () => {
    fetchMock.mockResolvedValue(new Response("{}", { status: 503 }));
    render(<ReopenMonth competence="2026-11" />);
    fireEvent.click(screen.getByRole("button", { name: "Reabrir o mês" }));
    await act(async () => {
      fireEvent.click(
        screen.getByRole("button", { name: "Confirmar reabertura" }),
      );
    });
    expect(
      await screen.findByText("Não foi possível reabrir agora. Tente de novo."),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Confirmar reabertura" }),
    ).toBeEnabled();
    expect(navigation.refresh).not.toHaveBeenCalled();
  });
});
