import { describe, expect, it } from "vitest";
import type { PluggyResource } from "./client";
import {
  OWN_TRANSFER_CATEGORY_PREFIX,
  normalizeTransaction,
  transactionWindow,
} from "./transactions";

function transaction(overrides: PluggyResource = {}): PluggyResource {
  return {
    id: "tx-1",
    date: "2026-12-10T15:00:00.000Z",
    type: "CREDIT",
    status: "POSTED",
    amount: 1234.56,
    currencyCode: "BRL",
    category: null,
    ...overrides,
  };
}

describe("normalizeTransaction (SPEC-117 CA5)", () => {
  it("RN-29: 23h30 de 31/12 em São Paulo conta em dezembro", () => {
    expect(
      normalizeTransaction(transaction({ date: "2027-01-01T02:30:00Z" })),
    ).toMatchObject({ date: "2026-12-31" });
    expect(
      normalizeTransaction(transaction({ date: "2026-12-31T23:30:00-03:00" })),
    ).toMatchObject({ date: "2026-12-31" });
  });

  it("RN-29: 00h30 de 1º/1 em São Paulo conta em janeiro", () => {
    expect(
      normalizeTransaction(transaction({ date: "2027-01-01T03:30:00Z" })),
    ).toMatchObject({ date: "2027-01-01" });
  });

  it("RN-29: a direção vem de type e o valor é o módulo de amount", () => {
    expect(normalizeTransaction(transaction())).toEqual({
      status: "POSTED",
      direction: "inflow",
      amountCents: 123_456,
      date: "2026-12-10",
      ownTransfer: false,
    });
    expect(
      normalizeTransaction(transaction({ type: "DEBIT", amount: -50.1 })),
    ).toMatchObject({ direction: "outflow", amountCents: 5_010 });
    expect(
      normalizeTransaction(transaction({ type: "DEBIT", amount: 50.1 })),
    ).toMatchObject({ direction: "outflow", amountCents: 5_010 });
    expect(
      normalizeTransaction(transaction({ type: "CREDIT", amount: -7 })),
    ).toMatchObject({ direction: "inflow", amountCents: 700 });
  });

  it("RN-29: valor zero é aceito", () => {
    expect(normalizeTransaction(transaction({ amount: 0 }))).toMatchObject({
      amountCents: 0,
    });
  });

  it("RN-29: usa amountInAccountCurrency em moeda estrangeira", () => {
    expect(
      normalizeTransaction(
        transaction({
          currencyCode: "USD",
          amount: 10,
          amountInAccountCurrency: 55.25,
        }),
      ),
    ).toMatchObject({ amountCents: 5_525 });
    expect(
      normalizeTransaction(transaction({ currencyCode: "USD", amount: 10 })),
    ).toBeNull();
  });

  it("RN-29: sem currencyCode usa amount", () => {
    expect(
      normalizeTransaction(transaction({ currencyCode: undefined, amount: 3 })),
    ).toMatchObject({ amountCents: 300 });
  });

  it("RN-29: status é copiado como vem", () => {
    expect(
      normalizeTransaction(transaction({ status: "PENDING" })),
    ).toMatchObject({ status: "PENDING" });
  });

  it("RN-29: marca transferência própria pela categoria Same person transfer", () => {
    expect(OWN_TRANSFER_CATEGORY_PREFIX).toBe("same person transfer");
    for (const category of [
      "Same person transfer",
      "  Same person transfer - PIX ",
      "SAME PERSON TRANSFER - TED",
    ]) {
      expect(normalizeTransaction(transaction({ category }))).toMatchObject({
        ownTransfer: true,
      });
    }
    for (const category of [
      null,
      "Transfer - Internal",
      "Credit card payment",
      "Transfers",
    ]) {
      expect(normalizeTransaction(transaction({ category }))).toMatchObject({
        ownTransfer: false,
      });
    }
  });

  it("RN-29: operationType de mesma instituição não marca transferência própria", () => {
    expect(
      normalizeTransaction(
        transaction({ operationType: "TRANSFERENCIA_MESMA_INSTITUICAO" }),
      ),
    ).toMatchObject({ ownTransfer: false });
  });

  it("RN-29: rejeita sem id, date, type ou status, ou com valor inválido", () => {
    const invalid: PluggyResource[] = [
      { id: undefined },
      { id: "" },
      { date: undefined },
      { date: "ontem" },
      { type: undefined },
      { type: "TRANSFER" },
      { status: undefined },
      { amount: undefined },
      { amount: null },
      { amount: "abc" },
      { amount: 1e300 },
      { amount: true },
    ];
    for (const overrides of invalid) {
      expect(normalizeTransaction(transaction(overrides))).toBeNull();
    }
  });

  it("nunca lê description, paymentData, merchant nem outros campos pessoais", () => {
    const forbidden = new Set([
      "description",
      "descriptionRaw",
      "paymentData",
      "merchant",
      "creditCardMetadata",
      "balance",
    ]);
    const read: string[] = [];
    const resource = new Proxy(
      transaction({
        description: "SEGREDO",
        paymentData: { payer: { documentNumber: "SEGREDO" } },
      }),
      {
        get(target, key, receiver) {
          read.push(String(key));
          return Reflect.get(target, key, receiver);
        },
        ownKeys() {
          throw new Error("não pode percorrer as chaves");
        },
      },
    );
    expect(normalizeTransaction(resource)).not.toBeNull();
    expect(read.filter((key) => forbidden.has(key))).toEqual([]);
  });
});

describe("transactionWindow (SPEC-117)", () => {
  it("RN-29: competências corrente e anterior em São Paulo, com um dia de folga", () => {
    expect(transactionWindow(new Date("2026-12-13T12:00:00Z"))).toEqual({
      current: "2026-12",
      previous: "2026-11",
      dateFrom: "2026-10-31",
      dateTo: "2027-01-01",
    });
  });

  it("RN-29: 1º/1 às 01h UTC ainda é dezembro em São Paulo", () => {
    expect(transactionWindow(new Date("2027-01-01T01:00:00Z"))).toMatchObject({
      current: "2026-12",
      previous: "2026-11",
    });
  });

  it("RN-29: janeiro olha dezembro do ano anterior; fevereiro bissexto", () => {
    expect(transactionWindow(new Date("2027-01-15T12:00:00Z"))).toEqual({
      current: "2027-01",
      previous: "2026-12",
      dateFrom: "2026-11-30",
      dateTo: "2027-02-01",
    });
    expect(transactionWindow(new Date("2028-02-10T12:00:00Z"))).toMatchObject({
      dateTo: "2028-03-01",
    });
  });
});
