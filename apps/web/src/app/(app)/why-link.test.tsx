// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { findLesson } from "../../server/lessons/lesson-files";
import { WhyLink } from "./why-link";

vi.mock("../../server/lessons/lesson-files", () => ({
  findLesson: vi.fn(),
}));

describe("WhyLink (SPEC-81 CA2)", () => {
  it("mostra 'Por quê? <título>' com o link para a lição da tela", () => {
    vi.mocked(findLesson).mockReturnValue({
      slug: "05-regras-de-gestao-testadas",
      order: 5,
      title: "Título lido do arquivo",
      summary: "Resumo.",
      body: "",
    });
    render(<WhyLink screen="signals" />);
    expect(findLesson).toHaveBeenCalledWith("05-regras-de-gestao-testadas");
    expect(
      screen.getByRole("link", { name: "Por quê? Título lido do arquivo" }),
    ).toHaveAttribute("href", "/aprender/05-regras-de-gestao-testadas");
  });

  it("sem a lição, não renderiza nada e não lança erro", () => {
    vi.mocked(findLesson).mockReturnValue(null);
    const { container } = render(<WhyLink screen="today" />);
    expect(container).toBeEmptyDOMElement();
  });
});
