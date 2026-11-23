// @vitest-environment jsdom
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CompletionChecklist } from "./completion-checklist";

const navigation = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: navigation.refresh }),
}));

const fetchMock = vi.fn();

function renderChecklist(
  overrides: Partial<Parameters<typeof CompletionChecklist>[0]> = {},
) {
  return render(
    <CompletionChecklist
      competence="2026-11"
      ready
      contributionCents={500_000}
      mode="contribution"
      {...overrides}
    />,
  );
}

const boxes = () => screen.getAllByRole("checkbox");
const button = () => screen.getByRole("button", { name: "Concluir o mês" });
const markAll = () => boxes().forEach((box) => fireEvent.click(box));

beforeEach(() => {
  fetchMock.mockReset();
  navigation.refresh.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("Antes de concluir", () => {
  it("CA13: as três caixas começam desmarcadas e o botão desabilitado", () => {
    renderChecklist();
    expect(boxes()).toHaveLength(3);
    boxes().forEach((box) => expect(box).not.toBeChecked());
    expect(button()).toBeDisabled();
  });

  it("CA13: o botão só habilita com as três marcadas, campo válido e simulação pronta", () => {
    const { rerender } = renderChecklist();
    markAll();
    expect(button()).toBeEnabled();

    rerender(
      <CompletionChecklist
        competence="2026-11"
        ready={false}
        contributionCents={500_000}
        mode="contribution"
      />,
    );
    expect(button()).toBeDisabled();

    rerender(
      <CompletionChecklist
        competence="2026-11"
        ready
        contributionCents={null}
        mode="contribution"
      />,
    );
    expect(button()).toBeDisabled();
  });

  it("CA14: um clique envia uma só requisição com competência, aporte e modo; 201 atualiza a página", async () => {
    fetchMock.mockResolvedValue(new Response("{}", { status: 201 }));
    renderChecklist({ mode: "rebalance" });
    markAll();
    fireEvent.click(button());
    fireEvent.click(button());

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("/api/plano/concluir");
    expect(JSON.parse(String(init.body))).toEqual({
      competence: "2026-11",
      contributionCents: 500_000,
      mode: "rebalance",
    });
    await waitFor(() => expect(navigation.refresh).toHaveBeenCalledTimes(1));
    expect(button()).toBeDisabled();
  });

  it("CA14: 409 competencia-diferente mostra a frase de mês mudado e mantém as caixas", async () => {
    fetchMock.mockResolvedValue(
      new Response(
        JSON.stringify({ erro: { codigo: "competencia-diferente" } }),
        { status: 409 },
      ),
    );
    renderChecklist();
    markAll();
    fireEvent.click(button());
    expect(
      await screen.findByText(
        "O mês mudou. Recarregue a página para ver o plano do mês novo.",
      ),
    ).toBeInTheDocument();
    boxes().forEach((box) => expect(box).toBeChecked());
    expect(button()).toBeEnabled();
  });

  it("CA14: outra falha mostra a mensagem genérica e volta a habilitar o botão", async () => {
    fetchMock.mockRejectedValue(new Error("rede"));
    renderChecklist();
    markAll();
    await act(async () => fireEvent.click(button()));
    expect(
      await screen.findByText(
        "Não foi possível concluir agora. Tente de novo.",
      ),
    ).toBeInTheDocument();
    boxes().forEach((box) => expect(box).toBeChecked());
    expect(button()).toBeEnabled();
    expect(navigation.refresh).not.toHaveBeenCalled();
  });

  it("CA14: 409 plano-bloqueado atualiza a página para mostrar o bloqueio", async () => {
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ erro: { codigo: "plano-bloqueado" } }), {
        status: 409,
      }),
    );
    renderChecklist();
    markAll();
    fireEvent.click(button());
    await waitFor(() => expect(navigation.refresh).toHaveBeenCalledTimes(1));
  });
});
