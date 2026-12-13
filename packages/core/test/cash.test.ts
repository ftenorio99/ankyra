import { describe, expect, it } from "vitest";
import {
  type CashAccount,
  availableCash,
  isStaleObservation,
} from "../src/cash";

const NOW = new Date("2026-12-13T12:00:00.000Z");
const DAY = 24 * 60 * 60 * 1000;

function account(overrides: Partial<CashAccount> = {}): CashAccount {
  return {
    kind: "deposit",
    subtype: "CHECKING_ACCOUNT",
    balanceCents: null,
    availableBalanceCents: 0,
    observedAt: new Date(NOW.getTime() - DAY),
    ...overrides,
  };
}

describe("availableCash (CA1)", () => {
  it("RN-26: soma as contas correntes pelo saldo disponível", () => {
    const result = availableCash(
      [
        account({ availableBalanceCents: 150_000, balanceCents: 160_000 }),
        account({ availableBalanceCents: 2_500 }),
      ],
      NOW,
    );
    expect(result.totalCents).toBe(152_500);
    expect(result.accounts).toBe(2);
  });

  it("RN-26: usa o saldo contábil quando o disponível não é informado", () => {
    const result = availableCash(
      [account({ availableBalanceCents: null, balanceCents: 9_999 })],
      NOW,
    );
    expect(result.totalCents).toBe(9_999);
  });

  it("RN-26: conta de subtipo nulo entra no caixa", () => {
    const result = availableCash(
      [account({ subtype: null, availableBalanceCents: 1_000 })],
      NOW,
    );
    expect(result.totalCents).toBe(1_000);
    expect(result.accounts).toBe(1);
  });

  it("RN-26: ignora cartões, poupança e outros subtipos", () => {
    const result = availableCash(
      [
        account({ availableBalanceCents: 1_000 }),
        account({
          kind: "credit_card",
          subtype: "CREDIT_CARD",
          availableBalanceCents: null,
          balanceCents: 50_000,
        }),
        account({ subtype: "SAVINGS_ACCOUNT", availableBalanceCents: 70_000 }),
        account({ subtype: "OTHER", availableBalanceCents: 80_000 }),
      ],
      NOW,
    );
    expect(result.totalCents).toBe(1_000);
    expect(result.accounts).toBe(1);
  });

  it("RN-26: conta com os dois saldos nulos não entra no total nem na data", () => {
    const old = new Date(NOW.getTime() - 30 * DAY);
    const recent = new Date(NOW.getTime() - DAY);
    const result = availableCash(
      [
        account({
          availableBalanceCents: null,
          balanceCents: null,
          observedAt: old,
        }),
        account({ availableBalanceCents: 500, observedAt: recent }),
      ],
      NOW,
    );
    expect(result.totalCents).toBe(500);
    expect(result.oldestObservedAt).toEqual(recent);
    expect(result.stale).toBe(false);
    expect(result.accounts).toBe(1);
  });
});

describe("availableCash: saldo negativo (CA2)", () => {
  it("RN-26: saldo negativo reduz o total", () => {
    const result = availableCash(
      [
        account({ availableBalanceCents: 150_000 }),
        account({ availableBalanceCents: -20_000 }),
      ],
      NOW,
    );
    expect(result.totalCents).toBe(130_000);
  });

  it("RN-26: o total nunca fica abaixo de zero (+100,00 e −250,00 dão 0)", () => {
    const result = availableCash(
      [
        account({ availableBalanceCents: 10_000 }),
        account({ availableBalanceCents: -25_000 }),
      ],
      NOW,
    );
    expect(result.totalCents).toBe(0);
    expect(Object.is(result.totalCents, -0)).toBe(false);
  });
});

describe("availableCash: data e saldo antigo (CA3)", () => {
  it("RN-26: oldestObservedAt é a menor data entre as contas que entraram", () => {
    const older = new Date(NOW.getTime() - 3 * DAY);
    const newer = new Date(NOW.getTime() - DAY);
    const result = availableCash(
      [
        account({ observedAt: newer }),
        account({ observedAt: older }),
        // Poupança mais antiga não conta para a data.
        account({
          subtype: "SAVINGS_ACCOUNT",
          observedAt: new Date(NOW.getTime() - 20 * DAY),
        }),
      ],
      NOW,
    );
    expect(result.oldestObservedAt).toEqual(older);
    expect(result.stale).toBe(false);
  });

  it("RN-26: saldo com mais de 7 dias é antigo", () => {
    const result = availableCash(
      [account({ observedAt: new Date(NOW.getTime() - 7 * DAY - 1) })],
      NOW,
    );
    expect(result.stale).toBe(true);
  });

  it("RN-26: exatamente 7 dias não é antigo", () => {
    const result = availableCash(
      [account({ observedAt: new Date(NOW.getTime() - 7 * DAY) })],
      NOW,
    );
    expect(result.stale).toBe(false);
  });

  it("RN-26: sem conta, total zero, sem data e não antigo", () => {
    expect(availableCash([], NOW)).toEqual({
      totalCents: 0,
      oldestObservedAt: null,
      stale: false,
      accounts: 0,
    });
  });

  it("RN-26: valor que não é inteiro seguro lança RangeError", () => {
    expect(() =>
      availableCash([account({ availableBalanceCents: 10.5 })], NOW),
    ).toThrow(RangeError);
    expect(() =>
      availableCash(
        [account({ balanceCents: Number.MAX_SAFE_INTEGER + 1 })],
        NOW,
      ),
    ).toThrow(RangeError);
  });

  it("RN-26: data inválida lança RangeError", () => {
    expect(() =>
      availableCash([account({ observedAt: new Date("x") })], NOW),
    ).toThrow(RangeError);
    expect(() => availableCash([account()], new Date("x"))).toThrow(RangeError);
  });
});

describe("isStaleObservation (SPEC-118)", () => {
  it("RN-26: exatamente 7 dias ainda vale; um segundo a mais é antigo", () => {
    expect(isStaleObservation(new Date(NOW.getTime() - 7 * DAY), NOW)).toBe(
      false,
    );
    expect(
      isStaleObservation(new Date(NOW.getTime() - 7 * DAY - 1000), NOW),
    ).toBe(true);
    expect(() => isStaleObservation(new Date("x"), NOW)).toThrow(RangeError);
  });
});
