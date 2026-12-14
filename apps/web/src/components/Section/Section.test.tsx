// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Section } from "./Section";

describe("Section (CA2)", () => {
  it("mostra o rótulo e o conteúdo", () => {
    render(
      <Section label="Carteira">
        <p>conteúdo</p>
      </Section>,
    );
    expect(
      screen.getByRole("heading", { name: "Carteira" }),
    ).toBeInTheDocument();
    expect(screen.getByText("conteúdo")).toBeInTheDocument();
  });

  it("aceita uma âncora opcional (SPEC-118)", () => {
    const { container } = render(
      <Section label="Open Finance" id="open-finance">
        <p>conexões</p>
      </Section>,
    );
    expect(container.querySelector("section#open-finance")).not.toBeNull();
  });
});
