// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type {
  FinancesDto,
  HealthDto,
} from "../../../server/contracts/finances";
import FinancesPage from "./page";

const NOW = new Date("2026-12-13T12:00:00Z");
const RECENT = "2026-12-12T12:00:00.000Z";

const OK_RESOURCES: HealthDto["resources"] = {
  accounts: "ok",
  creditCards: "ok",
  loans: "ok",
  transactions: "ok",
};

function finances(overrides: Partial<FinancesDto> = {}): FinancesDto {
  return {
    caixa: { totalCents: 100_000, syncedAt: RECENT, stale: false, accounts: 1 },
    cartoes: {
      items: [
        {
          id: "c1",
          name: "Cartão Azul",
          usedLimitCents: 399_950,
          creditLimitCents: 500_000,
          usageBasisPoints: 7999,
          billCents: 450_000,
          billTotalCents: 450_000,
          dueDate: "2026-12-18",
          closingDate: "2026-12-08",
          state: "upcoming",
          observedAt: RECENT,
        },
        {
          id: "c2",
          name: "Cartão Zerado",
          usedLimitCents: 0,
          creditLimitCents: 100_000,
          usageBasisPoints: 0,
          billCents: 0,
          billTotalCents: 0,
          dueDate: "2026-12-05",
          closingDate: "2026-11-25",
          state: "settled",
          observedAt: RECENT,
        },
      ],
    },
    emprestimos: {
      state: "incomplete",
      notice:
        "Há empréstimo com dados incompletos: saldo devedor, parcela ou vencimento não informados pela instituição.",
      authorizationNeeded: false,
      syncedAt: RECENT,
      totalOutstandingCents: 2_000_000,
      totalInstallmentCents: null,
      incompleteCount: 1,
      items: [
        {
          id: "l1",
          productName: "Crédito pessoal",
          outstandingBalanceCents: 2_000_000,
          installmentCents: 90_000,
          nextDueDate: "2026-12-10",
          maturityDate: null,
          interestRate: null,
          settled: false,
          missing: [],
        },
        {
          id: "l2",
          productName: "Financiamento",
          outstandingBalanceCents: 0,
          installmentCents: null,
          nextDueDate: null,
          maturityDate: null,
          interestRate: null,
          settled: true,
          missing: ["installment", "next_due_date"],
        },
      ],
    },
    mes: {
      current: {
        competence: "2026-12",
        inflowCents: 300_000,
        outflowCents: 400_000,
        resultCents: -100_000,
        accounts: 1,
        syncedAt: RECENT,
        postedCount: 10,
        uncategorizedCount: 0,
        categoriesUnavailable: false,
      },
      previous: {
        competence: "2026-11",
        inflowCents: 800_000,
        outflowCents: 750_000,
        resultCents: 50_000,
        accounts: 1,
        syncedAt: RECENT,
        postedCount: 10,
        uncategorizedCount: 10,
        categoriesUnavailable: true,
      },
    },
    obrigacoes: {
      considered: true,
      dueTotalCents: 540_000,
      incomplete: false,
      outdated: false,
      items: [
        {
          source: "loan",
          name: "Crédito pessoal",
          amountCents: 90_000,
          dueDate: "2026-12-10",
          state: "overdue",
          observedAt: RECENT,
          outdated: false,
        },
        {
          source: "credit_card",
          name: "Cartão Azul",
          amountCents: 450_000,
          dueDate: "2026-12-18",
          state: "upcoming",
          observedAt: RECENT,
          outdated: false,
        },
      ],
    },
    estado: {
      state: "attention",
      alerts: [
        {
          code: "cash_below_obligations",
          severity: "high",
          message:
            "O caixa disponível não cobre as obrigações vencidas e próximas: faltam R$ 4.400,00.",
        },
        {
          code: "outflow_exceeds_inflow",
          severity: "medium",
          message: "As saídas de dez 2026 passam as entradas em R$ 1.000,00.",
        },
        {
          code: "card_bill_due",
          severity: "info",
          message: "Fatura de cartão a vencer em 18/12.",
        },
      ],
      resources: OK_RESOURCES,
    },
    ...overrides,
  };
}

const EMPTY: FinancesDto = {
  caixa: { totalCents: 0, syncedAt: null, stale: false, accounts: 0 },
  cartoes: { items: [] },
  emprestimos: {
    state: "unavailable",
    notice: "Empréstimos ainda não sincronizados nas conexões.",
    authorizationNeeded: false,
    syncedAt: null,
    totalOutstandingCents: 0,
    totalInstallmentCents: 0,
    incompleteCount: 0,
    items: [],
  },
  mes: { current: null, previous: null },
  obrigacoes: {
    considered: false,
    dueTotalCents: null,
    incomplete: false,
    outdated: false,
    items: [],
  },
  estado: {
    state: "incomplete",
    alerts: [
      {
        code: "liquidity_unknown",
        severity: "medium",
        message:
          "Liquidez não calculada: nenhuma conta de depósito sincronizada.",
      },
    ],
    resources: {
      accounts: "no_connection",
      creditCards: "no_connection",
      loans: "no_connection",
      transactions: "no_connection",
    },
  },
};

const loadSessionFinances = vi.fn<() => Promise<FinancesDto>>();
vi.mock("../../../server/finances/session-finances", () => ({
  loadSessionFinances: () => loadSessionFinances(),
}));

function section(label: string): HTMLElement {
  return screen.getByRole("heading", { name: label }).closest("section")!;
}

async function renderWith(dto: FinancesDto) {
  loadSessionFinances.mockResolvedValue(dto);
  render(await FinancesPage());
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  loadSessionFinances.mockReset();
});

describe("tela Finanças (SPEC-118)", () => {
  it("CA12: seções na ordem do mapa de telas, com um único h1", async () => {
    await renderWith(finances());
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(
      screen
        .getAllByRole("heading", { level: 2 })
        .map((heading) => heading.textContent),
    ).toEqual(["Caixa", "A vencer", "Cartões", "Empréstimos", "O mês"]);
    expect(screen.getByText("Finanças")).toBeInTheDocument();
  });

  it("CA12: Atenção mostra o alerta mais grave e os demais em lista, na ordem", async () => {
    await renderWith(finances());
    expect(
      screen.getByRole("heading", { level: 1, name: "Atenção." }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "O caixa disponível não cobre as obrigações vencidas e próximas: faltam R$ 4.400,00.",
      ),
    ).toBeInTheDocument();
    const items = screen.getAllByRole("listitem").map((li) => li.textContent);
    expect(items).toEqual([
      "As saídas de dez 2026 passam as entradas em R$ 1.000,00.",
      "Fatura de cartão a vencer em 18/12.",
    ]);
  });

  it("CA12: Estável sem alerta diz que não há alerta", async () => {
    await renderWith(
      finances({
        estado: { state: "stable", alerts: [], resources: OK_RESOURCES },
      }),
    );
    expect(
      screen.getByRole("heading", { level: 1, name: "Estável." }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Nenhum alerta nas regras de saúde financeira."),
    ).toBeInTheDocument();
    expect(screen.queryByRole("list")).toBeNull();
  });

  it("RN-26: caixa com a data e o aviso de saldo antigo", async () => {
    await renderWith(
      finances({
        caixa: {
          totalCents: 100_000,
          syncedAt: "2026-12-01T12:00:00.000Z",
          stale: true,
          accounts: 1,
        },
      }),
    );
    const caixa = section("Caixa");
    expect(within(caixa).getByText("R$ 1.000,00")).toBeInTheDocument();
    expect(
      within(caixa).getByText("sincronizado em 01/12"),
    ).toBeInTheDocument();
    expect(
      within(caixa).getByText("Saldo antigo (há mais de 7 dias)."),
    ).toBeInTheDocument();
  });

  it("RN-28: A vencer lista vencidas e próximas por data, com o total", async () => {
    await renderWith(finances());
    const due = section("A vencer");
    expect(
      within(due).getByText("Crédito pessoal · vencida em 10/12"),
    ).toBeInTheDocument();
    expect(
      within(due).getByText("Cartão Azul · vence em 18/12"),
    ).toBeInTheDocument();
    expect(
      within(due).getByText("Total vencidas e próximas"),
    ).toBeInTheDocument();
    expect(within(due).getByText("R$ 5.400,00")).toBeInTheDocument();
    // Fatura zerada vencida não aparece em A vencer.
    expect(within(due).queryByText(/Cartão Zerado/)).toBeNull();
  });

  it("CA12 (story 9.3): cartão com fatura a vencer, limite usado, uso (79,99% vira 79%), vencimento e estado", async () => {
    await renderWith(finances());
    const cards = section("Cartões");
    expect(within(cards).getByText("R$ 4.500,00")).toBeInTheDocument();
    expect(
      within(cards).getByText(
        "Fatura com vencimento em 18/12 · próxima · limite usado R$ 3.999,50 de R$ 5.000,00 · uso 79%",
      ),
    ).toBeInTheDocument();
    expect(within(cards).getByText(/05\/12 · quitada/)).toBeInTheDocument();
    expect(
      within(cards).getByText("sincronizado em 12/12."),
    ).toBeInTheDocument();
  });

  it("CA12 (story 9.4): empréstimos com saldo, parcela, vencimento, quitado, aviso e total", async () => {
    await renderWith(finances());
    const loans = section("Empréstimos");
    expect(within(loans).getAllByText("R$ 20.000,00")).toHaveLength(2);
    expect(
      within(loans).getByText("Parcela R$ 900,00 · próximo vencimento 10/12"),
    ).toBeInTheDocument();
    expect(within(loans).getByText("quitado")).toBeInTheDocument();
    expect(
      within(loans).getByText(
        /Dados incompletos: parcela e vencimento não informados pela instituição\./,
      ),
    ).toBeInTheDocument();
    expect(within(loans).getByText("Saldo devedor total")).toBeInTheDocument();
    expect(
      within(loans).getByText(/^Há empréstimo com dados incompletos/),
    ).toBeInTheDocument();
  });

  it("CA12 (story 9.5): o mês corrente e o anterior com entradas, saídas e resultado com sinal", async () => {
    await renderWith(finances());
    const month = section("O mês");
    expect(
      within(month)
        .getAllByRole("heading", { level: 3 })
        .map((heading) => heading.textContent),
    ).toEqual(["dez 2026", "nov 2026"]);
    expect(within(month).getByText("−R$ 1.000,00")).toBeInTheDocument();
    expect(within(month).getByText("+R$ 500,00")).toBeInTheDocument();
    expect(within(month).getAllByText("Entradas")).toHaveLength(2);
    expect(
      within(month).getByText(
        /transferências entre contas próprias podem estar somadas/,
      ),
    ).toBeInTheDocument();
  });

  it("CA13: Incompleto sem conexão leva à conexão na Carteira, com os vazios", async () => {
    await renderWith(EMPTY);
    expect(
      screen.getByRole("heading", { level: 1, name: "Incompleto." }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Nenhuma conexão de Open Finance."),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /Conectar uma instituição/ }),
    ).toHaveAttribute("href", "/carteira#open-finance");
    // A frase da abertura já diz o que falta: sem lista repetida.
    expect(screen.queryByRole("list")).toBeNull();
    expect(
      within(section("Caixa")).getByText(
        "Nenhuma conta de depósito sincronizada.",
      ),
    ).toBeInTheDocument();
    expect(
      within(section("A vencer")).getByText(
        "Cartões e empréstimos ainda não sincronizados nas conexões.",
      ),
    ).toBeInTheDocument();
    expect(
      within(section("Cartões")).getByText(
        "Cartões ainda não sincronizados nas conexões.",
      ),
    ).toBeInTheDocument();
    expect(
      within(section("O mês")).getByText(
        "Entradas e saídas de dez 2026 ainda não sincronizadas.",
      ),
    ).toBeInTheDocument();
    // Sem conexão, nenhuma linha de recurso.
    expect(screen.queryByText(/Reautorizar/)).toBeNull();
  });

  it("CA13: contas não autorizadas dizem isso e levam a Reautorizar na Carteira", async () => {
    await renderWith({
      ...EMPTY,
      estado: {
        ...EMPTY.estado,
        resources: { ...OK_RESOURCES, accounts: "not_authorized" },
      },
    });
    expect(
      screen.getByText(
        "A conexão não autorizou a leitura das contas de depósito.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.getAllByRole("link", { name: /Reautorizar na Carteira/ })[0],
    ).toHaveAttribute("href", "/carteira#open-finance");
  });

  it("CA14: cada seção mostra a linha do recurso e mantém o último conjunto válido", async () => {
    await renderWith(
      finances({
        estado: {
          state: "attention",
          alerts: [],
          resources: {
            accounts: "ok",
            creditCards: "not_authorized",
            loans: "failed",
            transactions: "pending",
          },
        },
      }),
    );
    const cards = section("Cartões");
    expect(
      within(cards).getByText("A conexão não autorizou a leitura de cartões."),
    ).toBeInTheDocument();
    expect(
      within(cards).getByRole("link", { name: /Reautorizar na Carteira/ }),
    ).toHaveAttribute("href", "/carteira#open-finance");
    expect(within(cards).getByText("Cartão Azul")).toBeInTheDocument();
    const loans = section("Empréstimos");
    expect(
      within(loans).getByText(
        "Empréstimos não atualizados na última tentativa. Os valores são os da última sincronização válida.",
      ),
    ).toBeInTheDocument();
    expect(within(loans).getByText("Crédito pessoal")).toBeInTheDocument();
    const due = section("A vencer");
    expect(
      within(due).getByText("A conexão não autorizou a leitura de cartões."),
    ).toBeInTheDocument();
    expect(
      within(due).getByText(/^Empréstimos não atualizados/),
    ).toBeInTheDocument();
    expect(
      within(section("O mês")).getByText("Transações ainda não sincronizadas."),
    ).toBeInTheDocument();
    expect(
      within(section("Caixa")).queryByText(
        /não autorizou|não atualizad|ainda não/,
      ),
    ).toBeNull();
  });

  it("RN-28: obrigação de recurso antigo mostra a data e o aviso, fora do total", async () => {
    const base = finances();
    await renderWith(
      finances({
        obrigacoes: {
          ...base.obrigacoes,
          dueTotalCents: 90_000,
          incomplete: true,
          outdated: true,
          items: base.obrigacoes.items.map((item) =>
            item.source === "credit_card"
              ? {
                  ...item,
                  outdated: true,
                  observedAt: "2026-12-01T12:00:00.000Z",
                }
              : item,
          ),
        },
      }),
    );
    const due = section("A vencer");
    expect(
      within(due).getByText("Dados de 01/12, não atualizados; fora do total."),
    ).toBeInTheDocument();
    expect(
      within(due).getByText(
        "Obrigação de dados antigos ou não atualizados fica fora do total.",
      ),
    ).toBeInTheDocument();
  });

  it("RN-28: fatura vencida sem pagamento registrado aparece como valor não confirmado", async () => {
    const base = finances();
    await renderWith(
      finances({
        obrigacoes: {
          ...base.obrigacoes,
          incomplete: true,
          items: [
            {
              source: "credit_card",
              name: "Cartão Azul",
              amountCents: null,
              dueDate: "2026-12-08",
              state: "overdue",
              observedAt: RECENT,
              outdated: false,
            },
          ],
        },
      }),
    );
    const due = section("A vencer");
    expect(within(due).getByText("valor não confirmado")).toBeInTheDocument();
    expect(
      within(due).getByText(
        "Falta o valor de alguma obrigação; o total não a inclui.",
      ),
    ).toBeInTheDocument();
  });
});
