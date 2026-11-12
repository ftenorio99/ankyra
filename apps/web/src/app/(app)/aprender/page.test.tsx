// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import LearnPage from "./page";

describe("Aprender (CA8)", () => {
  it("lista as oito lições e mostra Glossário e Quiz sem destino", () => {
    render(<LearnPage />);
    expect(screen.getByText("valores de exemplo")).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { level: 1, name: "Aprender" }),
    ).toBeInTheDocument();
    expect(screen.getByText("0 de 8 lições lidas.")).toBeInTheDocument();
    expect(screen.getAllByText(/^\d · /)).toHaveLength(8);
    expect(
      screen.getByText("1 · O desafio do investidor brasileiro"),
    ).toBeInTheDocument();
    expect(screen.getByText("Glossário").closest("a")).toBeNull();
    expect(screen.getByText("Quiz").closest("a")).toBeNull();
  });
});
