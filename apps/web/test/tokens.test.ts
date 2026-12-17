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
      /^\| `--([a-z0-9-]+)` \|[^|]*\| `(#[0-9A-Fa-f]{6})` \| `(#[0-9A-Fa-f]{6})` \|$/gm,
    ),
  ];
  const pick = (index: 2 | 3) =>
    Object.fromEntries(
      rows.map((row) => [row[1], (row[index] ?? "").toUpperCase()]),
    ) as Palette;
  return { light: pick(2), dark: pick(3) };
}

// Valores do pacote de marca da família (marcas-final/ankyra/tokens.css).
const PACKAGE_LIGHT: Palette = {
  "brand-soft": "#F7E7C6",
  "brand-mid": "#E0B05A",
  brand: "#854D0E",
  "brand-foreground": "#FFFFFF",
  background: "#FFFFFF",
  card: "#FFFFFF",
  muted: "#F4F4F1",
  accent: "#E6E6E1",
  foreground: "#121212",
  "muted-foreground": "#6A6A64",
  border: "#C9C9C2",
  rule: "#121212",
  warning: "#B45309",
};
const PACKAGE_DARK: Palette = {
  ...PACKAGE_LIGHT,
  "brand-soft": "#3E2810",
  brand: "#E0B05A",
  "brand-foreground": "#121212",
  background: "#121212",
  card: "#1D1D1C",
  muted: "#2B2B29",
  accent: "#2B2B29",
  foreground: "#F2F2EE",
  "muted-foreground": "#B9B9B2",
  border: "#3D3D3A",
  rule: "#F2F2EE",
  warning: "#F5A524",
};

describe("tokens de cor (CA1)", () => {
  it("CA1: tokens.css traz os valores do pacote de marca nos dois temas", () => {
    expect(light).toEqual(PACKAGE_LIGHT);
    expect(dark).toEqual(PACKAGE_DARK);
    expect(systemDark).toEqual(PACKAGE_DARK);
    expect(css).toMatch(/--radius:\s*4px/);
    expect(css).toMatch(/--font-sans:\s*"Archivo"/);
    expect(css).toMatch(/--font-mono:\s*"JetBrains Mono"/);
  });

  it("CA1: nenhuma cor da identidade antiga resta no código", () => {
    const old = /#(1f4fd1|9db8ff|0f1113|111418|ecedee|50565c|b4b9be)\b/i;
    const files = walk(
      resolve(webRoot, "src"),
      (path) => /\.(css|tsx?)$/.test(path) && !/\.test\./.test(path),
    );
    for (const file of files)
      expect(readFileSync(file, "utf-8"), file).not.toMatch(old);
  });

  it("define os treze tokens nos dois temas com os valores do DESIGN.md", () => {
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
          /(?:^|[;{\s])color:\s*var\(--([a-z0-9-]+)\)/,
        )?.[1] as Token | undefined;
        if (!color) return [];
        const background =
          (rule.match(/background:\s*var\(--([a-z0-9-]+)\)/)?.[1] as
            Token | undefined) ?? "background";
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

  it("CA2: texto sobre o botão principal e o item ativo passa nos dois temas", () => {
    const pairs = [
      ["brand-foreground", "brand"],
      ["foreground", "brand-soft"],
      ["brand", "background"],
      ["muted-foreground", "background"],
    ] as const;
    for (const palette of [light, dark]) {
      for (const [text, background] of pairs) {
        expect(
          contrast(palette[text], palette[background]),
          `--${text} sobre --${background}`,
        ).toBeGreaterThanOrEqual(4.5);
      }
    }
    // O médio com texto #121212 é o botão de ação do escuro.
    expect(contrast("#121212", dark.brand)).toBeGreaterThanOrEqual(4.5);
  });
});
