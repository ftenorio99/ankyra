// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ActionLink } from "./ActionLink";

describe("ActionLink (CA2)", () => {
  it("é um link com seta decorativa", () => {
    render(<ActionLink href="/carteira">Informe suas posições</ActionLink>);
    const link = screen.getByRole("link", { name: "Informe suas posições" });
    expect(link).toHaveAttribute("href", "/carteira");
    expect(link).toHaveTextContent("→");
  });
});
