// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { PrimaryButton } from "./PrimaryButton";

describe("PrimaryButton (CA2)", () => {
  it("é um button do tipo button por padrão", () => {
    render(<PrimaryButton>Concluir</PrimaryButton>);
    expect(screen.getByRole("button", { name: "Concluir" })).toHaveAttribute(
      "type",
      "button",
    );
  });
});
