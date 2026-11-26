// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { BacktestResultsSection } from "./backtest-results-section";

const value = (label: string) =>
  screen.getByText(label).nextElementSibling?.textContent;

const expectRows = (portfolio: string, lci: string, cdi: string) => {
  expect(value("Carteira Âncora")).toBe(portfolio);
  expect(value("LCI/LCA")).toBe(lci);
  expect(value("CDI")).toBe(cdi);
};

describe("BacktestResultsSection (SPEC-54, CA11)", () => {
  it("abre em Desde 2012, após IR e taxas", () => {
    render(<BacktestResultsSection />);
    expect(screen.getByRole("radio", { name: "Desde 2012" })).toBeChecked();
    expect(
      screen.getByRole("radio", { name: "Após IR e taxas" }),
    ).toBeChecked();
    expectRows("11,3% a.a.", "9,2% a.a.", "8,8% a.a.");
    expect(
      screen.getByText(
        "De jan 2012 a out 2026, com R$ 100 mil iniciais e R$ 5 mil por mês. Resultados de testes históricos. O que vale é o acompanhamento a partir de nov/2026.",
      ),
    ).toBeInTheDocument();
  });

  it.each([
    ["Desde 2012", "Bruto", "12,7", "9,2", "10,0", "De jan 2012"],
    ["Desde 2012", "Após IR e taxas", "11,3", "9,2", "8,8", "De jan 2012"],
    ["Desde mai 2022", "Bruto", "13,5", "12,1", "13,2", "De mai 2022"],
    [
      "Desde mai 2022",
      "Após IR e taxas",
      "11,8",
      "12,1",
      "11,3",
      "De mai 2022",
    ],
  ])("mostra %s, %s", async (period, tax, portfolio, lci, cdi, rangeStart) => {
    const user = userEvent.setup();
    render(<BacktestResultsSection />);
    await user.click(screen.getByRole("radio", { name: period }));
    await user.click(screen.getByRole("radio", { name: tax }));
    expectRows(`${portfolio}% a.a.`, `${lci}% a.a.`, `${cdi}% a.a.`);
    expect(
      screen.getByText(new RegExp(`^${rangeStart} a out 2026, com`)),
    ).toBeInTheDocument();
  });

  it("RN-15: trocar o imposto não muda a LCI/LCA", async () => {
    const user = userEvent.setup();
    render(<BacktestResultsSection />);
    for (const period of ["Desde 2012", "Desde mai 2022"]) {
      await user.click(screen.getByRole("radio", { name: period }));
      await user.click(screen.getByRole("radio", { name: "Após IR e taxas" }));
      const net = value("LCI/LCA");
      await user.click(screen.getByRole("radio", { name: "Bruto" }));
      expect(value("LCI/LCA")).toBe(net);
    }
  });
});
