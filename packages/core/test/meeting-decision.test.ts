import { describe, expect, it } from "vitest";
import { type SelicSeries, meetingDecision } from "../src/index";

// Reunião de teste: termina em 2026-09-16, e a nova meta conta até 2026-09-23.
const MEETING = { start: "2026-09-15", end: "2026-09-16" };

describe("meetingDecision (RN-04, SPEC-49 CA6)", () => {
  it("RN-04: alta no dia seguinte ao fim da reunião é rise, com a variação e o valor novo", () => {
    const series: SelicSeries = [
      { date: "2026-08-05", value: 14.5 },
      { date: "2026-09-17", value: 14.75 },
    ];
    expect(meetingDecision(series, MEETING)).toEqual({
      kind: "rise",
      date: "2026-09-17",
      changePp: 0.25,
      value: 14.75,
    });
  });

  it("RN-04: corte é cut, com a variação negativa", () => {
    const series: SelicSeries = [
      { date: "2026-08-05", value: 14.75 },
      { date: "2026-09-17", value: 14.5 },
    ];
    expect(meetingDecision(series, MEETING)).toEqual({
      kind: "cut",
      date: "2026-09-17",
      changePp: -0.25,
      value: 14.5,
    });
  });

  it("RN-04: mudança em end + 7 dias ainda conta", () => {
    const series: SelicSeries = [
      { date: "2026-08-05", value: 14.5 },
      { date: "2026-09-23", value: 14.75 },
    ];
    expect(meetingDecision(series, MEETING).kind).toBe("rise");
  });

  it("RN-04: mudança em end + 8 dias não conta: é manutenção com a meta de antes", () => {
    const series: SelicSeries = [
      { date: "2026-08-05", value: 14.5 },
      { date: "2026-09-24", value: 14.75 },
      { date: "2026-10-05", value: 14.75 },
    ];
    expect(meetingDecision(series, MEETING)).toEqual({
      kind: "hold",
      value: 14.5,
    });
  });

  it("RN-04: a mudança com a data do próprio fim da reunião não é decisão daquela reunião", () => {
    const series: SelicSeries = [
      { date: "2026-08-05", value: 14.5 },
      { date: "2026-09-16", value: 14.75 },
      { date: "2026-09-20", value: 14.75 },
    ];
    expect(meetingDecision(series, MEETING)).toEqual({
      kind: "hold",
      value: 14.75,
    });
  });

  it("RN-04: série que termina no fim da reunião é pending", () => {
    const series: SelicSeries = [{ date: "2026-08-05", value: 14.5 }];
    expect(meetingDecision(series, MEETING)).toEqual({ kind: "pending" });
  });

  it("RN-04: série que começa depois do fim da reunião é pending", () => {
    const series: SelicSeries = [{ date: "2026-09-30", value: 14.5 }];
    expect(meetingDecision(series, MEETING)).toEqual({ kind: "pending" });
  });

  it("RN-04: série sem mudança depois da reunião é manutenção em valor do fim da reunião", () => {
    const series: SelicSeries = [
      { date: "2026-08-05", value: 14.5 },
      { date: "2026-09-30", value: 14.5 },
    ];
    expect(meetingDecision(series, MEETING)).toEqual({
      kind: "hold",
      value: 14.5,
    });
  });
});
