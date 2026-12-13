// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { ContributionSuggestionDto } from "../../../server/contracts/plan";
import { ContributionSuggestion } from "./contribution-suggestion";

const NOW = new Date("2026-12-13T12:00:00-03:00");
const SYNCED = "2026-12-12T09:00:00-03:00";

const AVAILABLE: ContributionSuggestionDto = {
  status: "available",
  suggestedCents: 600_000,
  availableCashCents: 800_000,
  reserveCents: 200_000,
  dueObligationsCents: null,
  obligationsConsidered: false,
  obligationsIncomplete: false,
  syncedAt: SYNCED,
};

function renderLine(suggestion: ContributionSuggestionDto | null) {
  const onUse = vi.fn();
  const view = render(
    <ContributionSuggestion suggestion={suggestion} now={NOW} onUse={onUse} />,
  );
  return { onUse, view };
}

describe("ContributionSuggestion (SPEC-114 CA11)", () => {
  it("RN-27: sem obrigações, mostra a sugestão, o botão e a conta com 'obrigações não consideradas'", () => {
    const { onUse } = renderLine(AVAILABLE);
    expect(
      screen.getByText(/^Sugerido pelo saldo: R\$ 6\.000/),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "Caixa R$ 8.000 − reserva R$ 2.000 · obrigações não consideradas · sincronizado em 12/12",
      ),
    ).toBeInTheDocument();
    const button = screen.getByRole("button", {
      name: "Usar R$ 6.000 como aporte",
    });
    expect(button).toHaveTextContent("Usar");
    fireEvent.click(button);
    expect(onUse).toHaveBeenCalledWith(600_000);
  });

  it("RN-27: com obrigações, mostra a conta completa com centavos só onde há", () => {
    renderLine({
      ...AVAILABLE,
      suggestedCents: 449_900,
      dueObligationsCents: 150_050,
      obligationsConsidered: true,
      obligationsIncomplete: false,
    });
    expect(
      screen.getByText(/^Sugerido pelo saldo: R\$ 4\.499/),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "Caixa R$ 8.000 − reserva R$ 2.000 − obrigações R$ 1.500,50 · sincronizado em 12/12",
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Usar R$ 4.499 como aporte" }),
    ).toBeInTheDocument();
  });

  it("RN-30: obrigação sem valor mostra o aviso junto da conta com o total conhecido", () => {
    renderLine({
      ...AVAILABLE,
      suggestedCents: 400_000,
      availableCashCents: 500_000,
      reserveCents: 0,
      dueObligationsCents: 100_000,
      obligationsConsidered: true,
      obligationsIncomplete: true,
    });
    expect(
      screen.getByText(/^Sugerido pelo saldo: R\$ 4\.000/),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "Caixa R$ 5.000 − reserva R$ 0 − obrigações R$ 1.000 · sincronizado em 12/12",
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "Há obrigações sem valor informado; o desconto pode ser maior.",
      ),
    ).toBeInTheDocument();
  });

  it("RN-30: obrigações completas não mostram o aviso", () => {
    renderLine({
      ...AVAILABLE,
      dueObligationsCents: 100_000,
      obligationsConsidered: true,
    });
    expect(screen.queryByText(/sem valor informado/)).not.toBeInTheDocument();
  });

  it("RN-27: sugestão zero mantém a linha, a conta e o botão", () => {
    renderLine({
      ...AVAILABLE,
      suggestedCents: 0,
      availableCashCents: 150_000,
    });
    expect(screen.getByText(/^Sugerido pelo saldo: R\$ 0/)).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Usar R$ 0 como aporte" }),
    ).toBeInTheDocument();
  });

  it("RN-26: caixa antigo mostra o motivo, sem botão", () => {
    renderLine({ status: "stale", syncedAt: "2026-12-01T10:00:00-03:00" });
    expect(
      screen.getByText(
        "Sem sugestão pelo saldo: o caixa foi sincronizado em 01/12, há mais de 7 dias.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("RN-26: data de outro ano sai com o ano", () => {
    renderLine({ status: "stale", syncedAt: "2025-12-01T10:00:00-03:00" });
    expect(
      screen.getByText(/sincronizado em 01\/12\/2025/),
    ).toBeInTheDocument();
  });

  it("RN-26: sem conta de depósito mostra o motivo, sem botão", () => {
    renderLine({ status: "no_accounts" });
    expect(
      screen.getByText(
        "Sem sugestão pelo saldo: nenhuma conta de depósito sincronizada.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("sem conexão (null) não mostra nada", () => {
    const { view } = renderLine(null);
    expect(view.container).toBeEmptyDOMElement();
  });

  it("RN-27: nenhum texto da linha usa 'recomend', 'ideal', 'deveria' ou 'sugerimos'", () => {
    const cases: ContributionSuggestionDto[] = [
      AVAILABLE,
      { ...AVAILABLE, dueObligationsCents: 0, obligationsConsidered: true },
      {
        ...AVAILABLE,
        dueObligationsCents: 0,
        obligationsConsidered: true,
        obligationsIncomplete: true,
      },
      { status: "stale", syncedAt: SYNCED },
      { status: "no_accounts" },
    ];
    for (const suggestion of cases) {
      const { view } = renderLine(suggestion);
      const text = (view.container.textContent ?? "").toLowerCase();
      for (const word of ["recomend", "ideal", "deveria", "sugerimos"]) {
        expect(text).not.toContain(word);
      }
      view.unmount();
    }
  });
});
