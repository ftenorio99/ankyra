import { describe, expect, it } from "vitest";
import type {
  CardDto,
  LoanItemDto,
  ObligationItemDto,
  ObligationsDto,
} from "../../../server/contracts/finances";
import {
  HEALTH_STATE_TEXT,
  NO_ALERT_TEXT,
  UNCATEGORIZED_MONTH_TEXT,
  cardFootnote,
  cardValue,
  cardsEmptyText,
  incompleteOpening,
  loanFootnote,
  loanValue,
  monthEmptyText,
  obligationFootnote,
  obligationLabel,
  obligationNotes,
  obligationValue,
  obligationsEmptyText,
  resourceLine,
  signedBRL,
} from "./finances-text";

const TODAY = "2026-12-13";
const NOW = new Date("2026-12-13T12:00:00Z");

/** Palavras de recomendação ou imperativo proibidas (CA11). */
const FORBIDDEN_WORDS = [
  "pague",
  "quite",
  "reduza",
  "evite",
  "deveria",
  "recomend",
  "sugerimos",
  "considere",
  "corte",
];

function card(overrides: Partial<CardDto> = {}): CardDto {
  return {
    id: "c1",
    name: "Cartão",
    usedLimitCents: 450_000,
    creditLimitCents: 500_000,
    usageBasisPoints: 9000,
    billCents: 300_000,
    billTotalCents: 300_000,
    dueDate: "2026-12-18",
    closingDate: "2026-12-08",
    state: "upcoming",
    observedAt: "2026-12-12T12:00:00.000Z",
    ...overrides,
  };
}

function obligation(
  overrides: Partial<ObligationItemDto> = {},
): ObligationItemDto {
  return {
    source: "credit_card",
    name: "Cartão",
    amountCents: 300_000,
    dueDate: "2026-12-18",
    state: "upcoming",
    observedAt: "2026-12-12T12:00:00.000Z",
    outdated: false,
    ...overrides,
  };
}

function obligations(overrides: Partial<ObligationsDto> = {}): ObligationsDto {
  return {
    considered: true,
    dueTotalCents: 0,
    incomplete: false,
    outdated: false,
    items: [],
    ...overrides,
  };
}

function loan(overrides: Partial<LoanItemDto> = {}): LoanItemDto {
  return {
    id: "l1",
    productName: "Crédito pessoal",
    outstandingBalanceCents: 2_000_000,
    installmentCents: 90_000,
    nextDueDate: "2026-12-10",
    maturityDate: "2028-01-10",
    interestRate: 0.3,
    settled: false,
    missing: [],
    ...overrides,
  };
}

describe("textos da tela Finanças (SPEC-118)", () => {
  it("CA12: estados e abertura do Incompleto", () => {
    expect(HEALTH_STATE_TEXT).toEqual({
      stable: "Estável.",
      attention: "Atenção.",
      incomplete: "Incompleto.",
    });
    expect(incompleteOpening("no_connection")).toEqual({
      text: "Nenhuma conexão de Open Finance.",
      link: {
        label: "Conectar uma instituição",
        href: "/carteira#open-finance",
      },
    });
    expect(incompleteOpening("not_authorized").link.label).toBe(
      "Reautorizar na Carteira",
    );
    expect(incompleteOpening("failed")).toEqual({
      text: "Nenhuma conta de depósito sincronizada.",
      link: {
        label: "Ver as conexões na Carteira",
        href: "/carteira#open-finance",
      },
    });
  });

  it("CA14: linha do recurso por estado; ok e sem conexão não têm linha", () => {
    expect(resourceLine("creditCards", "not_authorized")).toEqual({
      text: "A conexão não autorizou a leitura de cartões.",
      link: {
        label: "Reautorizar na Carteira",
        href: "/carteira#open-finance",
      },
    });
    expect(resourceLine("loans", "failed")?.text).toBe(
      "Empréstimos não atualizados na última tentativa. Os valores são os da última sincronização válida.",
    );
    expect(resourceLine("transactions", "pending")?.text).toBe(
      "Transações ainda não sincronizadas.",
    );
    expect(resourceLine("accounts", "pending")?.text).toBe(
      "Contas ainda não sincronizadas.",
    );
    expect(resourceLine("transactions", "failed")?.text).toMatch(
      /^Transações não atualizadas na última tentativa\./,
    );
    expect(resourceLine("accounts", "ok")).toBeNull();
    expect(resourceLine("accounts", "no_connection")).toBeNull();
  });

  it("RN-28: obrigações com rótulo, valor e o valor não confirmado da fatura vencida", () => {
    expect(obligationLabel(obligation(), TODAY)).toBe(
      "Cartão · vence em 18/12",
    );
    expect(
      obligationLabel(
        obligation({ state: "overdue", dueDate: "2026-12-10" }),
        TODAY,
      ),
    ).toBe("Cartão · vencida em 10/12");
    expect(obligationValue(obligation())).toBe("R$ 3.000,00");
    expect(
      obligationValue(obligation({ state: "overdue", amountCents: null })),
    ).toBe("valor não confirmado");
    expect(
      obligationValue(obligation({ source: "loan", amountCents: null })),
    ).toBe("valor não informado");
    expect(obligationFootnote(obligation(), NOW)).toBeNull();
    expect(
      obligationFootnote(
        obligation({ outdated: true, observedAt: "2026-12-01T12:00:00.000Z" }),
        NOW,
      ),
    ).toBe("Dados de 01/12, não atualizados; fora do total.");
  });

  it("RN-28: avisos e vazios da seção A vencer", () => {
    expect(obligationsEmptyText(obligations({ considered: false }))).toBe(
      "Cartões e empréstimos ainda não sincronizados nas conexões.",
    );
    expect(obligationsEmptyText(obligations())).toBe(
      "Nenhuma obrigação vencida ou nos próximos 30 dias.",
    );
    expect(
      obligationsEmptyText(obligations({ items: [obligation()] })),
    ).toBeNull();
    expect(
      obligationNotes(
        obligations({
          incomplete: true,
          outdated: true,
          items: [
            obligation({ amountCents: null }),
            obligation({ outdated: true }),
            obligation({ state: "no_date", dueDate: null }),
            obligation({ state: "no_date", dueDate: null }),
          ],
        }),
      ),
    ).toEqual([
      "Falta o valor de alguma obrigação; o total não a inclui.",
      "Obrigação de dados antigos ou não atualizados fica fora do total.",
      "2 obrigações sem data não entram no total.",
    ]);
    expect(
      obligationNotes(
        obligations({
          items: [obligation({ state: "no_date", dueDate: null })],
        }),
      ),
    ).toEqual(["1 obrigação sem data não entra no total."]);
  });

  it("RF-71: cartão com fatura a vencer e limite usado separados, uso arredondado para baixo", () => {
    expect(cardValue(card())).toBe("R$ 3.000,00");
    expect(cardFootnote(card({ usageBasisPoints: 7999 }), TODAY)).toBe(
      "Fatura com vencimento em 18/12 · próxima · limite usado R$ 4.500,00 de R$ 5.000,00 · uso 79%",
    );
  });

  it("RF-71: estados do cartão em português, fatura vencida sem pagamento e campos não informados", () => {
    expect(
      cardFootnote(
        card({
          state: "overdue",
          dueDate: "2026-12-12",
          billCents: null,
        }),
        TODAY,
      ),
    ).toBe(
      "Fatura com vencimento em 12/12 · vencida · pagamento não registrado pela instituição · limite usado R$ 4.500,00 de R$ 5.000,00 · uso 90%",
    );
    expect(
      cardValue(
        card({ state: "overdue", dueDate: "2026-12-12", billCents: null }),
      ),
    ).toBe("valor não confirmado");
    expect(
      cardFootnote(card({ state: "settled", billCents: 0 }), TODAY),
    ).toContain("· quitada ·");
    expect(
      cardFootnote(card({ state: "future", dueDate: "2027-02-01" }), TODAY),
    ).toContain("vencimento em 01/02/2027 · futura");
    const bare = card({
      usedLimitCents: null,
      creditLimitCents: null,
      usageBasisPoints: null,
      billCents: null,
      billTotalCents: null,
      dueDate: null,
      closingDate: null,
      state: "no_date",
    });
    expect(cardValue(bare)).toBe("sem fatura fechada");
    expect(cardFootnote(bare, TODAY)).toBe(
      "Sem fatura fechada · limite usado não informado · limite não informado · uso não informado",
    );
    expect(cardsEmptyText("ok")).toBe("Nenhum cartão nas conexões.");
    expect(cardsEmptyText("pending")).toBe(
      "Cartões ainda não sincronizados nas conexões.",
    );
  });

  it("RF-72: empréstimo com saldo, parcela, vencimento e aviso de incompleto", () => {
    expect(loanValue(loan())).toBe("R$ 20.000,00");
    expect(loanFootnote(loan(), TODAY)).toBe(
      "Parcela R$ 900,00 · próximo vencimento 10/12",
    );
    expect(
      loanFootnote(
        loan({
          installmentCents: null,
          nextDueDate: null,
          missing: ["installment", "next_due_date"],
        }),
        TODAY,
      ),
    ).toBe(
      "Parcela não informada · próximo vencimento não informado. Dados incompletos: parcela e vencimento não informados pela instituição.",
    );
    expect(
      loanValue(
        loan({
          outstandingBalanceCents: null,
          missing: ["outstanding_balance"],
        }),
      ),
    ).toBe("saldo não informado");
    expect(loanValue(loan({ outstandingBalanceCents: 0, settled: true }))).toBe(
      "quitado",
    );
  });

  it("RN-29: resultado com sinal tipográfico e vazio do mês", () => {
    expect(signedBRL(50_000)).toBe("+R$ 500,00");
    expect(signedBRL(-100_000)).toBe("−R$ 1.000,00");
    expect(signedBRL(0)).toBe("R$ 0,00");
    expect(monthEmptyText("2026-12")).toBe(
      "Entradas e saídas de dez 2026 ainda não sincronizadas.",
    );
  });

  it("CA11: nenhum texto de vazio, de recurso ou de aviso recomenda ou usa imperativo", () => {
    const texts = [
      NO_ALERT_TEXT,
      UNCATEGORIZED_MONTH_TEXT,
      ...(["no_connection", "not_authorized", "failed"] as const).map(
        (state) => incompleteOpening(state).text,
      ),
      ...(
        ["accounts", "creditCards", "loans", "transactions"] as const
      ).flatMap((resource) =>
        (["not_authorized", "failed", "pending"] as const).map(
          (state) => resourceLine(resource, state)?.text ?? "",
        ),
      ),
      ...obligationNotes(
        obligations({
          outdated: true,
          items: [obligation({ amountCents: null })],
        }),
      ),
      obligationsEmptyText(obligations()) ?? "",
      obligationsEmptyText(obligations({ considered: false })) ?? "",
      cardsEmptyText("ok"),
      cardsEmptyText("failed"),
      monthEmptyText("2026-12"),
    ];
    for (const text of texts) {
      for (const word of FORBIDDEN_WORDS) {
        expect(text.toLowerCase()).not.toContain(word);
      }
    }
  });
});
