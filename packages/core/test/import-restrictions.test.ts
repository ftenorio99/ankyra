import { resolve } from "node:path";
import { ESLint } from "eslint";
import { describe, expect, it } from "vitest";

const root = resolve(__dirname, "../../..");
const coreFile = resolve(root, "packages/core/src/isca.ts");

async function lint(code: string, filePath = coreFile) {
  const eslint = new ESLint({ cwd: root });
  const [result] = await eslint.lintText(code, { filePath });
  return result?.messages.map((message) => message.ruleId) ?? [];
}

describe("restrição de importação do núcleo (CA5)", () => {
  const forbidden = [
    'import x from "../../../apps/web/src/app/page";',
    'import x from "@ankyra/web";',
    'import x from "@ankyra/market-data";',
    'import x from "node:fs";',
    'import x from "node:fs/promises";',
    'import x from "node:net";',
    'import x from "node:http";',
    'import x from "node:https";',
    'import x from "node:child_process";',
    'import x from "fs";',
    'import x from "fs/promises";',
    'import x from "child_process";',
    'import x from "http";',
    'import x from "https";',
    'import x from "net";',
  ];

  it.each(forbidden)("recusa %s", async (code) => {
    const rules = await lint(`${code}\nexport const used = x;\n`);
    expect(rules).toContain("no-restricted-imports");
  });

  it("recusa import() dinâmico e require()", async () => {
    expect(await lint('export const a = import("node:fs");\n')).toContain(
      "no-restricted-syntax",
    );
    expect(
      await lint(
        'declare const require: (id: string) => unknown;\nexport const b = require("node:fs");\n',
      ),
    ).toContain("no-restricted-syntax");
  });

  it("aceita importação permitida", async () => {
    const rules = await lint(
      'import { identity } from "./identity";\nexport const used = identity(1);\n',
    );
    expect(rules).not.toContain("no-restricted-imports");
  });

  it("não restringe os testes do núcleo", async () => {
    const testFile = resolve(root, "packages/core/test/isca.test.ts");
    const rules = await lint(
      'import { readFileSync } from "node:fs";\nexport const used = readFileSync;\n',
      testFile,
    );
    expect(rules).not.toContain("no-restricted-imports");
  });
});
