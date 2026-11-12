# ADR 0002: TypeScript, Next.js, Postgres e Drizzle em monorepo

**Estado:** aceito · 11/11/2026

## Contexto

O autor já opera essa stack no sistema anterior, o que facilita portar peças. O produto é um PWA de um usuário, com poucas telas e cálculo leve.

## Decisão

Monorepo com npm workspaces: `apps/web` (Next.js, App Router, telas e API), `packages/core`, `packages/market-data`. PostgreSQL com Drizzle. Better Auth. Vitest e Playwright. Docker Compose para executar.

## Alternativas

- **Aplicativo nativo:** sem ganho para o caso de uso; PWA basta.
- **Sem banco, só arquivos:** dificulta fechamentos imutáveis e sincronização futura.
- **Núcleo em Python (o script de referência):** exigiria dois ambientes e impediria o recálculo no navegador.

## Consequências

O script de referência em Python continua existindo fora do repositório, como oráculo dos testes (ADR 0003).
