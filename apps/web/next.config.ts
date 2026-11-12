import type { NextConfig } from "next";

// As variáveis ficam no .env da raiz; os scripts `dev`, `build` e `start` o carregam por `scripts/next-with-env.mjs`.
const nextConfig: NextConfig = {
  agentRules: false,
};

export default nextConfig;
