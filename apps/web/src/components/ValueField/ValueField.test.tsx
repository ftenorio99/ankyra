// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it } from "vitest";
import { ValueField } from "./ValueField";

function Controlled() {
  const [value, setValue] = useState("");
  return (
    <ValueField
      label="Quanto vai aportar"
      prefix="R$"
      value={value}
      onChange={setValue}
    />
  );
}

describe("ValueField (CA2)", () => {
  it("é um input com label e repassa o que foi digitado", async () => {
    const user = userEvent.setup();
    render(<Controlled />);
    const input = screen.getByLabelText("Quanto vai aportar");
    await user.type(input, "1500");
    expect(input).toHaveValue("1500");
  });

  it("em somente leitura mostra o valor e não aceita digitação", async () => {
    const user = userEvent.setup();
    render(
      <ValueField
        label="Aporte"
        value="5.000,00"
        onChange={() => {}}
        readOnly
      />,
    );
    const input = screen.getByLabelText("Aporte");
    await user.type(input, "9");
    expect(input).toHaveValue("5.000,00");
    expect(input).toHaveAttribute("readonly");
  });

  it("com erro mostra a frase abaixo do campo e marca o input como inválido", () => {
    render(
      <ValueField
        label="Valor"
        value="abc"
        onChange={() => {}}
        error="Valor inválido."
      />,
    );
    const input = screen.getByLabelText("Valor");
    expect(input).toHaveAttribute("aria-invalid", "true");
    expect(input).toHaveAccessibleDescription("Valor inválido.");
  });
});
