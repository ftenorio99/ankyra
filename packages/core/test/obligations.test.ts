import { describe, expect, it } from "vitest";
import {
  OBLIGATION_HORIZON_DAYS,
  type Obligation,
  classifyObligation,
  dueObligationsIncomplete,
  dueObligationsTotal,
  loanObligation,
} from "../src";

const TODAY = "2026-12-13";

function obligation(
  dueDate: string | null,
  amountCents: number | null = 10_000,
): Obligation {
  return { source: "credit_card", amountCents, dueDate };
}

describe("classifyObligation (CA1)", () => {
  it("RN-28: o horizonte das obrigações próximas é de 30 dias", () => {
    expect(OBLIGATION_HORIZON_DAYS).toBe(30);
  });

  it("RN-28: vencimento hoje é próxima", () => {
    expect(classifyObligation(obligation("2026-12-13"), TODAY)).toBe(
      "upcoming",
    );
  });

  it("RN-28: vencimento ontem com valor é vencida", () => {
    expect(classifyObligation(obligation("2026-12-12", 100), TODAY)).toBe(
      "overdue",
    );
  });

  it("RN-28: vencimento em 30 dias é próxima", () => {
    expect(classifyObligation(obligation("2027-01-12"), TODAY)).toBe(
      "upcoming",
    );
  });

  it("RN-28: vencimento em 31 dias é futura", () => {
    expect(classifyObligation(obligation("2027-01-13"), TODAY)).toBe("future");
  });

  it("RN-28: sem data é sem data", () => {
    expect(classifyObligation(obligation(null), TODAY)).toBe("no_date");
    expect(classifyObligation(obligation(null, 0), TODAY)).toBe("no_date");
    expect(classifyObligation(obligation(null, null), TODAY)).toBe("no_date");
  });

  it("RN-28: a virada de ano conta pelo calendário", () => {
    expect(classifyObligation(obligation("2027-01-30"), "2026-12-31")).toBe(
      "upcoming",
    );
    expect(classifyObligation(obligation("2027-01-31"), "2026-12-31")).toBe(
      "future",
    );
  });

  it("RN-28: o horizonte atravessa fevereiro de ano bissexto", () => {
    // 2028-02-15 + 30 = 2028-03-16 (fevereiro com 29 dias).
    expect(classifyObligation(obligation("2028-03-16"), "2028-02-15")).toBe(
      "upcoming",
    );
    expect(classifyObligation(obligation("2028-03-17"), "2028-02-15")).toBe(
      "future",
    );
    // 2027-02-15 + 30 = 2027-03-17 (fevereiro com 28 dias).
    expect(classifyObligation(obligation("2027-03-17"), "2027-02-15")).toBe(
      "upcoming",
    );
  });
});

describe("fatura zerada e valor não informado (CA2)", () => {
  it("RN-28: fatura zerada vencida não conta como vencida", () => {
    const zero = obligation("2026-12-12", 0);
    expect(classifyObligation(zero, TODAY)).toBe("settled");
    expect(dueObligationsTotal([zero], TODAY)).toBe(0);
    expect(dueObligationsIncomplete([zero], TODAY)).toBe(false);
  });

  it("RN-28: fatura zerada que vence hoje ou depois segue pela data", () => {
    expect(classifyObligation(obligation("2026-12-13", 0), TODAY)).toBe(
      "upcoming",
    );
    expect(classifyObligation(obligation("2027-02-01", 0), TODAY)).toBe(
      "future",
    );
  });

  it("RN-28: valor não informado com data passada é vencida, fora da soma e incompleta", () => {
    const unknown = obligation("2026-12-12", null);
    expect(classifyObligation(unknown, TODAY)).toBe("overdue");
    expect(
      dueObligationsTotal([unknown, obligation("2026-12-20", 5_000)], TODAY),
    ).toBe(5_000);
    expect(dueObligationsIncomplete([unknown], TODAY)).toBe(true);
  });

  it("RN-28: valor não informado só torna incompleto se for vencida ou próxima", () => {
    expect(
      dueObligationsIncomplete(
        [obligation("2027-03-01", null), obligation(null, null)],
        TODAY,
      ),
    ).toBe(false);
    expect(
      dueObligationsIncomplete([obligation("2026-12-20", null)], TODAY),
    ).toBe(true);
    expect(dueObligationsIncomplete([], TODAY)).toBe(false);
  });
});

describe("dueObligationsTotal (CA3)", () => {
  it("RN-28: soma só as vencidas e as próximas", () => {
    expect(
      dueObligationsTotal(
        [
          obligation("2026-12-01", 100),
          obligation("2026-12-20", 250),
          obligation("2027-02-01", 900),
          obligation(null, 400),
        ],
        TODAY,
      ),
    ).toBe(350);
  });

  it("RN-28: lista vazia dá 0", () => {
    expect(dueObligationsTotal([], TODAY)).toBe(0);
  });

  it.each(["2026-13-01", "2026-02-30", "13/12/2026", ""])(
    "RN-28: recusa today inválido %j",
    (today) => {
      expect(() => classifyObligation(obligation("2026-12-13"), today)).toThrow(
        RangeError,
      );
      expect(() => dueObligationsTotal([], today)).toThrow(RangeError);
      expect(() => dueObligationsIncomplete([], today)).toThrow(RangeError);
    },
  );

  it("RN-28: recusa vencimento inválido", () => {
    expect(() => classifyObligation(obligation("2026-11-31"), TODAY)).toThrow(
      RangeError,
    );
  });

  it.each([-1, 1.5, Number.NaN, Number.MAX_SAFE_INTEGER + 2])(
    "RN-28: recusa valor %j",
    (amount) => {
      expect(() =>
        classifyObligation(obligation("2026-12-20", amount), TODAY),
      ).toThrow(RangeError);
      expect(() =>
        dueObligationsTotal([obligation("2027-05-01", amount)], TODAY),
      ).toThrow(RangeError);
    },
  );
});

describe("parcelas de empréstimo (SPEC-116, CA6)", () => {
  const loan = (
    nextDueDate: string | null,
    installmentCents: number | null = 80_000,
    outstandingBalanceCents: number | null = 1_000_000,
  ) => ({ outstandingBalanceCents, installmentCents, nextDueDate });

  it("RN-28: a próxima parcela vira obrigação de origem loan", () => {
    expect(loanObligation(loan("2027-01-05"))).toEqual({
      source: "loan",
      amountCents: 80_000,
      dueDate: "2027-01-05",
    });
  });

  it("RN-28: empréstimo quitado não é obrigação", () => {
    expect(loanObligation(loan("2027-01-05", 80_000, 0))).toBeNull();
  });

  it("RN-28: parcela vencida, próxima, futura e sem data pelo vencimento", () => {
    const at = (date: string | null) =>
      classifyObligation(loanObligation(loan(date))!, TODAY);
    expect(at("2026-12-10")).toBe("overdue");
    expect(at("2027-01-05")).toBe("upcoming");
    expect(at("2027-02-20")).toBe("future");
    expect(at(null)).toBe("no_date");
  });

  it("RN-28: o total soma a fatura e as parcelas vencidas e próximas com valor", () => {
    const obligations = [
      obligation("2026-12-20", 100_000),
      loanObligation(loan("2026-12-10", 80_000))!,
      loanObligation(loan("2027-01-05", 30_000))!,
      loanObligation(loan("2027-02-20", 50_000))!,
      loanObligation(loan(null, 70_000))!,
    ];
    expect(dueObligationsTotal(obligations, TODAY)).toBe(210_000);
    expect(dueObligationsIncomplete(obligations, TODAY)).toBe(false);
  });

  it("RN-28: parcela próxima sem valor torna as obrigações incompletas", () => {
    const obligations = [
      obligation("2026-12-20", 100_000),
      loanObligation(loan("2027-01-05", null))!,
    ];
    expect(dueObligationsTotal(obligations, TODAY)).toBe(100_000);
    expect(dueObligationsIncomplete(obligations, TODAY)).toBe(true);
  });

  it("RN-28: parcela futura ou sem data sem valor não torna incompleto", () => {
    expect(
      dueObligationsIncomplete(
        [
          loanObligation(loan("2027-02-20", null))!,
          loanObligation(loan(null, null))!,
        ],
        TODAY,
      ),
    ).toBe(false);
  });
});

describe("obrigações de recurso desatualizado (SPEC-118)", () => {
  it("RN-28: vencida ou próxima de recurso antigo fica fora da soma e deixa as obrigações incompletas", () => {
    const list: Obligation[] = [
      { ...obligation("2026-12-20", 30_000), outdated: true },
      obligation("2026-12-15", 10_000),
    ];
    expect(dueObligationsTotal(list, TODAY)).toBe(10_000);
    expect(dueObligationsIncomplete(list, TODAY)).toBe(true);
  });

  it("RN-28: obrigação futura de recurso antigo não deixa as obrigações incompletas", () => {
    const list: Obligation[] = [
      { ...obligation("2027-03-01", 30_000), outdated: true },
    ];
    expect(dueObligationsTotal(list, TODAY)).toBe(0);
    expect(dueObligationsIncomplete(list, TODAY)).toBe(false);
  });
});
