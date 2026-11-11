# EPIC-1: Fundação

**Estado:** pronto para iniciar · **Fase:** MVP · **Depende de:** nada

## Objetivo
Ter o repositório executável: monorepo, aplicação web vazia com login, banco, sistema visual com claro e escuro, navegação entre as telas e portões de qualidade rodando.

## Escopo
1. Scaffold do monorepo, TypeScript estrito, lint, formatação, Vitest, CI.
2. Postgres com Drizzle, Compose local, autenticação de usuário único.
3. Tokens e componentes-base de `DESIGN.md`, tema claro e escuro.
4. Casca das telas com navegação e conteúdo fixo de exemplo; PWA instalável; Playwright `smoke`.

## Fora de escopo
Qualquer regra de negócio; dados reais.

## Critérios de sucesso
- `npm run lint`, `typecheck`, `test` e `e2e:smoke` passam localmente e na CI.
- As cinco telas principais e a Evolução abrem, navegam e respeitam o tema.
- Contraste verificado automaticamente nos dois temas.

## Stories
| ID | Story | Executor | Portão |
|---|---|---|---|
| 1.1 | Scaffold do monorepo e portões de qualidade | `@dev` | `@architect` |
| 1.2 | Banco, Compose e autenticação | `@dev` | `@qa` |
| 1.3 | Tokens, tema claro e escuro e componentes-base | `@ux-design-expert` | `@dev` |
| 1.4 | Casca das telas, navegação, PWA e smoke | `@dev` | `@qa` |
