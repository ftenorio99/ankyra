// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { listLessons } from "../../../server/lessons/lesson-files";
import { buildLessonsOverview } from "../../../server/lessons/progress";
import { loadSessionLessons } from "../../../server/lessons/session-lessons";
import LearnPage from "./page";

vi.mock("../../../server/lessons/session-lessons", () => ({
  loadSessionLessons: vi.fn(),
}));

const lessons = listLessons();

async function renderWith(readCount: number) {
  const reads = lessons.slice(0, readCount).map((lesson) => ({
    slug: lesson.slug,
    readAt: new Date("2026-11-26T12:00:00Z"),
  }));
  vi.mocked(loadSessionLessons).mockResolvedValue(
    buildLessonsOverview(lessons, reads),
  );
  return render(await LearnPage());
}

const barWidth = (label: string) =>
  (screen.getByRole("img", { name: label }).firstElementChild as HTMLElement)
    .style.width;

describe("Aprender (SPEC-78 CA7)", () => {
  afterEach(cleanup);

  it("mostra o progresso, as oito lições com link, estado e resumo", async () => {
    await renderWith(2);
    expect(
      screen.getByRole("heading", { level: 1, name: "Aprender" }),
    ).toBeInTheDocument();
    expect(screen.getByText("2 de 8 lições lidas.")).toBeInTheDocument();
    expect(barWidth("2 de 8 lições lidas.")).toBe("25%");
    const links = screen.getAllByRole("link");
    expect(links.map((link) => link.getAttribute("href"))).toEqual([
      ...lessons.map((lesson) => `/aprender/${lesson.slug}`),
      "/aprender/glossario",
      "/aprender/quiz",
    ]);
    expect(links[0]).toHaveTextContent(
      "1 · O desafio do investidor brasileiro",
    );
    expect(screen.getAllByText("lida")).toHaveLength(2);
    expect(screen.getAllByText("não lida")).toHaveLength(6);
    for (const lesson of lessons) {
      expect(screen.getByText(lesson.summary)).toBeInTheDocument();
    }
    expect(screen.getByRole("link", { name: "Glossário" })).toHaveAttribute(
      "href",
      "/aprender/glossario",
    );
    expect(screen.getByRole("link", { name: "Quiz" })).toHaveAttribute(
      "href",
      "/aprender/quiz",
    );
    expect(screen.queryByText("valores de exemplo")).toBeNull();
    // SPEC-81 CA7: Aprender é o destino, sem link "por quê?".
    expect(screen.queryByRole("link", { name: /^Por quê\?/ })).toBeNull();
  });

  it.each([
    [0, "0%"],
    [8, "100%"],
  ])("com %i lidas a barra tem %s", async (count, width) => {
    await renderWith(count);
    expect(barWidth(`${count} de 8 lições lidas.`)).toBe(width);
  });
});
