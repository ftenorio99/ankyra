// @vitest-environment jsdom
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type {
  OrderTaxDto,
  PlanSimulation,
} from "../../../server/contracts/plan";
import { PlanSimulator } from "./plan-simulator";

const navigation = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: navigation.refresh }),
}));

const V2: PlanSimulation = {
  competence: "2026-11",
  planType: "contribution",
  ruleIndicatedType: "contribution",
  ruleReasons: [],
  outsideCalendar: false,
  signalState: "inside",
  contributionCents: 500_000,
  orders: [
    {
      assetClass: "CDI",
      block: "anchor",
      computedCents: 260_241,
      executableCents: 269_000,
      tax: null,
    },
    {
      assetClass: "IMAB5",
      block: "inflation",
      computedCents: 9_639,
      executableCents: 0,
      tax: null,
    },
    {
      assetClass: "IBOV",
      block: "brazil",
      computedCents: 185_542,
      executableCents: 186_000,
      tax: null,
    },
    {
      assetClass: "IRFM",
      block: "brazil",
      computedCents: 44_578,
      executableCents: 45_000,
      tax: null,
    },
  ],
  explanation: {
    aboveTarget: ["IMAB5P", "GLOBAL"],
    zeroedByMinimum: ["IMAB5"],
    addedToAnchorCents: 8_759,
  },
  preferences: { minOrderCents: 10_000, roundLotCents: 1_000 },
  warnings: [],
  estimatedTaxCents: null,
};

function simulationOf(contributionCents: number): PlanSimulation {
  return {
    ...V2,
    contributionCents,
    orders: [
      {
        assetClass: "CDI",
        block: "anchor",
        computedCents: contributionCents,
        executableCents: contributionCents,
        tax: null,
      },
    ],
    explanation: {
      aboveTarget: [],
      zeroedByMinimum: [],
      addedToAnchorCents: 0,
    },
  };
}

function reply(body: PlanSimulation) {
  return Promise.resolve({ ok: true, json: async () => body } as Response);
}

const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  vi.useFakeTimers();
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function renderSimulator(initial = V2) {
  return render(
    <PlanSimulator initial={initial} initialContributionText="5.000,00" />,
  );
}
const field = () => screen.getByLabelText("Quanto você vai aplicar?");
const type = (value: string) =>
  fireEvent.change(field(), { target: { value } });
const advance = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

describe("PlanSimulator", () => {
  it("abre com o campo editável, o modo da regra, a frase, as ordens e a nota de RN-12", () => {
    renderSimulator();
    expect(field()).toHaveValue("5.000,00");
    expect(field()).not.toHaveAttribute("readonly");
    expect(screen.getByRole("radio", { name: "Só aportar" })).toBeChecked();
    expect(
      screen.getByText(
        "Só aportar: compra o que está abaixo do alvo, sem vender nada. É o modo da regra neste mês.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByText("LCI/LCA ou Tesouro Selic")).toBeInTheDocument();
    expect(screen.getByText("R$ 2.690,00")).toBeInTheDocument();
    expect(screen.getByText("BOVA11")).toBeInTheDocument();
    expect(screen.getByText("R$ 1.860,00")).toBeInTheDocument();
    expect(screen.getByText("R$ 450,00")).toBeInTheDocument();
    expect(screen.queryByText("B5P211")).not.toBeInTheDocument();
    expect(screen.getAllByText(/Comprar · /)).toHaveLength(3);
    expect(
      screen.getByText(
        "IB5M11 e WRLD11 estão acima do alvo. Valores abaixo de R$ 100,00 foram somados à Âncora.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText("valores de exemplo")).not.toBeInTheDocument();
    expect(screen.getByText("Antes de concluir")).toBeInTheDocument();
    expect(
      screen.getByText(/O app não envia ordens\. Execute na sua corretora/),
    ).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("troca a frase pelo aviso de RN-10 ao escolher outro modo e a devolve ao voltar", async () => {
    fetchMock.mockImplementation(() => reply(V2));
    renderSimulator();
    fireEvent.click(screen.getByRole("radio", { name: "Rebalancear tudo" }));
    expect(
      screen.getByText(
        "Fora do calendário: este é um mês de aporte. O rebalanceamento integral pode gerar vendas e imposto.",
      ),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("radio", { name: "Só aportar" }));
    expect(
      screen.getByText(/É o modo da regra neste mês\./),
    ).toBeInTheDocument();
    await advance(0);
  });

  it("pede o recálculo 250 ms depois da última tecla, uma só vez, com — na espera", async () => {
    fetchMock.mockImplementation(() => reply(simulationOf(123_400)));
    renderSimulator();
    type("1.2");
    await advance(200);
    type("1.234,00");
    expect(screen.getAllByText("—").length).toBeGreaterThan(0);
    await advance(249);
    expect(fetchMock).not.toHaveBeenCalled();
    await advance(1);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe("/api/plano/simular");
    expect(JSON.parse(String(init?.body))).toEqual({
      contributionCents: 123_400,
      mode: "contribution",
    });
    expect(screen.getByText("R$ 1.234,00")).toBeInTheDocument();
    expect(screen.queryByText("—")).not.toBeInTheDocument();
  });

  it("mostra as mensagens de campo vazio e inválido, sem requisição", async () => {
    renderSimulator();
    type("");
    expect(screen.getByText("Informe o valor.")).toBeInTheDocument();
    expect(
      screen.getByText("Informe um valor para ver as ordens."),
    ).toBeInTheDocument();
    type("abc");
    expect(
      screen.getByText(
        "Valor inválido. Use números, com vírgula para os centavos.",
      ),
    ).toBeInTheDocument();
    await advance(1_000);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("descarta a resposta de uma requisição já substituída", async () => {
    let answerFirst: (value: Response) => void = () => {};
    fetchMock
      .mockImplementationOnce(
        () => new Promise<Response>((resolve) => (answerFirst = resolve)),
      )
      .mockImplementationOnce(() => reply(simulationOf(200_000)));
    renderSimulator();
    type("1.000,00");
    await advance(250);
    type("2.000,00");
    await advance(250);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(screen.getByText("R$ 2.000,00")).toBeInTheDocument();
    await act(async () => {
      answerFirst({
        ok: true,
        json: async () => simulationOf(100_000),
      } as Response);
    });
    expect(screen.getByText("R$ 2.000,00")).toBeInTheDocument();
    expect(screen.queryByText("R$ 1.000,00")).not.toBeInTheDocument();
  });

  it("mostra a falha e devolve as linhas na próxima resposta boa", async () => {
    fetchMock
      .mockImplementationOnce(() => Promise.reject(new TypeError("rede")))
      .mockImplementationOnce(() => reply(simulationOf(300_000)));
    renderSimulator();
    type("1.000,00");
    await advance(250);
    expect(
      screen.getByText("Não foi possível calcular agora. Tente de novo."),
    ).toBeInTheDocument();
    expect(
      screen.queryByText("LCI/LCA ou Tesouro Selic"),
    ).not.toBeInTheDocument();
    type("3.000,00");
    await advance(250);
    expect(screen.getByText("R$ 3.000,00")).toBeInTheDocument();
    expect(
      screen.queryByText("Não foi possível calcular agora. Tente de novo."),
    ).not.toBeInTheDocument();
  });

  it("trata uma resposta de erro do servidor como falha", async () => {
    fetchMock.mockImplementation(() =>
      Promise.resolve({
        ok: false,
        status: 409,
        json: async () => ({}),
      } as Response),
    );
    renderSimulator();
    fireEvent.click(screen.getByRole("radio", { name: "Rebalancear tudo" }));
    await advance(0);
    expect(
      screen.getByText("Não foi possível calcular agora. Tente de novo."),
    ).toBeInTheDocument();
  });

  it("mostra 'Nenhuma ordem neste mês.' quando todas as ordens são zero", () => {
    renderSimulator({
      ...V2,
      orders: [],
      explanation: {
        aboveTarget: [],
        zeroedByMinimum: [],
        addedToAnchorCents: 0,
      },
    });
    expect(screen.getByText("Nenhuma ordem neste mês.")).toBeInTheDocument();
  });

  it("mostra vendas como 'Vender' com o valor absoluto", () => {
    renderSimulator({
      ...V2,
      planType: "rebalance",
      ruleIndicatedType: "rebalance",
      ruleReasons: ["calendar", "state-change"],
      orders: [
        {
          assetClass: "GLOBAL",
          block: "world",
          computedCents: -1_460_000,
          executableCents: -1_460_000,
          tax: null,
        },
      ],
    });
    expect(screen.getByText("Vender · Mundo")).toBeInTheDocument();
    expect(screen.getByText("R$ 14.600,00")).toBeInTheDocument();
    expect(
      screen.getByText(
        "Rebalancear tudo: compra e vende para voltar aos pesos-alvo. É o modo da regra neste mês, por fechamento de trimestre e mudança no sinal dos juros.",
      ),
    ).toBeInTheDocument();
  });
});

describe("PlanSimulator: imposto estimado (CA13, RN-15)", () => {
  const TAX_NOTE = "Estimativa. Confira com o seu preço médio.";
  const NO_TAX = {
    estimatedCents: null,
    exemptCents: 0,
    notCalculatedCents: 0,
    missingData: [],
  };
  const TAX_TEXT =
    /Imposto estimado|isenta|o app não calcula\.|Sem dados para estimar/;

  function withSale(tax: Partial<OrderTaxDto>): PlanSimulation {
    return {
      ...V2,
      planType: "rebalance",
      ruleIndicatedType: "rebalance",
      orders: [
        {
          assetClass: "IBOV",
          block: "brazil",
          computedCents: -200_000,
          executableCents: -200_000,
          tax: { ...NO_TAX, ...tax },
        },
      ],
    };
  }
  const sentences = () =>
    screen.queryAllByText(TAX_TEXT).map((element) => element.textContent);

  it("RN-15: venda com estimativa mostra o valor e a nota", () => {
    renderSimulator(withSale({ estimatedCents: 6_000 }));
    expect(sentences()).toEqual(["Imposto estimado: R$ 60,00"]);
    expect(screen.getByText(TAX_NOTE)).toBeInTheDocument();
  });

  it("RN-15: estimativa zero aparece como R$ 0,00", () => {
    renderSimulator(withSale({ estimatedCents: 0 }));
    expect(sentences()).toEqual(["Imposto estimado: R$ 0,00"]);
    expect(screen.getByText(TAX_NOTE)).toBeInTheDocument();
  });

  it("RN-15: venda só isenta mostra a frase, sem a nota", () => {
    renderSimulator(withSale({ exemptCents: 200_000 }));
    expect(sentences()).toEqual(["LCI/LCA: isenta."]);
    expect(screen.queryByText(TAX_NOTE)).not.toBeInTheDocument();
  });

  it("RN-15: venda mista mostra as frases na ordem", () => {
    renderSimulator(
      withSale({
        estimatedCents: 600,
        exemptCents: 100,
        notCalculatedCents: 100,
        missingData: [{ code: "BOVA11", missing: ["quantity"] }],
      }),
    );
    expect(sentences()).toEqual([
      "Imposto estimado: R$ 6,00",
      "LCI/LCA: isenta.",
      "Outros títulos: o app não calcula.",
      "Sem dados para estimar BOVA11: informe quantidade e preço médio em Posições.",
    ]);
  });

  it.each([
    [["BOVA11", "IBOB11"], "BOVA11 e IBOB11"],
    [["BOVA11", "IBOB11", "WRLD11"], "BOVA11, IBOB11 e WRLD11"],
  ])("RN-15: sem dados, une os códigos %s", (codes, joined) => {
    renderSimulator(
      withSale({
        missingData: codes.map((code) => ({
          code,
          missing: ["averagePrice" as const],
        })),
      }),
    );
    expect(sentences()).toEqual([
      `Sem dados para estimar ${joined}: informe quantidade e preço médio em Posições.`,
    ]);
    expect(screen.queryByText(TAX_NOTE)).not.toBeInTheDocument();
  });

  it("RN-15: durante o recálculo nenhuma frase de imposto aparece", async () => {
    fetchMock.mockImplementation(() => new Promise<Response>(() => {}));
    renderSimulator(withSale({ estimatedCents: 6_000, exemptCents: 100 }));
    type("1.000,00");
    expect(sentences()).toEqual([]);
    expect(screen.queryByText(TAX_NOTE)).not.toBeInTheDocument();
    await advance(250);
    expect(sentences()).toEqual([]);
  });

  it("RN-15: compras não têm texto de imposto", () => {
    renderSimulator();
    expect(sentences()).toEqual([]);
    expect(screen.queryByText(TAX_NOTE)).not.toBeInTheDocument();
  });
});

describe("PlanSimulator: aporte sugerido pelo saldo (SPEC-114 CA12)", () => {
  const SUGGESTION = {
    status: "available" as const,
    suggestedCents: 449_900,
    availableCashCents: 800_000,
    reserveCents: 200_000,
    dueObligationsCents: 150_050,
    obligationsConsidered: true,
    obligationsIncomplete: false,
    syncedAt: "2026-12-12T12:00:00.000Z",
  };

  function renderWithSuggestion() {
    return render(
      <PlanSimulator
        initial={V2}
        initialContributionText="5.000,00"
        suggestion={SUGGESTION}
        now="2026-12-13T12:00:00.000Z"
      />,
    );
  }
  const useButton = () =>
    screen.getByRole("button", { name: "Usar R$ 4.499 como aporte" });

  it("RN-27: ao abrir, o campo tem o aporte padrão e nada é pedido", async () => {
    renderWithSuggestion();
    expect(field()).toHaveValue("5.000,00");
    await advance(1_000);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("RN-27: 'Usar' copia 4.499,00 para o campo e recalcula na hora, sem a espera", async () => {
    fetchMock.mockImplementation(() => reply(simulationOf(449_900)));
    renderWithSuggestion();
    fireEvent.click(useButton());
    expect(field()).toHaveValue("4.499,00");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(JSON.parse(String(fetchMock.mock.calls[0]![1]?.body))).toEqual({
      contributionCents: 449_900,
      mode: "contribution",
    });
    await advance(0);
    expect(screen.getByText("R$ 4.499,00")).toBeInTheDocument();
  });

  it("RN-27: 'Usar' cancela o pedido pendente da digitação", async () => {
    fetchMock.mockImplementation(() => reply(simulationOf(449_900)));
    renderWithSuggestion();
    type("1.234,00");
    fireEvent.click(useButton());
    await advance(1_000);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(field()).toHaveValue("4.499,00");
  });

  it("RN-27: depois de 'Usar', o valor digitado fica e nada o troca", async () => {
    fetchMock.mockImplementation(async (_url, init) =>
      reply(simulationOf(JSON.parse(String(init?.body)).contributionCents)),
    );
    renderWithSuggestion();
    type("2.000,00");
    await advance(1_000);
    expect(field()).toHaveValue("2.000,00");
    fireEvent.click(useButton());
    await advance(0);
    type("1.000,00");
    await advance(1_000);
    expect(field()).toHaveValue("1.000,00");
    expect(screen.getByText("R$ 1.000,00")).toBeInTheDocument();
  });
});
