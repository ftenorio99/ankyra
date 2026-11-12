// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Navigation } from "./Navigation";

describe("Navigation (CA2)", () => {
  it("é um nav com links e marca o ativo com aria-current", () => {
    render(
      <Navigation
        activeHref="/plano"
        items={[
          { href: "/", label: "Hoje" },
          { href: "/plano", label: "Plano" },
        ]}
      />,
    );
    expect(
      screen.getByRole("navigation", { name: "Principal" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Plano" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(screen.getByRole("link", { name: "Hoje" })).not.toHaveAttribute(
      "aria-current",
    );
  });
});
