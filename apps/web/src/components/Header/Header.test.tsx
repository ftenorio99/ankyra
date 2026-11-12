// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Header } from "./Header";

describe("Header (CA2)", () => {
  it("mostra o nome do app e a competência", () => {
    render(<Header appName="Âncora" period="nov 2026" />);
    expect(screen.getByRole("banner")).toHaveTextContent("Âncora");
    expect(screen.getByText("nov 2026")).toBeInTheDocument();
  });
});
