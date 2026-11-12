// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it } from "vitest";
import { Selector } from "./Selector";

const options = [
  { value: "a", label: "Aporte" },
  { value: "i", label: "Integral" },
  { value: "s", label: "Simulação" },
];

function Controlled() {
  const [value, setValue] = useState("a");
  return (
    <Selector
      legend="Modo"
      name="mode"
      options={options}
      value={value}
      onChange={setValue}
    />
  );
}

describe("Selector (CA2, CA7)", () => {
  it("é um grupo de rádios com label e legenda", () => {
    render(<Controlled />);
    expect(screen.getByRole("group", { name: "Modo" })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "Aporte" })).toBeChecked();
  });

  it("troca de opção com as setas e mantém o foco na opção ativa", async () => {
    const user = userEvent.setup();
    render(<Controlled />);
    await user.tab();
    expect(screen.getByRole("radio", { name: "Aporte" })).toHaveFocus();
    await user.keyboard("{ArrowRight}");
    expect(screen.getByRole("radio", { name: "Integral" })).toBeChecked();
    expect(screen.getByRole("radio", { name: "Integral" })).toHaveFocus();
    await user.keyboard("{ArrowLeft}");
    expect(screen.getByRole("radio", { name: "Aporte" })).toBeChecked();
  });

  it("desabilitado mantém a opção marcada e não deixa trocar", () => {
    render(
      <Selector
        legend="Modo"
        name="modo-leitura"
        value="aporte"
        onChange={() => {}}
        disabled
        options={[
          { value: "aporte", label: "Aporte" },
          { value: "integral", label: "Integral" },
        ]}
      />,
    );
    expect(screen.getByRole("radio", { name: "Aporte" })).toBeChecked();
    expect(screen.getByRole("radio", { name: "Integral" })).toBeDisabled();
  });
});
