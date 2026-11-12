// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { SecondaryButton } from "./SecondaryButton";

describe("SecondaryButton (CA2)", () => {
  it("é um button e aceita type submit", () => {
    render(<SecondaryButton type="submit">Enviar</SecondaryButton>);
    expect(screen.getByRole("button", { name: "Enviar" })).toHaveAttribute(
      "type",
      "submit",
    );
  });
});
