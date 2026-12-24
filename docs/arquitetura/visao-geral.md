# Arquitetura: visão geral

## Resumo

Monorepo TypeScript com três peças: um núcleo de domínio puro, um pacote de coleta de dados de mercado e uma aplicação web (Next.js) que serve telas e API. Postgres guarda posições, fechamentos e séries. Decisões registradas em [`docs/adr/`](../adr/).

```
┌──────────────────────────── apps/web (Next.js, PWA) ────────────────────────────┐
│  Telas (React Server Components + ilhas cliente)   Rotas /api/*   Jobs /api/jobs │
│        │                                │                              │         │
│        └──────────────┬─────────────────┘                              │         │
│                 serviços de aplicação (casos de uso)                    │         │
│                 │                │                 │                    │         │
│        packages/core      repositórios (Drizzle)   packages/market-data ◄┘        │
│        (regras RN-xx)            │                 (BCB, Anbima, Yahoo)           │
└──────────────────────────────────┼───────────────────────┼──────────────────────┘
                              PostgreSQL              fontes externas
```

## Stack

| Camada       | Escolha                                                                   | Observação                                                 |
| ------------ | ------------------------------------------------------------------------- | ---------------------------------------------------------- |
| Linguagem    | TypeScript, modo `strict`                                                 |                                                            |
| Aplicação    | Next.js (App Router)                                                      | Versão estável na data do scaffold; registrar na story 1.1 |
| Estilo       | CSS Modules com variáveis CSS dos tokens de `DESIGN.md`                   | Sem biblioteca de componentes (ADR 0006)                   |
| Banco        | PostgreSQL com Drizzle ORM                                                | Migrações versionadas                                      |
| Autenticação | Better Auth, e-mail e senha                                               | Um usuário; cadastro fechado                               |
| Validação    | Zod nas bordas (API, formulários, respostas externas)                     |                                                            |
| Testes       | Vitest (unidade e propriedade com fast-check); Playwright (ponta a ponta) |                                                            |
| Gráfico      | SVG próprio, simples                                                      | Uma única visualização de linhas                           |
| Conteúdo     | Markdown em `content/aprender/`                                           |                                                            |
| Execução     | Docker Compose de produção no padrão do `stoa` (web, Postgres e `scheduler`, que chama `/api/jobs/*`; cópias pela rotina do servidor); ver `docs/operations/runbook-producao.md` |                                                            |
| Gerenciador  | npm workspaces                                                            |                                                            |

## Estrutura de pastas

```
apps/web/
  src/app/                 rotas (telas e API)
  src/components/          componentes de DESIGN.md
  src/server/              serviços de aplicação, repositórios, auth
  src/db/                  schema Drizzle e migrações
  src/styles/              tokens.css (claro e escuro), base.css
packages/core/
  src/metodologia.ts       carregar e validar config (RN-01, RN-02)
  src/sinal.ts             RN-04, RN-05, RN-21, RN-22
  src/calendario.ts        RN-03, RN-06, RN-18
  src/plano.ts             RN-07 a RN-12
  src/posicoes.ts          RN-13, RN-14
  src/imposto.ts           RN-15
  src/acompanhamento.ts    RN-16, RN-17
  src/risco.ts             RN-19
  src/bloqueios.ts         RN-23, RN-25
  src/dinheiro.ts          centavos, arredondamento, formatação
  src/market-returns.ts    retornos mensais e janela de competências fechadas (RN-16)
  test/                    vetores e fixtures
packages/market-data/
  src/bcb-sgs.ts           Selic, CDI, PTAX, IPCA
  src/bcb-focus.ts         expectativas
  src/anbima.ts            IMA-B 5, IMA-B 5+, IRF-M
  src/yahoo.ts             Ibovespa, VT
  src/bcb-monthly.ts       SGS mensal: CDI (4391) e PTAX de fim de mês (3696)
  src/http.ts              erro comum e tentativas das fontes de mercado
config/
  metodologia-v1.json
  copom.json               calendário de reuniões
content/aprender/
tests/e2e/
docs/
```

## Princípios

1. **Núcleo puro.** `packages/core` não importa nada de rede, banco, relógio ou Next.js. Recebe dados e devolve resultados. É onde vivem todas as regras RN-xx (ADR 0003).
2. **Um caminho de cálculo.** Tela, API e futuras interfaces (CLI, MCP, bot) chamam os mesmos serviços de aplicação. Nenhuma regra é reimplementada no cliente; o recálculo ao digitar usa o próprio `packages/core` no navegador.
3. **Metodologia como dado.** Pesos e classes vêm de `config/metodologia-vN.json`, validados por esquema ao iniciar (ADR 0004).
4. **Fontes externas não são confiáveis.** Toda resposta é validada; falha vira "dado de DD/MM" na interface, não erro (RNF-03).
5. **Registro imutável.** Fechamentos guardam entradas e saídas completas do cálculo (RN-24).
6. **Simplicidade.** Um usuário, uma instância, sem filas nem serviços extras enquanto não houver necessidade comprovada.

## Serviços de aplicação

| Serviço                         | Faz                                                       | Usa                       |
| ------------------------------- | --------------------------------------------------------- | ------------------------- |
| `getToday()`                    | Monta a tela Hoje: bloqueios, frase, blocos, sinal, datas | core, posições, séries    |
| `getPortfolio()`                | Blocos, ativos, desvios, risco                            | core, posições            |
| `simulatePlan(aporte, modo)`    | Ordens e explicação, sem gravar                           | core                      |
| `completeMonth(competência, …)` | Grava o fechamento                                        | core, fechamentos         |
| `getSignals()`                  | Estado, histórico, Focus, simulação                       | core, séries              |
| `getEvolution()`                | Séries em base 100 e referências                          | core, séries, fechamentos |
| `savePositions(…)`              | Entrada manual e sincronização                            | posições                  |
| `refreshData()`                 | Job diário de coleta                                      | market-data, séries       |

## Jobs

| Job              | Frequência                 | Ação                                                    |
| ---------------- | -------------------------- | ------------------------------------------------------- |
| `selic`          | Diária, 20h                | Atualiza a série 432; detecta mudança (RN-21)           |
| `focus`          | Semanal, segunda 10h       | Atualiza expectativas                                   |
| `series-mensais` | Dia 3 e dia 6 de cada mês  | CDI, índices Anbima, Ibovespa, VT e PTAX do mês fechado |
| `lembrete`       | Depois de `series-mensais` | Avisa que o plano está disponível (fase de integrações) |

As rotas de job exigem o cabeçalho `Authorization: Bearer $JOBS_SECRET` e são idempotentes.

## Segurança

Cadastro desabilitado depois do primeiro usuário; cookies `HttpOnly`, `Secure`, `SameSite=Lax`; limite de tentativas no login; cabeçalhos CSP e HSTS; segredos só no ambiente; logs sem valores financeiros nem identificadores pessoais.

## Evolução prevista

- Open Finance (Épico 7): novo adaptador de posições atrás de `savePositions`; nada muda no núcleo.
- CLI, MCP e bot (Épico 8): clientes finos sobre a API.
- Metodologia v2: novo arquivo de config; fechamentos antigos continuam ligados à v1.
