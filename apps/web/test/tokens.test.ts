import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  contrast,
  readTokens,
  repoRoot,
  TOKENS,
  walk,
  webRoot,
  type Palette,
  type Token,
} from "./css-tokens";

const { light, dark, systemDark, css } = readTokens();

function designTable(): { light: Palette; dark: Palette } {
  const md = readFileSync(resolve(repoRoot, "DESIGN.md"), "utf-8");
  const rows = [
    ...md.matchAll(
      /^\| `--([a-z0-9]+)` \|[^|]*\| `(#[0-9A-Fa-f]{6})` \| `(#[0-9A-Fa-f]{6})` \|$/gm,
    ),
  ];
  const pick = (index: 2 | 3) =>
    Object.fromEntries(
      rows.map((row) => [row[1], (row[index] ?? "").toUpperCase()]),
    ) as Palette;
  return { light: pick(2), dark: pick(3) };
}

describe("tokens de cor (CA1)", () => {
  it("define os nove tokens nos dois temas com os valores do DESIGN.md", () => {
    const table = designTable();
    expect(Object.keys(table.light).sort()).toEqual([...TOKENS].sort());
    expect(light).toEqual(table.light);
    expect(dark).toEqual(table.dark);
    expect(systemDark).toEqual(table.dark);
  });
});

describe("tema (CA9)", () => {
  it("o escuro do sistema vale só sem escolha manual de claro", () => {
    expect(css).toMatch(
      /@media \(prefers-color-scheme: dark\)\s*\{\s*:root:not\(\[data-theme="light"\]\)/,
    );
    expect(css).toMatch(/:root\[data-theme="dark"\]/);
  });
});

// Cada regra dos módulos CSS e do base.css: cor do texto, fundo da própria regra e tamanho da fonte.
type Rule = {
  file: string;
  color: Token;
  background: Token;
  fontSize?: number;
};

function textRules(): Rule[] {
  const files = [
    resolve(webRoot, "src/styles/base.css"),
    ...walk(resolve(webRoot, "src"), (path) => path.endsWith(".module.css")),
  ];
  return files.flatMap((file) =>
    readFileSync(file, "utf-8")
      .split("}")
      .flatMap((rule) => {
        const color = rule.match(
          /(?:^|[;{\s])color:\s*var\(--([a-z0-9]+)\)/,
        )?.[1] as Token | undefined;
        if (!color) return [];
        const background =
          (rule.match(/background:\s*var\(--([a-z0-9]+)\)/)?.[1] as
            Token | undefined) ?? "bg";
        const size = rule.match(/font-size:\s*(\d+)px/)?.[1];
        return [
          {
            file,
            color,
            background,
            fontSize: size ? Number(size) : undefined,
          },
        ];
      }),
  );
}

describe("contraste (CA4)", () => {
  const rules = textRules();

  it("encontra as regras de texto dos componentes", () => {
    expect(rules.length).toBeGreaterThan(20);
  });

  it.each([
    ["claro", light],
    ["escuro", dark],
  ] as const)("todo par texto/fundo passa no tema %s", (_name, palette) => {
    for (const rule of rules) {
      const ratio = contrast(palette[rule.color], palette[rule.background]);
      const large = (rule.fontSize ?? 0) >= 24;
      expect(
        ratio,
        `${rule.file}: --${rule.color} sobre --${rule.background}`,
      ).toBeGreaterThanOrEqual(large ? 3 : 4.5);
    }
  });

  it("--faint só aparece em texto de 24 px ou mais, e --dim nunca é cor de texto", () => {
    for (const rule of rules) {
      if (rule.color === "faint")
        expect(rule.fontSize, rule.file).toBeGreaterThanOrEqual(24);
      expect(rule.color, rule.file).not.toBe("dim");
    }
  });
});
