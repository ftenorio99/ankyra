import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";

export const webRoot = resolve(__dirname, "..");
export const repoRoot = resolve(webRoot, "../..");
export const TOKENS = [
  "brand-soft",
  "brand-mid",
  "brand",
  "brand-foreground",
  "background",
  "card",
  "muted",
  "accent",
  "foreground",
  "muted-foreground",
  "border",
  "rule",
  "warning",
] as const;
export type Token = (typeof TOKENS)[number];
export type Palette = Record<Token, string>;

export function readTokens(): {
  light: Palette;
  dark: Palette;
  systemDark: Palette;
  css: string;
} {
  const css = readFileSync(resolve(webRoot, "src/styles/tokens.css"), "utf-8");
  const block = (selector: RegExp) => {
    const match = css.match(selector);
    if (!match) throw new Error(`bloco não encontrado: ${selector}`);
    const body = match[1] ?? "";
    return Object.fromEntries(
      [...body.matchAll(/--([a-z0-9-]+):\s*(#[0-9a-fA-F]{6})/g)].map((m) => [
        m[1],
        (m[2] ?? "").toUpperCase(),
      ]),
    ) as Partial<Palette>;
  };
  const light = block(/^:root\s*\{([^}]*)\}/m) as Palette;
  // O escuro só redeclara o que muda; o resto (ex.: o médio da marca) herda do claro.
  const merged = (overrides: Partial<Palette>): Palette => ({
    ...light,
    ...overrides,
  });
  return {
    css,
    light,
    dark: merged(block(/:root\[data-theme="dark"\]\s*\{([^}]*)\}/)),
    systemDark: merged(
      block(/:root:not\(\[data-theme="light"\]\)\s*\{([^}]*)\}/),
    ),
  };
}

export function walk(dir: string, filter: (path: string) => boolean): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return walk(path, filter);
    return filter(path) ? [path] : [];
  });
}

function luminance(hex: string): number {
  const channels = [1, 3, 5].map(
    (i) => parseInt(hex.slice(i, i + 2), 16) / 255,
  );
  const [r, g, b] = channels.map((c) =>
    c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4,
  ) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Razão de contraste WCAG 2.x entre duas cores hexadecimais. */
export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [
    number,
    number,
  ];
  return (hi + 0.05) / (lo + 0.05);
}
