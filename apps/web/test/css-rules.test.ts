import { readFileSync } from "node:fs";
import { relative, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { walk, webRoot } from "./css-tokens";

const src = resolve(webRoot, "src");
const read = (path: string) => readFileSync(path, "utf-8");
const componentCss = walk(resolve(src, "components"), (path) =>
  path.endsWith(".css"),
);

describe("regras visuais", () => {
  it("CA3: sem sombra, sem gradiente, sem vidro fosco e raio só de 4 px", () => {
    const allCss = walk(src, (path) => path.endsWith(".css"));
    for (const file of allCss) {
      const css = read(file);
      expect(css, file).not.toMatch(
        /box-shadow|text-shadow|gradient|backdrop-filter/,
      );
      for (const match of css.matchAll(/border-radius:\s*([^;]+);/g)) {
        expect(["0", "var(--radius)"], file).toContain(match[1]?.trim());
      }
    }
    expect(read(resolve(src, "styles/tokens.css"))).toMatch(/--radius:\s*4px/);
    for (const file of componentCss.filter((f) => /Button/.test(f))) {
      expect(read(file), file).toContain("border-radius: var(--radius)");
    }
  });

  it("algarismos tabulares só nos números, não no texto corrido", () => {
    // Em fonte proporcional, os tabulares alargam também ponto e vírgula:
    // aplicados ao corpo, abrem espaço antes do ponto final das frases.
    expect(read(resolve(src, "styles/base.css"))).not.toMatch(/tabular-nums/);
    for (const name of ["BigNumber", "ListRow", "ValueField"]) {
      const css = read(resolve(src, `components/${name}/${name}.module.css`));
      expect(css, name).toMatch(/font-variant-numeric:\s*tabular-nums/);
    }
  });

  it("sem realce de toque do navegador; o retorno é o foco visível", () => {
    const base = read(resolve(src, "styles/base.css"));
    expect(base).toMatch(/-webkit-tap-highlight-color:\s*transparent/);
    expect(base).toMatch(/:focus-visible\s*\{[^}]*outline:/);
  });

  it("CA8: nenhuma cor hexadecimal fora de tokens.css", () => {
    // Exceção (SPEC-4, CA13): o manifesto e os ícones exigem cor literal; elas ficam só em app/brand.ts.
    const files = walk(
      src,
      (path) =>
        /\.(css|tsx?)$/.test(path) &&
        !path.endsWith("tokens.css") &&
        !path.endsWith("app/brand.ts") &&
        !/\.test\./.test(path),
    );
    for (const file of files) {
      expect(read(file), relative(webRoot, file)).not.toMatch(
        /#[0-9a-fA-F]{3,8}\b(?![\w-])/,
      );
    }
  });

  it("CA3: Archivo no texto e JetBrains Mono nos valores, vindas de pacote, sem URL de terceiros", () => {
    for (const file of walk(src, (path) => path.endsWith(".css"))) {
      expect(read(file), file).not.toMatch(/https?:\/\//);
    }
    const layout = read(resolve(src, "app/layout.tsx"));
    for (const weight of [400, 500, 600, 700]) {
      expect(layout).toContain(`@fontsource/archivo/latin-${weight}.css`);
    }
    for (const weight of [400, 600]) {
      expect(layout).toContain(
        `@fontsource/jetbrains-mono/latin-${weight}.css`,
      );
    }
    expect(layout).not.toContain("schibsted");
    expect(read(resolve(src, "styles/base.css"))).toContain(
      "font-family: var(--font-sans)",
    );
    for (const name of ["BigNumber", "ListRow", "ValueField"]) {
      const css = read(resolve(src, `components/${name}/${name}.module.css`));
      expect(css, name).toContain("font-family: var(--font-mono)");
    }
    for (const font of ["archivo", "jetbrains-mono"]) {
      const fontCss = read(
        resolve(
          webRoot,
          `../../node_modules/@fontsource/${font}/latin-400.css`,
        ),
      );
      expect(fontCss).not.toMatch(/https?:\/\//);
    }
  });

  it("CA11: prefers-reduced-motion zera transições e animações", () => {
    const base = read(resolve(src, "styles/base.css"));
    expect(base).toMatch(
      /@media \(prefers-reduced-motion: reduce\)\s*\{[^@]*transition:\s*none !important;[^@]*animation:\s*none !important;/,
    );
  });

  it("transições dos componentes ficam em até 150 ms", () => {
    for (const file of componentCss) {
      for (const match of read(file).matchAll(/(\d+)ms/g)) {
        expect(Number(match[1]), file).toBeLessThanOrEqual(150);
      }
    }
  });
});
