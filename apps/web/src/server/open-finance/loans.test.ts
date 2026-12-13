import { describe, expect, it } from "vitest";
import { normalizeLoan } from "./loans";

const AT = new Date("2026-12-10T10:00:00.000Z");

function loan(overrides: Record<string, unknown> = {}) {
  return {
    id: "loan-1",
    itemId: "item-1",
    productName: "Crédito pessoal",
    type: "PERSONAL",
    kind: "LOAN",
    currencyCode: "BRL",
    contractAmount: 20000,
    contractNumber: "123456789",
    ipocCode: "IPOC-998877",
    cnpjConsignee: "12345678000199",
    dueDate: "2028-01-15T00:00:00.000Z",
    firstInstallmentDueDate: "2026-02-15T00:00:00.000Z",
    installmentPeriodicity: "MONTHLY",
    interestRates: [
      { taxPeriodicity: "MONTHLY", preFixedRate: 0.02 },
      { taxPeriodicity: "YEARLY", preFixedRate: 0.268 },
    ],
    installments: { totalNumberOfInstallments: 24, paidInstallments: 10 },
    payments: {
      contractOutstandingBalance: 12345.67,
      releases: [
        {
          paidDate: "2026-10-15T00:00:00.000Z",
          paidAmount: 950.1,
          currencyCode: "BRL",
          isOverParcelPayment: false,
        },
        {
          paidDate: "2026-11-15",
          paidAmount: 950.2,
          isOverParcelPayment: false,
        },
        {
          paidDate: "2026-11-20",
          paidAmount: 5000,
          currencyCode: "BRL",
          isOverParcelPayment: true,
        },
      ],
    },
    ...overrides,
  };
}

describe("normalizeLoan (SPEC-116 CA2)", () => {
  it("CA2: lê saldo devedor, parcela, taxa anual, próximo vencimento e vencimento final", () => {
    expect(normalizeLoan(loan(), AT)).toEqual({
      sourceLoanId: "loan-1",
      productName: "Crédito pessoal",
      outstandingBalanceCents: 1_234_567,
      // Pagamento regular mais recente; o avulso de 20/11 não entra.
      installmentCents: 95_020,
      interestRate: 0.268,
      // 15/02/2026 + 10 meses.
      nextDueDate: "2026-12-15",
      maturityDate: "2028-01-15",
      currencyCode: "BRL",
      observedAt: AT,
    });
  });

  it("CA2: data meia-noite UTC não volta um dia", () => {
    const value = normalizeLoan(
      loan({ dueDate: "2028-01-15T00:00:00.000Z" }),
      AT,
    );
    expect(value).toMatchObject({ maturityDate: "2028-01-15" });
  });

  it("CA2: empate no mesmo dia fica com o primeiro pagamento regular da lista", () => {
    const value = normalizeLoan(
      loan({
        payments: {
          contractOutstandingBalance: 100,
          releases: [
            {
              paidDate: "2026-11-15",
              paidAmount: 10,
              isOverParcelPayment: false,
            },
            {
              paidDate: "2026-11-15",
              paidAmount: 20,
              isOverParcelPayment: false,
            },
          ],
        },
      }),
      AT,
    );
    expect(value).toMatchObject({ installmentCents: 1_000 });
  });

  it("CA2: só pagamentos avulsos ou em outra moeda deixam a parcela nula", () => {
    const value = normalizeLoan(
      loan({
        payments: {
          contractOutstandingBalance: 100,
          releases: [
            {
              paidDate: "2026-11-20",
              paidAmount: 5000,
              isOverParcelPayment: true,
            },
            {
              paidDate: "2026-11-21",
              paidAmount: 10,
              currencyCode: "USD",
              isOverParcelPayment: false,
            },
            { paidDate: "data", paidAmount: 10, isOverParcelPayment: false },
            { paidDate: "2026-11-22", paidAmount: 10 },
          ],
        },
      }),
      AT,
    );
    expect(value).toMatchObject({ installmentCents: null });
  });

  it("CA2: taxa só mensal, só pós-fixada ou ausente fica nula; AA vale como anual", () => {
    expect(
      normalizeLoan(
        loan({
          interestRates: [{ taxPeriodicity: "MONTHLY", preFixedRate: 0.02 }],
        }),
        AT,
      ),
    ).toMatchObject({ interestRate: null });
    expect(
      normalizeLoan(
        loan({
          interestRates: [{ taxPeriodicity: "YEARLY", postFixedRate: 0.1 }],
        }),
        AT,
      ),
    ).toMatchObject({ interestRate: null });
    expect(normalizeLoan(loan({ interestRates: undefined }), AT)).toMatchObject(
      {
        interestRate: null,
      },
    );
    expect(
      normalizeLoan(
        loan({ interestRates: [{ taxPeriodicity: "AA", preFixedRate: 0.15 }] }),
        AT,
      ),
    ).toMatchObject({ interestRate: 0.15 });
  });

  it("CA2: campos ausentes ficam nulos sem rejeitar", () => {
    const value = normalizeLoan(
      {
        id: "loan-2",
        productName: "Consignado",
        currencyCode: "BRL",
        dueDate: "15/01/2028",
      },
      AT,
    );
    expect(value).toEqual({
      sourceLoanId: "loan-2",
      productName: "Consignado",
      outstandingBalanceCents: null,
      installmentCents: null,
      interestRate: null,
      nextDueDate: null,
      maturityDate: null,
      currencyCode: "BRL",
      observedAt: AT,
    });
  });

  it("CA2: caminhos fora do contrato documentado não são lidos", () => {
    const value = normalizeLoan(
      loan({
        installmentAmount: 777,
        nextDueDate: "2026-12-01",
        payments: { contractOutstandingBalance: 100 },
        installmentPeriodicity: "WEEKLY",
      }),
      AT,
    );
    expect(value).toMatchObject({ installmentCents: null, nextDueDate: null });
  });
});

describe("normalizeLoan: parcela zerada e unidade do total (SPEC-116 CA2, CA4)", () => {
  it("RN-30: pagamento regular escolhido com paidAmount 0 deixa a parcela ausente", () => {
    const value = normalizeLoan(
      loan({
        payments: {
          contractOutstandingBalance: 100,
          releases: [
            {
              paidDate: "2026-10-15",
              paidAmount: 950.1,
              isOverParcelPayment: false,
            },
            {
              paidDate: "2026-11-15",
              paidAmount: 0,
              isOverParcelPayment: false,
            },
          ],
        },
      }),
      AT,
    );
    expect(value).toMatchObject({ installmentCents: null });
  });

  it("RN-28: total em MONTH com todas as parcelas pagas não tem próximo vencimento", () => {
    expect(
      normalizeLoan(
        loan({
          installments: {
            totalNumberOfInstallments: 10,
            typeNumberOfInstallments: "MONTH",
            paidInstallments: 10,
          },
        }),
        AT,
      ),
    ).toMatchObject({ nextDueDate: null });
  });

  it("RN-28: total em outra unidade (DAY) não é comparado com as parcelas pagas", () => {
    // 10 pagas e total de 10 dias: o total é ignorado e só o vencimento final limita.
    expect(
      normalizeLoan(
        loan({
          installments: {
            totalNumberOfInstallments: 10,
            typeNumberOfInstallments: "DAY",
            paidInstallments: 10,
          },
        }),
        AT,
      ),
    ).toMatchObject({ nextDueDate: "2026-12-15" });
  });
});

describe("normalizeLoan: rejeição e escopo (SPEC-116 CA3)", () => {
  it("CA3: sem id, rejeitado", () => {
    expect(normalizeLoan(loan({ id: undefined }), AT)).toBeNull();
    expect(normalizeLoan(loan({ id: "  " }), AT)).toBeNull();
  });

  it.each([undefined, null, "", "real", "R$", 986])(
    "CA3: moeda %j rejeita",
    (currencyCode) => {
      expect(normalizeLoan(loan({ currencyCode }), AT)).toBeNull();
    },
  );

  it.each([-1, "abc", "1e400", "99999999999999999999"])(
    "CA3: saldo devedor %j rejeita",
    (contractOutstandingBalance) => {
      expect(
        normalizeLoan(loan({ payments: { contractOutstandingBalance } }), AT),
      ).toBeNull();
    },
  );

  it("CA3: parcela negativa ou malformada no pagamento escolhido rejeita", () => {
    for (const paidAmount of [-10, "x"]) {
      expect(
        normalizeLoan(
          loan({
            payments: {
              contractOutstandingBalance: 100,
              releases: [
                {
                  paidDate: "2026-11-15",
                  paidAmount,
                  isOverParcelPayment: false,
                },
              ],
            },
          }),
          AT,
        ),
      ).toBeNull();
    }
  });

  it("CA3: moeda estrangeira válida grava com os valores nulos", () => {
    expect(normalizeLoan(loan({ currencyCode: "usd" }), AT)).toMatchObject({
      currencyCode: "USD",
      outstandingBalanceCents: null,
      installmentCents: null,
      maturityDate: "2028-01-15",
    });
  });

  it("CA3: cheque especial é ignorado, sem contar como rejeitado", () => {
    expect(
      normalizeLoan(loan({ kind: "UNARRANGED_ACCOUNT_OVERDRAFT" }), AT),
    ).toBe("ignored");
  });

  it("CA3: nome com 4 ou mais dígitos ou vazio vira o rótulo fixo", () => {
    expect(
      normalizeLoan(loan({ productName: "Contrato 12345" }), AT),
    ).toMatchObject({ productName: "Empréstimo" });
    expect(
      normalizeLoan(loan({ productName: " ", kind: "FINANCING" }), AT),
    ).toMatchObject({ productName: "Financiamento" });
    expect(
      normalizeLoan(loan({ productName: undefined, kind: undefined }), AT),
    ).toMatchObject({ productName: "Empréstimo" });
  });

  it("CA3: contractNumber, ipocCode e cnpjConsignee nunca chegam ao valor normalizado", () => {
    const text = JSON.stringify(normalizeLoan(loan(), AT));
    expect(text).not.toContain("123456789");
    expect(text).not.toContain("IPOC");
    expect(text).not.toContain("12345678000199");
    expect(text).not.toContain("contractNumber");
  });
});
