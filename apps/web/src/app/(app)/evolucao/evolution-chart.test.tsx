// @vitest-environment jsdom
import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { EvolutionPoint } from "../../../server/contracts/evolution";
import { EvolutionChart } from "./evolution-chart";
import { LABEL_GAP, VIEW_BOX } from "./evolution-chart-geometry";

// Exemplo da SPEC-53: ponto-base e dois meses fechados.
const POINTS: EvolutionPoint[] = [
  { month: "2026-10", theoretical: 100, cdi: 100, lci: 100, real: 100 },
  { month: "2026-11", theoretical: 101.05, cdi: 101, lci: 100.92, real: 102 },
  { month: "2026-12", theoretical: 103, cdi: 102.01, lci: 101.85, real: 104 },
];

const WARNING = /A cota real parte dos fechamentos/;

function draw(points: EvolutionPoint[]) {
  const { container } = render(<EvolutionChart points={points} />);
  const svg = container.querySelector("svg")!;
  const line = (key: string) =>
    svg.querySelector(`polyline[data-series="${key}"]`);
  const vertices = (key: string) =>
    line(key)!
      .getAttribute("points")!
      .split(" ")
      .map((pair) => pair.split(",").map(Number) as [number, number]);
  const labels = () =>
    Array.from(svg.querySelectorAll("text[data-label]"), (text) => ({
      key: text.getAttribute("data-label")!,
      text: text.textContent,
      y: Number(text.getAttribute("y")),
    }));
  return { container, svg, line, vertices, labels };
}

const withoutReal = (points: EvolutionPoint[], from: number) =>
  points.map((point, i) => (i >= from ? { ...point, real: null } : point));

describe("EvolutionChart (SPEC-54)", () => {
  it("RN-16, RN-17: desenha as quatro séries com rótulo direto, sem legenda (CA3)", () => {
    const { container, svg, labels } = draw(POINTS);
    expect(svg.querySelectorAll("polyline, path")).toHaveLength(4);
    expect(svg.querySelectorAll("line")).toHaveLength(1);
    expect(labels().map((label) => label.text)).toEqual([
      "Teórica",
      "Real",
      "CDI",
      "LCI 92%",
    ]);
    // Cada nome aparece uma vez no desenho: não há legenda separada.
    const texts = Array.from(
      svg.querySelectorAll("text"),
      (t) => t.textContent,
    );
    expect(texts.sort()).toEqual(
      [
        "100",
        "CDI",
        "LCI 92%",
        "Real",
        "Teórica",
        "dez 2026",
        "out 2026",
      ].sort(),
    );
    expect(container.querySelector("ul, ol, [class*='legend']")).toBeNull();
  });

  it("diferencia as linhas por cor e traço (CA4)", () => {
    const { line } = draw(POINTS);
    const style = (key: string) => [
      line(key)!.getAttribute("stroke"),
      line(key)!.getAttribute("stroke-dasharray"),
    ];
    expect(style("theoretical")).toEqual(["var(--foreground)", null]);
    expect(style("real")).toEqual(["var(--foreground)", "4 3"]);
    expect(style("cdi")).toEqual(["var(--muted-foreground)", null]);
    expect(style("lci")).toEqual(["var(--muted-foreground)", "4 3"]);
  });

  it("RN-17: mostra o aviso com a cota real (CA5)", () => {
    draw(POINTS);
    expect(screen.getByText(WARNING)).toHaveTextContent(
      "A cota real parte dos fechamentos: resgate ou aporte diferente do plano aparece como retorno.",
    );
  });

  it.each([
    ["nula em todos os pontos", 0],
    ["só no ponto-base", 1],
  ])("RN-17: cota real %s não tem linha, rótulo nem aviso (CA5)", (_, from) => {
    const { svg, line, labels } = draw(withoutReal(POINTS, from));
    expect(svg.querySelectorAll("polyline, path")).toHaveLength(3);
    expect(line("real")).toBeNull();
    expect(labels().map((label) => label.text)).not.toContain("Real");
    expect(screen.queryByText(WARNING)).toBeNull();
  });

  it("RN-17: a cota real atrasada para no último ponto calculado (CA6)", () => {
    const points = withoutReal(
      [
        ...POINTS,
        { month: "2027-01", theoretical: 104, cdi: 103, lci: 102.8, real: 0 },
      ],
      3,
    );
    const { vertices } = draw(points);
    expect(vertices("real")).toHaveLength(3);
    for (const key of ["theoretical", "cdi", "lci"]) {
      expect(vertices(key)).toHaveLength(4);
    }
    const lastX = vertices("theoretical").at(-1)![0];
    expect(vertices("real").every(([x]) => x < lastX)).toBe(true);
  });

  it("desenha séries planas sem NaN nem Infinity (CA7)", () => {
    const flat = ["2026-10", "2026-11"].map((month) => ({
      month,
      theoretical: 100,
      cdi: 100,
      lci: 100,
      real: 100,
    }));
    const { svg, vertices } = draw(flat);
    for (const element of [svg, ...svg.querySelectorAll("*")]) {
      for (const attribute of Array.from(element.attributes)) {
        expect(attribute.value).not.toMatch(/NaN|Infinity/);
      }
    }
    expect(vertices("cdi")).toHaveLength(2);
  });

  it("mantém todos os vértices dentro do viewBox (CA7)", () => {
    const { vertices } = draw([
      { month: "2026-10", theoretical: 100, cdi: 100, lci: 100, real: 100 },
      { month: "2026-11", theoretical: 104, cdi: 101, lci: 99, real: 98 },
    ]);
    for (const key of ["theoretical", "cdi", "lci", "real"]) {
      for (const [x, y] of vertices(key)) {
        expect(x).toBeGreaterThanOrEqual(0);
        expect(x).toBeLessThanOrEqual(VIEW_BOX.width);
        expect(y).toBeGreaterThanOrEqual(0);
        expect(y).toBeLessThanOrEqual(VIEW_BOX.height);
      }
    }
  });

  it.each([
    [
      "no meio",
      { theoretical: 102, real: 104, cdi: 102, lci: 101 },
      ["real", "theoretical", "cdi", "lci"],
    ],
    [
      "na borda inferior",
      { theoretical: 90, real: 90.01, cdi: 90, lci: 89.99 },
      ["real", "theoretical", "cdi", "lci"],
    ],
  ])(
    "afasta os rótulos que se tocam %s, na ordem dos valores (CA8)",
    (_, last, order) => {
      const { labels } = draw([POINTS[0]!, { month: "2026-11", ...last }]);
      const sorted = labels().sort((a, b) => a.y - b.y);
      expect(sorted.map((label) => label.key)).toEqual(order);
      for (const [i, label] of sorted.entries()) {
        expect(label.y).toBeGreaterThanOrEqual(0);
        expect(label.y).toBeLessThanOrEqual(VIEW_BOX.height);
        if (i > 0) {
          expect(label.y - sorted[i - 1]!.y).toBeGreaterThanOrEqual(
            LABEL_GAP - 1e-9,
          );
        }
      }
    },
  );

  it("tem a tabela como equivalente em texto do desenho (CA9)", () => {
    const { svg } = draw(withoutReal(POINTS, 2));
    expect(svg).toHaveAttribute("aria-hidden", "true");
    const table = screen.getByRole("table", {
      name: "Séries em base 100, por mês",
    });
    expect(
      within(table)
        .getAllByRole("columnheader")
        .map((th) => th.textContent),
    ).toEqual(["Mês", "Cota teórica", "Cota real", "CDI", "LCI 92%"]);
    const rows = within(table)
      .getAllByRole("row")
      .slice(1)
      .map((tr) => Array.from(tr.children, (cell) => cell.textContent));
    expect(rows).toEqual([
      ["out 2026", "100,0", "100,0", "100,0", "100,0"],
      ["nov 2026", "101,1", "102,0", "101,0", "100,9"],
      ["dez 2026", "103,0", "—", "102,0", "101,9"],
    ]);
  });
});
