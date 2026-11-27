import path from "node:path";
import type { NextConfig } from "next";

// O glossário é lido de `docs/dominio/glossario.md` (SPEC-79).
// As lições moram em `content/aprender/`, fora de `apps/web` (SPEC-78).
const LESSON_FILES = ["../../content/aprender/*.md"];
const GLOSSARY_FILES = ["../../docs/dominio/glossario.md"];
const QUIZ_FILES = [
  "../../content/aprender/*.md",
  "../../content/aprender/quiz.json",
];

// As variáveis ficam no .env da raiz; os scripts `dev`, `build` e `start` o carregam por `scripts/next-with-env.mjs`.
const nextConfig: NextConfig = {
  agentRules: false,
  // O rastreamento parte da raiz do monorepo, para o build levar os `.md` das lições.
  outputFileTracingRoot: path.join(__dirname, "../../"),
  outputFileTracingIncludes: {
    // As telas de decisão leem o título da lição do link "por quê?" (SPEC-81).
    "/": LESSON_FILES,
    "/carteira": LESSON_FILES,
    "/plano": LESSON_FILES,
    "/sinais": LESSON_FILES,
    "/evolucao": LESSON_FILES,
    "/aprender": LESSON_FILES,
    "/aprender/quiz": QUIZ_FILES,
    "/aprender/glossario": GLOSSARY_FILES,
    "/aprender/*": LESSON_FILES,
    "/api/aprender": LESSON_FILES,
    "/api/aprender/**": LESSON_FILES,
  },
  async headers() {
    return [
      {
        // O service worker nunca pode ficar em cache, senão uma versão antiga continua no controle.
        source: "/sw.js",
        headers: [
          {
            key: "Content-Type",
            value: "application/javascript; charset=utf-8",
          },
          {
            key: "Cache-Control",
            value: "no-cache, no-store, must-revalidate",
          },
          { key: "Service-Worker-Allowed", value: "/" },
        ],
      },
    ];
  },
};

export default nextConfig;
