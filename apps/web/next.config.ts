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

// Cabeçalhos de segurança em todas as rotas (RNF-04, SPEC-92). Ficam no app para valer atrás de qualquer proxy.
const SECURITY_HEADERS = [
  {
    key: "Strict-Transport-Security",
    value: "max-age=31536000; includeSubDomains",
  },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Frame-Options", value: "DENY" },
];

// As variáveis ficam no .env da raiz; os scripts `dev`, `build` e `start` o carregam por `scripts/next-with-env.mjs`.
const nextConfig: NextConfig = {
  agentRules: false,
  // Pacote enxuto para a imagem Docker de produção (SPEC-92). Só no build da imagem
  // (NEXT_OUTPUT=standalone no Dockerfile): `next start`, usado em dev e no e2e, não serve esse formato.
  output: process.env.NEXT_OUTPUT === "standalone" ? "standalone" : undefined,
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
      { source: "/:path*", headers: SECURITY_HEADERS },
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
