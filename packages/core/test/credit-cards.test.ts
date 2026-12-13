import { describe, expect, it } from "vitest";
import {
  type CreditCard,
  type CreditCardBill,
  type CreditCardBillInput,
  classifyObligation,
  creditCardObligation,
  dueObligationsIncomplete,
  dueObligationsTotal,
  selectCreditCardBill,
  summarizeCreditCard,
} from "../src";

const TODAY = "2026-12-13";

function bill(overrides: Partial<CreditCardBill> = {}): CreditCardBill {
  return {
    totalCents: 60_000,
    paidCents: 0,
    dueDate: "2026-12-20",
    closingDate: "2026-12-10",
    ...overrides,
  };
}

function card(overrides: Partial<CreditCard> = {}): CreditCard {
  return {
    usedLimitCents: 80_000,
    creditLimitCents: 100_000,
    bill: bill(),
    ...overrides,
  };
}

function input(
  overrides: Partial<CreditCardBillInput> = {},
): CreditCardBillInput {
  return {
    totalCents: 60_000,
    dueDate: "2026-12-20",
    closingDate: "2026-12-10",
    payments: [],
    ...overrides,
  };
}

describe("summarizeCreditCard (CA4)", () => {
  it("RN-28: limite usado separado da fatura a vencer, com estado pelo vencimento", () => {
    expect(summarizeCreditCard(card(), TODAY)).toEqual({
      usedLimitCents: 80_000,
      creditLimitCents: 100_000,
      usageBasisPoints: 8_000,
      billCents: 60_000,
      billTotalCents: 60_000,
      dueDate: "2026-12-20",
      closingDate: "2026-12-10",
      state: "upcoming",
    });
  });

  it("RN-28: o uso do limite é limite usado ÷ limite, não a fatura", () => {
    // Medição real (Cata-Centavo): limite usado de 9.170,89 com fatura de 6.042,44.
    const summary = summarizeCreditCard(
      card({
        usedLimitCents: 917_089,
        creditLimitCents: 1_000_000,
        bill: bill({ totalCents: 604_244 }),
      }),
      TODAY,
    );
    expect(summary.usageBasisPoints).toBe(9_170);
    expect(summary.billCents).toBe(604_244);
  });

  it("RN-28: saldo negativo (crédito) dá limite usado 0", () => {
    const summary = summarizeCreditCard(
      card({ usedLimitCents: -5_000 }),
      TODAY,
    );
    expect(summary.usedLimitCents).toBe(0);
    expect(summary.usageBasisPoints).toBe(0);
  });

  it("uso pode passar de 100% e é arredondado para baixo", () => {
    expect(
      summarizeCreditCard(card({ usedLimitCents: 105_000 }), TODAY)
        .usageBasisPoints,
    ).toBe(10_500);
    expect(
      summarizeCreditCard(card({ usedLimitCents: 79_999 }), TODAY)
        .usageBasisPoints,
    ).toBe(7_999);
    expect(
      summarizeCreditCard(
        card({ usedLimitCents: 1, creditLimitCents: 300 }),
        TODAY,
      ).usageBasisPoints,
    ).toBe(33);
  });

  it("calcula o uso sem perder precisão em valores grandes", () => {
    const big = Number.MAX_SAFE_INTEGER;
    expect(
      summarizeCreditCard(
        card({ usedLimitCents: big, creditLimitCents: big }),
        TODAY,
      ).usageBasisPoints,
    ).toBe(10_000);
  });

  it("uso não informado sem limite, com limite zero ou sem limite usado", () => {
    expect(
      summarizeCreditCard(card({ creditLimitCents: null }), TODAY)
        .usageBasisPoints,
    ).toBeNull();
    expect(
      summarizeCreditCard(card({ creditLimitCents: 0 }), TODAY)
        .usageBasisPoints,
    ).toBeNull();
    expect(
      summarizeCreditCard(card({ usedLimitCents: null }), TODAY)
        .usageBasisPoints,
    ).toBeNull();
  });

  it("RN-28: fatura vencida sem pagamento registrado é vencida, com valor desconhecido", () => {
    expect(
      summarizeCreditCard(
        card({ bill: bill({ dueDate: "2026-12-12" }) }),
        TODAY,
      ),
    ).toMatchObject({
      billCents: null,
      billTotalCents: 60_000,
      state: "overdue",
    });
  });

  it("RN-28: fatura vencida com pagamento parcial registrado deixa o restante devido", () => {
    expect(
      summarizeCreditCard(
        card({ bill: bill({ dueDate: "2026-12-12", paidCents: 20_000 }) }),
        TODAY,
      ),
    ).toMatchObject({ billCents: 40_000, state: "overdue" });
  });

  it("RN-28: fatura paga a partir do fechamento é quitada, vencida ou não", () => {
    const paid = bill({ paidCents: 60_000 });
    expect(summarizeCreditCard(card({ bill: paid }), TODAY)).toMatchObject({
      billCents: 0,
      billTotalCents: 60_000,
      state: "settled",
    });
    expect(
      summarizeCreditCard(
        card({ bill: { ...paid, dueDate: "2026-12-12" } }),
        TODAY,
      ).state,
    ).toBe("settled");
  });

  it("RN-28: pagamento parcial deixa o restante devido", () => {
    expect(
      summarizeCreditCard(card({ bill: bill({ paidCents: 20_000 }) }), TODAY)
        .billCents,
    ).toBe(40_000);
  });

  it("RN-28: fatura zerada ou negativa é quitada", () => {
    expect(
      summarizeCreditCard(card({ bill: bill({ totalCents: 0 }) }), TODAY),
    ).toMatchObject({ billCents: 0, state: "settled" });
    expect(
      summarizeCreditCard(card({ bill: bill({ totalCents: -3_000 }) }), TODAY),
    ).toMatchObject({ billCents: 0, billTotalCents: 0, state: "settled" });
  });

  it("RN-28: fatura de valor não informado tem estado pela data", () => {
    const summary = summarizeCreditCard(
      card({
        bill: bill({
          totalCents: null,
          paidCents: null,
          dueDate: "2026-12-12",
        }),
      }),
      TODAY,
    );
    expect(summary).toMatchObject({
      billCents: null,
      billTotalCents: null,
      state: "overdue",
    });
  });

  it("RN-28: sem fatura fica sem data, com o limite usado", () => {
    expect(summarizeCreditCard(card({ bill: null }), TODAY)).toEqual({
      usedLimitCents: 80_000,
      creditLimitCents: 100_000,
      usageBasisPoints: 8_000,
      billCents: null,
      billTotalCents: null,
      dueDate: null,
      closingDate: null,
      state: "no_date",
    });
  });

  it("recusa limite negativo, valores não inteiros e datas inválidas", () => {
    expect(() =>
      summarizeCreditCard(card({ creditLimitCents: -1 }), TODAY),
    ).toThrow(RangeError);
    expect(() =>
      summarizeCreditCard(card({ usedLimitCents: 1.5 }), TODAY),
    ).toThrow(RangeError);
    expect(() => summarizeCreditCard(card(), "2026-02-30")).toThrow(RangeError);
    expect(() =>
      summarizeCreditCard(card({ bill: null }), "2026-02-30"),
    ).toThrow(RangeError);
  });
});

describe("creditCardObligation (CA4)", () => {
  it("RN-28: a fatura a vencer vira obrigação com o valor devido e o vencimento", () => {
    expect(creditCardObligation(card(), TODAY)).toEqual({
      source: "credit_card",
      amountCents: 60_000,
      dueDate: "2026-12-20",
    });
  });

  it("RN-28: sem fatura, fatura zerada ou paga não é obrigação", () => {
    expect(creditCardObligation(card({ bill: null }), TODAY)).toBeNull();
    expect(
      creditCardObligation(card({ bill: bill({ totalCents: 0 }) }), TODAY),
    ).toBeNull();
    expect(
      creditCardObligation(card({ bill: bill({ totalCents: -100 }) }), TODAY),
    ).toBeNull();
    expect(
      creditCardObligation(card({ bill: bill({ paidCents: 60_000 }) }), TODAY),
    ).toBeNull();
  });

  it("RN-28: o limite usado não entra na obrigação", () => {
    expect(
      creditCardObligation(card({ usedLimitCents: 999_999 }), TODAY)
        ?.amountCents,
    ).toBe(60_000);
  });

  it("RN-28: fatura vencida sem pagamento registrado é obrigação de valor desconhecido", () => {
    // Nos conectores reais o pagamento só aparece quando a fatura seguinte
    // fecha: a falta dele não prova que a fatura está em aberto.
    const overdue = bill({ dueDate: "2026-12-12" });
    expect(creditCardObligation(card({ bill: overdue }), TODAY)).toEqual({
      source: "credit_card",
      amountCents: null,
      dueDate: "2026-12-12",
    });
    // Vence hoje: ainda a vencer, com o valor cheio.
    expect(
      creditCardObligation(card({ bill: bill({ dueDate: TODAY }) }), TODAY)
        ?.amountCents,
    ).toBe(60_000);
    // Com pagamento parcial registrado, o restante continua devido.
    expect(
      creditCardObligation(
        card({ bill: { ...overdue, paidCents: 10_000 } }),
        TODAY,
      )?.amountCents,
    ).toBe(50_000);
  });

  it("RN-28: a vencida de valor desconhecido fica fora da soma e marca incompleto", () => {
    const obligation = creditCardObligation(
      card({ bill: bill({ dueDate: "2026-12-01" }) }),
      TODAY,
    );
    expect(obligation).not.toBeNull();
    const list = [obligation!];
    expect(classifyObligation(obligation!, TODAY)).toBe("overdue");
    expect(dueObligationsTotal(list, TODAY)).toBe(0);
    expect(dueObligationsIncomplete(list, TODAY)).toBe(true);
  });

  it("recusa data de referência inválida", () => {
    expect(() => creditCardObligation(card(), "2026-02-30")).toThrow(
      RangeError,
    );
  });

  it("RN-28: fatura de valor não informado é obrigação sem valor", () => {
    expect(
      creditCardObligation(
        card({ bill: bill({ totalCents: null, paidCents: null }) }),
        TODAY,
      ),
    ).toEqual({
      source: "credit_card",
      amountCents: null,
      dueDate: "2026-12-20",
    });
  });
});

describe("selectCreditCardBill (RN-28)", () => {
  it("RN-28: lista vazia não tem fatura", () => {
    expect(selectCreditCardBill([], TODAY)).toBeNull();
  });

  it("RN-28: escolhe a fatura de vencimento mais próximo a partir de hoje", () => {
    const chosen = selectCreditCardBill(
      [
        input({ dueDate: "2026-11-20", closingDate: "2026-11-10" }),
        input({ dueDate: "2027-01-20", closingDate: "2027-01-10" }),
        input({ dueDate: "2026-12-13", closingDate: "2026-12-03" }),
      ],
      TODAY,
    );
    expect(chosen?.dueDate).toBe("2026-12-13");
  });

  it("RN-28: sem fatura a vencer, escolhe a de vencimento mais recente", () => {
    const chosen = selectCreditCardBill(
      [
        input({ dueDate: "2026-10-20", closingDate: "2026-10-10" }),
        input({ dueDate: "2026-12-12", closingDate: "2026-12-02" }),
        input({ dueDate: "2026-11-20", closingDate: "2026-11-10" }),
      ],
      TODAY,
    );
    expect(chosen?.dueDate).toBe("2026-12-12");
  });

  it("RN-28: só os pagamentos a partir do fechamento pagam a fatura", () => {
    // O pagamento de antes do fechamento paga o ciclo anterior.
    const chosen = selectCreditCardBill(
      [
        input({
          payments: [
            { amountCents: 50_000, paymentDate: "2026-11-15" },
            { amountCents: 10_000, paymentDate: "2026-12-10" },
            { amountCents: 5_000, paymentDate: "2026-12-12" },
            { amountCents: null, paymentDate: "2026-12-12" },
            { amountCents: 7_000, paymentDate: null },
          ],
        }),
      ],
      TODAY,
    );
    expect(chosen).toEqual({
      totalCents: 60_000,
      paidCents: 15_000,
      dueDate: "2026-12-20",
      closingDate: "2026-12-10",
    });
  });

  it("RN-28: sem fechamento, nenhum pagamento conta; sem valor, pago é não informado", () => {
    expect(
      selectCreditCardBill(
        [
          input({
            closingDate: null,
            payments: [{ amountCents: 60_000, paymentDate: "2026-12-12" }],
          }),
        ],
        TODAY,
      )?.paidCents,
    ).toBe(0);
    expect(
      selectCreditCardBill([input({ totalCents: null })], TODAY)?.paidCents,
    ).toBeNull();
  });

  it("recusa datas inválidas e valores malformados", () => {
    expect(() => selectCreditCardBill([input()], "2026-13-01")).toThrow(
      RangeError,
    );
    expect(() =>
      selectCreditCardBill([input({ dueDate: "2026-02-30" })], TODAY),
    ).toThrow(RangeError);
    expect(() =>
      selectCreditCardBill([input({ totalCents: 1.5 })], TODAY),
    ).toThrow(RangeError);
    expect(() =>
      selectCreditCardBill(
        [input({ payments: [{ amountCents: -1, paymentDate: "2026-12-12" }] })],
        TODAY,
      ),
    ).toThrow(RangeError);
  });
});
