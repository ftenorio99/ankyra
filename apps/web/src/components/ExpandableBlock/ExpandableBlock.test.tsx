// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { ExpandableBlock } from "./ExpandableBlock";

describe("ExpandableBlock (CA2, CA7)", () => {
  it("é um botão com aria-expanded e aria-controls apontando para a região", () => {
    render(
      <ExpandableBlock title="Por quê?">
        <p>detalhe</p>
      </ExpandableBlock>,
    );
    const button = screen.getByRole("button", { name: /Por quê\?/ });
    expect(button).toHaveAttribute("aria-expanded", "false");
    const region = document.getElementById(
      button.getAttribute("aria-controls") ?? "",
    );
    expect(region).not.toBeNull();
    expect(region).not.toBeVisible();
  });

  it("abre e fecha com Enter e com Espaço, mantendo o foco no botão", async () => {
    const user = userEvent.setup();
    render(
      <ExpandableBlock title="Por quê?">
        <p>detalhe</p>
      </ExpandableBlock>,
    );
    const button = screen.getByRole("button", { name: /Por quê\?/ });
    await user.tab();
    expect(button).toHaveFocus();
    await user.keyboard("{Enter}");
    expect(button).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("region", { name: /Por quê\?/ })).toBeVisible();
    await user.keyboard(" ");
    expect(button).toHaveAttribute("aria-expanded", "false");
    expect(button).toHaveFocus();
  });

  it("pode começar aberto", () => {
    render(
      <ExpandableBlock title="Aberto" defaultOpen>
        <p>visível</p>
      </ExpandableBlock>,
    );
    expect(screen.getByText("visível")).toBeVisible();
  });
});
