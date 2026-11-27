// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";
import { parseGlossary } from "../../../../server/glossary/glossary";
import { GlossarySearch } from "./glossary-search";

const terms = parseGlossary(
  [
    "| **Âncora** (bloco) | Parte parada em `CDI`. |",
    "| **Carteira Âncora** | A metodologia com **CDI** de base. |",
    "| **Alvo** | Peso desejado. |",
  ].join("\n"),
);

const field = () =>
  screen.getByRole("searchbox", { name: "Buscar no glossário" });

describe("GlossarySearch (SPEC-79 CA6)", () => {
  afterEach(cleanup);

  it("sem busca mostra todos e `<N> termos.` numa região aria-live", () => {
    render(<GlossarySearch terms={terms} />);
    expect(screen.getAllByRole("term")).toHaveLength(3);
    const count = screen.getByText("3 termos.");
    expect(count).toHaveAttribute("aria-live", "polite");
  });

  it("1 resultado, 2 ou mais e nenhum", async () => {
    const user = userEvent.setup();
    render(<GlossarySearch terms={terms} />);

    await user.type(field(), "alvo");
    expect(screen.getAllByRole("term")).toHaveLength(1);
    expect(screen.getByText("1 termo encontrado.")).toBeInTheDocument();

    await user.clear(field());
    await user.type(field(), "ancora");
    expect(screen.getAllByRole("term")).toHaveLength(2);
    expect(screen.getByText("2 termos encontrados.")).toBeInTheDocument();

    await user.clear(field());
    await user.type(field(), "xyzw");
    expect(screen.queryAllByRole("term")).toHaveLength(0);
    expect(screen.getByText("Nenhum termo encontrado.")).toBeInTheDocument();

    await user.clear(field());
    expect(screen.getAllByRole("term")).toHaveLength(3);
    expect(screen.getByText("3 termos.")).toBeInTheDocument();
  });

  it("mostra código em `code` e entrada maliciosa como texto, sem elementos novos", async () => {
    const user = userEvent.setup();
    const { container } = render(<GlossarySearch terms={terms} />);
    expect(container.querySelectorAll("code")).toHaveLength(1);
    await user.type(field(), "<img src=x onerror=alert(1)>");
    expect(container.querySelector("img")).toBeNull();
    expect(screen.getByText("Nenhum termo encontrado.")).toBeInTheDocument();
    const list = container.querySelector("dl");
    expect(list && within(list as HTMLElement).queryAllByRole("term")).toEqual(
      [],
    );
  });

  it("lista vazia: sem campo e com aviso", () => {
    render(<GlossarySearch terms={[]} />);
    expect(screen.queryByRole("searchbox")).toBeNull();
    expect(
      screen.getByText("O glossário ainda não tem termos."),
    ).toBeInTheDocument();
  });
});
