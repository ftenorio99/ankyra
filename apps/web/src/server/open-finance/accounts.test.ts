import { describe, expect, it } from "vitest";
import type { PluggyBill } from "./client";
import {
  BillRejectedError,
  normalizeAccount,
  normalizeBill,
  withBill,
} from "./accounts";

const AT = new Date("2026-12-10T10:00:00.000Z");

function bank(overrides: Record<string, unknown> = {}) {
  return {
    id: "acc-1",
    type: "BANK",
    subtype: "CHECKING_ACCOUNT",
    name: "Conta Corrente",
    balance: 100,
    currencyCode: "BRL",
    ...overrides,
  };
}

function credit(overrides: Record<string, unknown> = {}) {
  return {
    id: "card-1",
    type: "CREDIT",
    subtype: "CREDIT_CARD",
    name: "Visa Infinite",
    balance: 250.1,
    currencyCode: "BRL",
    creditData: { creditLimit: 5000, balanceDueDate: "2026-12-20" },
    ...overrides,
  };
}

describe("normalizeAccount (SPEC-113 CA5)", () => {
  it("CA5: BANK vira deposit; disponível de balance e contábil de closingBalance", () => {
    expect(
      normalizeAccount(
        bank({
          balance: -10.005,
          bankData: { closingBalance: 50, automaticallyInvestedBalance: 999 },
        }),
        AT,
      ),
    ).toEqual({
      sourceAccountId: "acc-1",
      kind: "deposit",
      subtype: "CHECKING_ACCOUNT",
      name: "Conta Corrente",
      availableBalanceCents: -1001,
      balanceCents: 5000,
      creditLimitCents: null,
      balanceDueDate: null,
      bill: null,
      currencyCode: "BRL",
      observedAt: AT,
    });
  });

  it("CA5: sem closingBalance, o contábil cai em balance", () => {
    const value = normalizeAccount(
      bank({ bankData: { closingBalance: null } }),
      AT,
    );
    expect(value?.balanceCents).toBe(10_000);
    expect(value?.availableBalanceCents).toBe(10_000);
  });

  it("CA5: depósito em BRL sem balance mas com closingBalance é aceito", () => {
    const value = normalizeAccount(
      bank({ balance: null, bankData: { closingBalance: 30 } }),
      AT,
    );
    expect(value?.balanceCents).toBe(3000);
    expect(value?.availableBalanceCents).toBeNull();
  });

  it("CA5: campo do outro tipo de conta malformado não rejeita", () => {
    expect(
      normalizeAccount(bank({ creditData: { creditLimit: "abc" } }), AT),
    ).not.toBeNull();
    expect(
      normalizeAccount(credit({ bankData: { closingBalance: "abc" } }), AT),
    ).not.toBeNull();
  });

  it("CA5: CREDIT vira credit_card com limite e vencimento", () => {
    expect(normalizeAccount(credit(), AT)).toMatchObject({
      kind: "credit_card",
      subtype: "CREDIT_CARD",
      balanceCents: 25_010,
      availableBalanceCents: null,
      creditLimitCents: 500_000,
      balanceDueDate: "2026-12-20",
    });
  });

  it("CA5: vencimento malformado vira null sem rejeitar a conta", () => {
    for (const due of ["20/12/2026", "2026-02-30", 20261220, ""]) {
      const value = normalizeAccount(
        credit({ creditData: { creditLimit: 1, balanceDueDate: due } }),
        AT,
      );
      expect(value).not.toBeNull();
      expect(value?.balanceDueDate).toBeNull();
    }
  });

  it("CA5: limite negativo rejeita o cartão", () => {
    expect(
      normalizeAccount(credit({ creditData: { creditLimit: -1 } }), AT),
    ).toBeNull();
  });

  it("CA5: moeda estrangeira válida fica com valores nulos", () => {
    expect(
      normalizeAccount(bank({ currencyCode: "USD", balance: 10 }), AT),
    ).toMatchObject({
      balanceCents: null,
      availableBalanceCents: null,
      currencyCode: "USD",
    });
  });

  it.each([
    ["moeda ausente", bank({ currencyCode: undefined })],
    ["moeda inválida", bank({ currencyCode: "reais" })],
    ["tipo desconhecido", bank({ type: "OTHER" })],
    ["tipo ausente", bank({ type: undefined })],
    ["conta sem id", bank({ id: undefined })],
    ["saldo malformado", bank({ balance: "1,00" })],
    ["saldo com overflow", bank({ balance: "99999999999999999" })],
    ["depósito em BRL sem saldo", bank({ balance: null })],
    [
      "depósito em BRL sem balance nem closingBalance",
      bank({ balance: undefined, bankData: { closingBalance: null } }),
    ],
  ])("CA5: rejeita %s", (_, resource) => {
    expect(normalizeAccount(resource, AT)).toBeNull();
  });

  it.each([
    ["CHECKING_ACCOUNT", "Conta corrente"],
    ["SAVINGS_ACCOUNT", "Conta poupança"],
    [null, "Conta"],
  ])(
    "CA5: nome com 4 ou mais dígitos vira o rótulo do subtipo (%s)",
    (subtype, label) => {
      const value = normalizeAccount(
        bank({ subtype, name: "Conta 12345-6", marketingName: undefined }),
        AT,
      );
      expect(value?.name).toBe(label);
    },
  );

  it("CA5: cartão com número no nome vira 'Cartão de crédito'; nome vazio também", () => {
    expect(normalizeAccount(credit({ name: "Visa 4321" }), AT)?.name).toBe(
      "Cartão de crédito",
    );
    expect(normalizeAccount(credit({ name: "  " }), AT)?.name).toBe(
      "Cartão de crédito",
    );
  });

  it("CA5: prefere marketingName ao name", () => {
    expect(
      normalizeAccount(bank({ marketingName: "Conta Digital" }), AT)?.name,
    ).toBe("Conta Digital");
  });

  it("CA5: number, transferNumber, taxNumber e owner nunca são gravados", () => {
    const value = normalizeAccount(
      bank({
        number: "98765-4",
        owner: "Beltrano",
        taxNumber: "111.222.333-44",
        bankData: { transferNumber: "0001/98765-4" },
      }),
      AT,
    );
    const serialized = JSON.stringify(value);
    expect(serialized).not.toContain("98765");
    expect(serialized).not.toContain("Beltrano");
    expect(serialized).not.toContain("111.222");
  });
});

describe("normalizeBill e withBill (SPEC-115, RN-28)", () => {
  function pluggyBill(overrides: Partial<PluggyBill> = {}): PluggyBill {
    return {
      id: "bill-1",
      dueDate: "2026-12-20T00:00:00.000Z",
      billClosingDate: "2026-12-10T00:00:00.000Z",
      totalAmount: 307.8891,
      totalAmountCurrencyCode: "BRL",
      payments: [
        { amount: 100, paymentDate: "2026-12-12T00:00:00.000Z" },
        { amount: 50.5, paymentDate: "2026-11-30T00:00:00.000Z" },
      ],
      ...overrides,
    };
  }

  it("RN-28: converte a fatura para centavos e datas civis, sem mudar o dia pelo fuso", () => {
    expect(
      normalizeBill(pluggyBill({ dueDate: "2026-12-01T03:00:00.000Z" }), "BRL"),
    ).toEqual({
      totalCents: 30_789,
      dueDate: "2026-12-01",
      closingDate: "2026-12-10",
      payments: [
        { amountCents: 10_000, paymentDate: "2026-12-12" },
        { amountCents: 5_050, paymentDate: "2026-11-30" },
      ],
    });
  });

  it("RN-28: moeda estrangeira deixa o valor não informado; sem moeda usa a do cartão", () => {
    expect(
      normalizeBill(pluggyBill({ totalAmountCurrencyCode: "USD" }), "BRL"),
    ).toMatchObject({ totalCents: null, payments: [] });
    expect(
      normalizeBill(pluggyBill({ totalAmountCurrencyCode: null }), "EUR")
        .totalCents,
    ).toBeNull();
    expect(
      normalizeBill(pluggyBill({ totalAmountCurrencyCode: undefined }), "BRL")
        .totalCents,
    ).toBe(30_789);
  });

  it("RN-28: recusa vencimento ou fechamento inválido, moeda inválida e pagamento negativo", () => {
    for (const bad of [
      pluggyBill({ dueDate: "20/12/2026" }),
      pluggyBill({ billClosingDate: "2026-02-30" }),
      pluggyBill({ totalAmountCurrencyCode: "real" }),
      pluggyBill({ payments: [{ amount: -1, paymentDate: "2026-12-12" }] }),
    ]) {
      expect(() => normalizeBill(bad, "BRL")).toThrow(BillRejectedError);
    }
    expect(new BillRejectedError().message).not.toMatch(/\d/);
  });

  it("RN-28: withBill grava a fatura relevante com os pagamentos desde o fechamento", () => {
    const card = normalizeAccount(
      {
        id: "card-1",
        type: "CREDIT",
        subtype: "CREDIT_CARD",
        name: "Cartão",
        balance: 9170.89,
        currencyCode: "BRL",
        creditData: { creditLimit: 10000 },
      },
      AT,
    );
    const value = withBill(
      card!,
      [
        pluggyBill(),
        pluggyBill({
          id: "bill-0",
          dueDate: "2026-11-20T00:00:00.000Z",
          billClosingDate: "2026-11-10T00:00:00.000Z",
        }),
      ],
      "2026-12-13",
    );
    expect(value.balanceCents).toBe(917_089);
    expect(value.bill).toEqual({
      totalCents: 30_789,
      paidCents: 10_000,
      dueDate: "2026-12-20",
      closingDate: "2026-12-10",
    });
    expect(withBill(card!, [], "2026-12-13").bill).toBeNull();
  });
});
