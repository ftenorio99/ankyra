// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { BigNumber } from "./BigNumber";

describe("BigNumber (CA2)", () => {
  it("mostra o valor e a legenda", () => {
    render(<BigNumber value="R$ 1.000,00" caption="patrimônio" />);
    expect(screen.getByText("R$ 1.000,00")).toBeInTheDocument();
    expect(screen.getByText("patrimônio")).toBeInTheDocument();
  });
});
