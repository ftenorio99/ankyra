# AGENTS.md

Instruções para agentes de código (Claude Code, Codex e similares) e para pessoas que desenvolvem neste repositório.

## Regras centrais

1. **Trabalhe por stories.** Cada mudança implementa uma story de `docs/stories/`. Sem story, crie o rascunho antes do código.
2. **Não invente requisitos.** A fonte de verdade é, nesta ordem: `config/metodologia-v1.json` → `docs/dominio/regras-de-negocio.md` → `docs/produto/prd.md` → a story. Se houver conflito ou lacuna, pare e registre a dúvida na story.
3. **A metodologia v1 é imutável.** Nunca altere `config/metodologia-v1.json` nem os vetores de `docs/dominio/vetores-de-teste.md` para fazer um teste passar. Mudança de peso ou de regra exige uma v2 (ADR 0004).
4. **Domínio puro.** Tudo que é cálculo financeiro mora em `packages/core`, sem acesso a rede, banco, relógio ou framework. Datas e valores entram por parâmetro.
5. **O app não executa ordens** e não dá recomendação. Textos seguem `docs/produto/linguagem-e-avisos.md`.
6. **Linguagem própria.** Não cite nem reproduza material de cursos ou de terceiros em código, textos de interface ou documentação.
7. **Dados pessoais e financeiros** nunca vão para logs, mensagens de erro ou serviços externos.

## Portões de qualidade

Antes de concluir uma story:

- `npm run lint`
- `npm run typecheck`
- `npm test` (inclui os vetores dourados de `packages/core`)
- `npm run e2e:smoke` quando a story tocar em tela
- Atualize na story: checklist dos critérios, lista de arquivos alterados e evidências

## Mapa do projeto

| Caminho | Conteúdo |
|---|---|
| `apps/web/` | Next.js (App Router), PWA, rotas de API |
| `packages/core/` | Regras RN-xx, sem efeitos colaterais |
| `packages/market-data/` | Clientes de BCB, Anbima e Yahoo, com cache |
| `config/` | Metodologias versionadas |
| `content/aprender/` | Lições (Markdown) |
| `docs/` | Produto, domínio, arquitetura, épicos, stories, QA |
| `tests/e2e/` | Playwright |

## Convenções

- **Idioma:** documentação, textos de interface e nomes do domínio em português (`blocoBrasil`, `planoDoMes`). Termos técnicos gerais em inglês (`handler`, `repository`).
- **Dinheiro:** inteiros em centavos no domínio e no banco (ADR 0007). Formatação só na borda.
- **Datas:** competência mensal como `AAAA-MM`; fuso `America/Sao_Paulo`.
- **Commits:** Conventional Commits com o número da story, por exemplo `feat(core): sinal do ciclo da Selic [2.2]`.
- **Branches:** `story/<id>-<slug>`.
- **Testes:** todo RN-xx tem ao menos um teste que cita o identificador da regra no nome.

## Papéis (compatível com o fluxo de agentes já usado pelo autor)

| Papel | Responsabilidade |
|---|---|
| `@pm` / `@po` | PRD, épicos, validação de stories |
| `@sm` | Quebra de épicos em stories |
| `@architect` | Arquitetura e ADRs |
| `@dev` | Implementação |
| `@qa` | Portões de qualidade e evidências em `docs/qa/` |
| `@ux-design-expert` | Telas conforme `DESIGN.md` |
| `@devops` | Ambiente, CI e deploy |

Se o framework de agentes for instalado neste repositório, ele deve respeitar as regras acima; elas prevalecem.
