import type { NextConfig } from "next";

// As variáveis ficam no .env da raiz; os scripts `dev`, `build` e `start` o carregam por `scripts/next-with-env.mjs`.
const nextConfig: NextConfig = {
  agentRules: false,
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
