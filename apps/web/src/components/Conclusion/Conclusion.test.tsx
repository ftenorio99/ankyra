// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Conclusion } from "./Conclusion";

describe("Conclusion (CA2)", () => {
  it("mostra a frase principal e a continuação no mesmo título", () => {
    render(
      <Conclusion
        lead="Mês de aporte."
        rest="Compre o que está abaixo do alvo."
      />,
    );
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
      "Mês de aporte. Compre o que está abaixo do alvo.",
    );
  });

  it("funciona sem a continuação", () => {
    render(<Conclusion lead="Tudo no alvo." />);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
      "Tudo no alvo.",
    );
  });
});
