// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PlanPreferencesForm } from "./plan-preferences-form";

const INITIAL = {
  defaultContributionCents: 500_000,
  reserveCents: 0,
  minOrderCents: 10_000,
  roundLotCents: 1_000,
};

function typeIn(label: RegExp, value: string) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
}

describe("PlanPreferencesForm (SPEC-50 CA9)", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("CA9: salvar envia só os quatro campos em centavos", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(
        JSON.stringify({
          ...INITIAL,
          defaultContributionCents: 300_050,
          theme: "system",
        }),
        { status: 200 },
      ),
    );
    render(<PlanPreferencesForm initial={INITIAL} />);
    typeIn(/Aporte padrão/, "3.000,50");
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent(
        "Preferências salvas.",
      ),
    );
    const [url, init] = fetchSpy.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("/api/preferencias");
    expect(init.method).toBe("PATCH");
    expect(JSON.parse(init.body as string)).toEqual({
      defaultContributionCents: 300_050,
      reserveCents: 0,
      minOrderCents: 10_000,
      roundLotCents: 1_000,
    });
  });

  it("CA9: campo vazio ou fora do formato mostra a mensagem e não envia nada", () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    render(<PlanPreferencesForm initial={INITIAL} />);
    typeIn(/Ordem mínima/, "");
    typeIn(/Aporte padrão/, "12,345");
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    expect(
      screen.getAllByText(
        "Valor inválido. Use números, com vírgula para os centavos.",
      ),
    ).toHaveLength(2);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("CA9: múltiplo de arredondamento zero não é aceito no cliente", () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    render(<PlanPreferencesForm initial={INITIAL} />);
    typeIn(/Múltiplo de arredondamento/, "0,00");
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    expect(
      screen.getByText(
        "Valor inválido. Use números, com vírgula para os centavos.",
      ),
    ).toBeInTheDocument();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("CA9: falha do servidor mostra a mensagem e mantém os valores digitados", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response("{}", { status: 503 }),
    );
    render(<PlanPreferencesForm initial={INITIAL} />);
    typeIn(/Ordem mínima/, "250,00");
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent(
        "Não foi possível salvar agora. Tente de novo.",
      ),
    );
    expect(screen.getByLabelText(/Ordem mínima/)).toHaveValue("250,00");
  });
});

describe("PlanPreferencesForm: reserva (SPEC-114 CA7)", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("CA7: abre com a reserva salva, envia reserveCents e reescreve os textos com a resposta", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(
        JSON.stringify({
          ...INITIAL,
          reserveCents: 250_050,
          theme: "system",
        }),
        { status: 200 },
      ),
    );
    render(
      <PlanPreferencesForm initial={{ ...INITIAL, reserveCents: 200_000 }} />,
    );
    expect(screen.getByLabelText(/Reserva/)).toHaveValue("2.000,00");
    typeIn(/Reserva/, "2500,5");
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent(
        "Preferências salvas.",
      ),
    );
    const [, init] = fetchSpy.mock.calls[0] as [string, RequestInit];
    expect(JSON.parse(init.body as string).reserveCents).toBe(250_050);
    expect(screen.getByLabelText(/Reserva/)).toHaveValue("2.500,50");
  });

  it("CA7: reserva zero é aceita", async () => {
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(
        new Response(JSON.stringify({ ...INITIAL }), { status: 200 }),
      );
    render(
      <PlanPreferencesForm initial={{ ...INITIAL, reserveCents: 100_000 }} />,
    );
    typeIn(/Reserva/, "0");
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(fetchSpy).toHaveBeenCalledTimes(1));
    const [, init] = fetchSpy.mock.calls[0] as [string, RequestInit];
    expect(JSON.parse(init.body as string).reserveCents).toBe(0);
  });

  it.each(["", "-10", "12,345", "abc"])(
    "CA7: reserva %j mostra a mensagem e não envia nada",
    (value) => {
      const fetchSpy = vi.spyOn(globalThis, "fetch");
      render(<PlanPreferencesForm initial={INITIAL} />);
      typeIn(/Reserva/, value);
      fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
      expect(
        screen.getByText(
          "Valor inválido. Use números, com vírgula para os centavos.",
        ),
      ).toBeInTheDocument();
      expect(screen.getByLabelText(/Reserva/)).toHaveAttribute(
        "aria-invalid",
        "true",
      );
      expect(fetchSpy).not.toHaveBeenCalled();
    },
  );
});
