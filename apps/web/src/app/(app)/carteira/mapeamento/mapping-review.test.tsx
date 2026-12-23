// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { InvestmentReviewDto } from "../../../../server/contracts/open-finance";
import { MappingReview } from "./mapping-review";

const navigation = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: navigation.refresh }),
}));

function dto(
  overrides: Partial<InvestmentReviewDto> = {},
): InvestmentReviewDto {
  return {
    id: "11111111-1111-4111-8111-111111111111",
    connectionId: "22222222-2222-4222-8222-222222222222",
    connectorName: "Itaú",
    sourceInvestmentId: "src-1",
    code: "CDB1",
    name: "CDB Banco Inter",
    type: "FIXED_INCOME",
    subtype: "CDB",
    balanceCents: 100_000,
    amountOriginalCents: 100_000,
    currencyCode: "BRL",
    mappingStatus: "suggested",
    mappingSource: "automatic",
    assetClass: null,
    suggestedAssetClass: "CDI",
    observedAt: "2026-12-09T12:00:00.000Z",
    ...overrides,
  };
}

beforeEach(() => {
  navigation.refresh.mockReset();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("MappingReview (SPEC-84)", () => {
  it("sem investimentos exibe estado vazio com link para Carteira (CA7)", () => {
    render(<MappingReview initialInvestments={[]} />);
    expect(
      screen.getByText(/Nenhum investimento sincronizado/),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /Voltar para a Carteira/ }),
    ).toHaveAttribute("href", "/carteira");
  });

  it("confirma sugestão com 1 clique e altera pendente para fora da estratégia (CA6)", async () => {
    const user = userEvent.setup();
    const suggested = dto({
      id: "11111111-1111-4111-8111-111111111111",
      name: "CDB Inter",
      mappingStatus: "suggested",
      suggestedAssetClass: "CDI",
    });
    const pending = dto({
      id: "11111111-1111-4111-8111-111111111112",
      name: "COE Alpha",
      code: "COE-1",
      mappingStatus: "pending",
      suggestedAssetClass: null,
    });

    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            investment: {
              ...suggested,
              mappingStatus: "mapped",
              mappingSource: "manual",
              assetClass: "CDI",
              suggestedAssetClass: null,
            },
          }),
          { status: 200 },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            investment: {
              ...pending,
              mappingStatus: "outside_strategy",
              mappingSource: "manual",
              assetClass: null,
              suggestedAssetClass: null,
            },
          }),
          { status: 200 },
        ),
      );

    render(<MappingReview initialInvestments={[suggested, pending]} />);

    await user.click(screen.getByRole("button", { name: "Confirmar CDI" }));
    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      `/api/open-finance/investimentos/${suggested.id}`,
      expect.objectContaining({
        method: "PATCH",
        body: JSON.stringify({ mappingStatus: "mapped", assetClass: "CDI" }),
      }),
    );
    expect(screen.getByText("Mapeado: CDI")).toBeInTheDocument();
    expect(navigation.refresh).toHaveBeenCalledTimes(1);

    await user.selectOptions(
      screen.getByLabelText("Classe para COE Alpha"),
      "outside_strategy",
    );
    const saveButtons = screen.getAllByRole("button", { name: "Salvar" });
    await user.click(saveButtons[0]!);
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      `/api/open-finance/investimentos/${pending.id}`,
      expect.objectContaining({
        method: "PATCH",
        body: JSON.stringify({
          mappingStatus: "outside_strategy",
          assetClass: null,
        }),
      }),
    );
    expect(
      screen.getByText("Fora da estratégia", { selector: "span" }),
    ).toBeInTheDocument();
    expect(navigation.refresh).toHaveBeenCalledTimes(2);
  });

  it("exibe erro acessível quando a API falha sem perder o item", async () => {
    const user = userEvent.setup();
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          erro: { codigo: "mapeamento-invalido", mensagem: "Falha simulada." },
        }),
        { status: 400 },
      ),
    );
    render(<MappingReview initialInvestments={[dto()]} />);
    await user.click(screen.getByRole("button", { name: "Confirmar CDI" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Falha simulada.");
    expect(screen.getByText("CDB Banco Inter")).toBeInTheDocument();
    expect(navigation.refresh).not.toHaveBeenCalled();
  });
});
