import { describe, expect, it } from "vitest";
import type { SelicSeries } from "@ankyra/core";
import { pendingReminders } from "./reminders";

const DOMAIN = "ankyra.example.com";

// Meta estável desde 2026-06, com a série cobrindo até `until`.
function series(until: string, extra: SelicSeries = []): SelicSeries {
  return [
    { date: "2026-06-18", value: 15 },
    { date: until, value: 15 },
    ...extra,
  ];
}

const at = (iso: string) => new Date(iso);

describe("pendingReminders: lembrete do plano (SPEC-94)", () => {
  it("RN-03 RF-64: com a Selic cobrindo fim e alvo aberto, avisa o plano de alvo", () => {
    const result = pendingReminders({
      series: series("2026-11-30"),
      now: at("2026-12-01T23:10:00Z"),
      hasActiveClose: false,
      domain: DOMAIN,
    });
    expect(result).toStrictEqual([
      {
        kind: "plan-available",
        key: "2026-12",
        text: "O plano de dezembro está disponível. Tipo: aporte. Abra o Ankyra para conferir: https://ankyra.example.com/",
      },
    ]);
  });

  it("RN-06: no fechamento de trimestre o tipo é rebalanceamento integral", () => {
    const [reminder] = pendingReminders({
      series: series("2026-12-31"),
      now: at("2027-01-02T11:00:00Z"),
      hasActiveClose: false,
      domain: DOMAIN,
    });
    expect(reminder?.key).toBe("2027-01");
    expect(reminder?.text).toContain(
      "O plano de janeiro está disponível. Tipo: rebalanceamento integral.",
    );
  });

  it("RN-23: sem a Selic cobrir o último dia de fim, não avisa", () => {
    expect(
      pendingReminders({
        series: series("2026-11-29"),
        now: at("2026-12-01T11:00:00Z"),
        hasActiveClose: false,
        domain: DOMAIN,
      }),
    ).toStrictEqual([]);
  });

  it("RN-24: com alvo já concluído, não avisa", () => {
    expect(
      pendingReminders({
        series: series("2026-12-10"),
        now: at("2026-12-12T11:00:00Z"),
        hasActiveClose: true,
        domain: DOMAIN,
      }),
    ).toStrictEqual([]);
  });

  it("usa o mês de São Paulo: 01/12 às 01:00 UTC ainda é novembro", () => {
    const result = pendingReminders({
      series: series("2026-10-31"),
      now: at("2026-12-01T01:00:00Z"),
      hasActiveClose: false,
      domain: DOMAIN,
    });
    expect(result.map((item) => item.key)).toStrictEqual(["2026-11"]);
  });
});

describe("pendingReminders: aviso da Selic (SPEC-94)", () => {
  it("RN-21 RF-35: mudança depois de fim avisa com data e valores", () => {
    const result = pendingReminders({
      series: series("2026-11-30", [{ date: "2026-12-10", value: 14.75 }]),
      now: at("2026-12-10T23:10:00Z"),
      hasActiveClose: true,
      domain: DOMAIN,
    });
    expect(result).toStrictEqual([
      {
        kind: "selic-change",
        key: "2026-12-10",
        text: "A meta Selic mudou em 10/12: de 15,00% para 14,75%. O plano deste mês não muda; a regra é reavaliada no fechamento de dezembro. Detalhes na tela Sinais: https://ankyra.example.com/sinais",
      },
    ]);
  });

  it("RN-21: mudança no último dia de fim já entrou no fechamento e não avisa", () => {
    const result = pendingReminders({
      series: [
        { date: "2026-06-18", value: 15 },
        { date: "2026-11-30", value: 14.75 },
      ],
      now: at("2026-12-02T11:00:00Z"),
      hasActiveClose: true,
      domain: DOMAIN,
    });
    expect(result).toStrictEqual([]);
  });

  it("RN-21: mudança com mais de 10 dias não avisa", () => {
    const result = pendingReminders({
      series: series("2026-11-30", [{ date: "2026-12-02", value: 14.75 }]),
      now: at("2026-12-13T11:00:00Z"),
      hasActiveClose: true,
      domain: DOMAIN,
    });
    expect(result).toStrictEqual([]);
  });

  it("os dois avisos podem sair juntos", () => {
    const result = pendingReminders({
      series: series("2026-11-30", [{ date: "2026-12-01", value: 15.25 }]),
      now: at("2026-12-01T23:10:00Z"),
      hasActiveClose: false,
      domain: DOMAIN,
    });
    expect(result.map((item) => item.kind)).toStrictEqual([
      "plan-available",
      "selic-change",
    ]);
  });
});
