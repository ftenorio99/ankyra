// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { loadSessionLesson } from "../../../../server/lessons/session-lessons";
import LessonPage from "./page";

const notFound = vi.hoisted(() =>
  vi.fn(() => {
    throw new Error("NEXT_NOT_FOUND");
  }),
);

vi.mock("next/navigation", () => ({
  notFound,
  useRouter: () => ({ refresh: vi.fn() }),
}));
vi.mock("../../../../server/lessons/session-lessons", () => ({
  loadSessionLesson: vi.fn(),
}));

const BODY = `
Parágrafo com **negrito**.

## Uma seção

- primeiro item
- segundo item

| Classe | Peso |
|---|---|
| CDI | 40% |

> Uma citação.

<script>window.invadido = true</script>

Texto com <img src="x" onerror="alert(1)"> no meio.

<img src="y">
`;

const params = Promise.resolve({ licao: "01-teste" });

describe("lição (SPEC-78 CA8)", () => {
  afterEach(cleanup);

  async function renderLesson() {
    vi.mocked(loadSessionLesson).mockResolvedValue({
      lesson: {
        slug: "01-teste",
        order: 1,
        title: "Título da lição",
        summary: "Resumo da lição.",
        body: BODY,
      },
      total: 8,
      read: false,
    });
    return render(await LessonPage({ params }));
  }

  it("mostra a posição, o título, o resumo e o corpo", async () => {
    await renderLesson();
    expect(screen.getByText("Lição 1 de 8")).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { level: 1, name: "Título da lição" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Resumo da lição.")).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { level: 2, name: "Uma seção" }),
    ).toBeInTheDocument();
    expect(screen.getAllByRole("listitem")).toHaveLength(2);
    expect(screen.getByRole("table")).toBeInTheDocument();
    expect(screen.getByRole("cell", { name: "40%" })).toBeInTheDocument();
    expect(screen.getByText("negrito").tagName).toBe("STRONG");
    expect(screen.getByText("Não lida.")).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Voltar para Aprender" }),
    ).toHaveAttribute("href", "/aprender");
  });

  it("ignora o HTML cru do Markdown", async () => {
    const { container } = await renderLesson();
    expect(container.querySelector("script")).toBeNull();
    expect(container.querySelector("img")).toBeNull();
    expect(container.textContent).not.toContain("<script");
    expect(container.textContent).not.toContain("<img");
  });

  it("slug desconhecido chama notFound()", async () => {
    vi.mocked(loadSessionLesson).mockResolvedValue(null);
    await expect(LessonPage({ params })).rejects.toThrow("NEXT_NOT_FOUND");
    expect(notFound).toHaveBeenCalled();
  });
});
