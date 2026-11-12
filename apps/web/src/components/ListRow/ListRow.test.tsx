// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ListRow } from "./ListRow";

describe("ListRow (CA2)", () => {
  it("mostra o rótulo e o valor", () => {
    render(<ListRow label="IMA-B 5" value="R$ 30,00" />);
    expect(screen.getByText("IMA-B 5")).toBeInTheDocument();
    expect(screen.getByText("R$ 30,00")).toBeInTheDocument();
  });
});
