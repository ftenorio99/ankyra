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
});
