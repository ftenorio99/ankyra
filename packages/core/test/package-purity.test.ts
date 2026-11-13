import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const coreRoot = resolve(__dirname, "..");
const srcDir = resolve(coreRoot, "src");

describe("pureza do pacote do núcleo (CA14)", () => {
  it("package.json não declara dependencies", () => {
    const manifest = JSON.parse(
      readFileSync(resolve(coreRoot, "package.json"), "utf-8"),
    );
    expect(manifest.dependencies).toBeUndefined();
  });

  it("src só importa arquivos do próprio pacote", () => {
    const files = readdirSync(srcDir, {
      recursive: true,
      encoding: "utf-8",
    }).filter((file) => file.endsWith(".ts"));
    expect(files.length).toBeGreaterThan(0);
    for (const file of files) {
      const code = readFileSync(resolve(srcDir, file), "utf-8");
      const specifiers = [
        ...code.matchAll(
          /\bfrom\s+["']([^"']+)["']|\bimport\s*\(?\s*["']([^"']+)["']/g,
        ),
      ].map((match) => match[1] ?? match[2]);
      for (const specifier of specifiers) {
        expect(specifier, `${file} importa ${specifier}`).toMatch(/^\.\//);
      }
    }
  });
});
