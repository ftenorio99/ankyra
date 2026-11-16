import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import tseslint from "typescript-eslint";

// Módulos de rede e de arquivo que o núcleo de domínio não pode importar.
const forbiddenIoModules = [
  "node:fs",
  "node:fs/promises",
  "node:net",
  "node:http",
  "node:https",
  "node:child_process",
  "fs",
  "fs/promises",
  "http",
  "https",
  "net",
  "child_process",
];

export default defineConfig([
  ...nextVitals,
  ...tseslint.configs.recommended,
  globalIgnores([
    "**/.next/**",
    "**/out/**",
    "**/build/**",
    "**/coverage/**",
    "**/node_modules/**",
    "next-env.d.ts",
    "**/next-env.d.ts",
  ]),
  {
    // O app Next.js vive em apps/web; sem isso o plugin procura pages/ na raiz.
    settings: { next: { rootDir: "apps/web" } },
  },
  {
    // O núcleo (ADR 0003) é puro: sem rede, arquivo nem dependência de apps/*.
    files: ["packages/core/src/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: [
                "**/apps/*",
                "**/apps/**",
                "@ankyra/web",
                "@ankyra/web/**",
              ],
              message: "O núcleo não pode importar de apps/*.",
            },
            {
              group: [
                "@ankyra/market-data",
                "@ankyra/market-data/**",
                "**/packages/market-data/**",
              ],
              message: "O núcleo não pode importar de @ankyra/market-data.",
            },
            {
              group: forbiddenIoModules,
              message:
                "O núcleo não pode importar módulos de rede ou de arquivo.",
            },
          ],
        },
      ],
      "no-restricted-syntax": [
        "error",
        {
          selector: "ImportExpression",
          message:
            "O núcleo não usa import() dinâmico: importações proibidas passariam sem checagem.",
        },
        {
          selector: "CallExpression[callee.name='require']",
          message:
            "O núcleo não usa require(): importações proibidas passariam sem checagem.",
        },
      ],
    },
  },
]);
