// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { AllocationBar } from "./AllocationBar";

describe("AllocationBar (CA2, CA5)", () => {
  it("expõe o texto alternativo com atual e alvo em formato brasileiro", () => {
    render(<AllocationBar label="Âncora" current={38.5} target={40} />);
    expect(
      screen.getByRole("img", { name: "Âncora: atual 38,5%, alvo 40%" }),
    ).toBeInTheDocument();
  });

  it("acima de 50% limita a barra a 100% e mostra o valor real no texto", () => {
    render(<AllocationBar label="Âncora" current={72} target={40} />);
    const bar = screen.getByRole("img", {
      name: "Âncora: atual 72%, alvo 40%",
    });
    expect((bar.firstElementChild as HTMLElement).style.width).toBe("100%");
    expect((bar.lastElementChild as HTMLElement).style.left).toBe("80%");
  });

  it("lança RangeError com valores fora do intervalo", () => {
    expect(() =>
      render(<AllocationBar label="x" current={-1} target={10} />),
    ).toThrow(RangeError);
    expect(() =>
      render(<AllocationBar label="x" current={10} target={101} />),
    ).toThrow(RangeError);
    expect(() =>
      render(<AllocationBar label="x" current={10} target={-0.1} />),
    ).toThrow(RangeError);
    expect(() =>
      render(<AllocationBar label="x" current={Number.NaN} target={10} />),
    ).toThrow(RangeError);
  });

  it("aceita os limites 0 e 100 do alvo", () => {
    render(<AllocationBar label="a" current={0} target={0} />);
    render(<AllocationBar label="b" current={0} target={100} />);
    expect(screen.getAllByRole("img")).toHaveLength(2);
  });
});
