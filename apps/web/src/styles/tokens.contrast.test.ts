import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const css = readFileSync(resolve(__dirname, "tokens.css"), "utf8");

/** Lê os tokens do bloco cujo seletor começa em `selector` (primeira ocorrência). */
function tokensOf(selector: string): Record<string, string> {
  const start = css.indexOf(selector);
  const body = css.slice(css.indexOf("{", start) + 1, css.indexOf("}", start));
  const tokens: Record<string, string> = {};
  for (const [, name, value] of body.matchAll(/--([\w-]+):\s*(#[0-9a-f]{6})/gi))
    if (name !== undefined && value !== undefined) tokens[name] = value;
  return tokens;
}

function luminance(hex: string): number {
  const channels = [1, 3, 5].map((i) => {
    const value = parseInt(hex.slice(i, i + 2), 16) / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * channels[0]! + 0.7152 * channels[1]! + 0.0722 * channels[2]!;
}

function contrast(a: string, b: string): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light! + 0.05) / (dark! + 0.05);
}

const LIGHT = tokensOf(":root {");
const THEMES = {
  light: LIGHT,
  // O escuro só redeclara o que muda; o resto herda do claro.
  dark: { ...LIGHT, ...tokensOf(':root[data-theme="dark"]') },
};

describe("RNF-06: contraste dos tokens (WCAG 2.1 AA)", () => {
  for (const [theme, tokens] of Object.entries(THEMES)) {
    for (const name of ["foreground", "muted-foreground", "brand"]) {
      it(`RNF-06: --${name} sobre --background tem ao menos 4,5:1 no tema ${theme}`, () => {
        expect(tokens[name], `--${name} no tema ${theme}`).toBeDefined();
        expect(
          contrast(tokens[name]!, tokens.background!),
        ).toBeGreaterThanOrEqual(4.5);
      });
    }
    it(`RNF-06: --brand-foreground sobre --brand (botão principal) tem ao menos 4,5:1 no tema ${theme}`, () => {
      expect(
        contrast(tokens["brand-foreground"]!, tokens.brand!),
      ).toBeGreaterThanOrEqual(4.5);
    });
    it(`RNF-06: --foreground sobre --brand-soft (item ativo) tem ao menos 4,5:1 no tema ${theme}`, () => {
      expect(
        contrast(tokens.foreground!, tokens["brand-soft"]!),
      ).toBeGreaterThanOrEqual(4.5);
    });
    // O anel de foco é o próprio `--brand`.
    it(`RNF-06: --brand como anel de foco sobre --background tem ao menos 3:1 no tema ${theme}`, () => {
      expect(
        contrast(tokens.brand!, tokens.background!),
      ).toBeGreaterThanOrEqual(3);
    });
  }
});
