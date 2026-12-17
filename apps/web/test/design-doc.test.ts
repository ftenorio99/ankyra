import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { readTokens, repoRoot, type Token } from "./css-tokens";

// Cabeçalho do docs/design.md (nomes do template da fábrica) → token do app.
const mapping: Record<string, Token> = {
  background: "background",
  foreground: "foreground",
  card: "card",
  muted: "muted",
  "muted-foreground": "muted-foreground",
  accent: "accent",
  primary: "brand",
  "primary-foreground": "brand-foreground",
  destructive: "warning",
  border: "border",
  ring: "brand",
};

function header(md: string, theme: "light" | "dark"): Record<string, string> {
  const front = md.match(/^---\n([\s\S]*?)\n---/)?.[1] ?? "";
  const block =
    front.match(new RegExp(`\\n  ${theme}:\\n((?:    .+\\n?)+)`))?.[1] ?? "";
  return Object.fromEntries(
    [...block.matchAll(/^\s+([a-z-]+):\s*"(#[0-9A-Fa-f]{6})"/gm)].map((m) => [
      m[1],
      (m[2] ?? "").toUpperCase(),
    ]),
  );
}

describe("docs/design.md (CA12)", () => {
  const md = readFileSync(resolve(repoRoot, "docs/design.md"), "utf-8");
  const tokens = readTokens();

  it("não tem marcadores <...> do template", () => {
    expect(md).not.toMatch(/<[a-z][^>]*\.\.\.>|<\.\.\.>|<[A-Z ]+>/);
  });

  it.each(["light", "dark"] as const)(
    "os tokens do cabeçalho batem com tokens.css no tema %s",
    (theme) => {
      const values = header(md, theme);
      expect(Object.keys(values).sort()).toEqual(Object.keys(mapping).sort());
      const palette = tokens[theme];
      for (const [name, token] of Object.entries(mapping)) {
        expect(values[name], `${theme}.${name}`).toBe(palette[token]);
      }
    },
  );
});
