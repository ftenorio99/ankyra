# SPEC-2: adiciona banco, Compose e autenticação

**Issue:** #2 · **PRD:** RF-60, RNF-04, RNF-05 · **Classe:** implementacao-complexa · **Tamanho:** G
**Status:** aprovada · **Atualizada em:** 2026-11-12

## Contexto
Segunda issue da Fundação (EPIC-1, story 1.2). O app é de um único usuário (RNF-05) e guarda dados financeiros, então nenhuma tela ou rota de dados pode abrir sem sessão (RF-60, RNF-04). Esta issue depende da #1 (monorepo, CI, `Makefile`) e traz o Postgres local, as migrações versionadas e o login de usuário único. As demais tabelas do `docs/arquitetura/modelo-de-dados.md` entram nas issues que as usam.

## Objetivo
O app roda com Postgres local (Compose), esquema criado por migração versionada e login de usuário único: o primeiro acesso cria o usuário, um segundo cadastro é recusado e toda tela e rota de API, exceto as liberadas, exige sessão.

## Comportamento esperado
1. `make db-up` sobe o Postgres do Compose; `make db-migrate` aplica as migrações; `make db-down` o derruba (o volume permanece).
2. **Primeiro acesso.** Sem nenhum usuário, `/entrar` mostra o formulário "Criar acesso" (e-mail, senha). Ao enviar, o usuário e a linha de `preferences` são criados, a sessão é aberta e a pessoa vai para `/`.
3. **Cadastro fechado.** Com um usuário existente, `POST /api/auth/sign-up/email` responde `403` e não grava nada; `/entrar` mostra só o formulário de entrada.
4. **Entrar.** E-mail e senha corretos abrem a sessão (cookie seguro, `HttpOnly`) e levam a `/`. Credencial errada mostra a mensagem única "E-mail ou senha incorretos." (sem dizer qual campo falhou) e responde `401`.
5. **Limite de tentativas.** Mais de 5 tentativas de entrada em 60 s para o mesmo IP respondem `429` com a mensagem "Muitas tentativas. Tente de novo em instantes."; passada a janela, volta a funcionar.
6. **Proteção.** Sem sessão, qualquer rota de tela redireciona para `/entrar`; qualquer rota `/api/*` responde `401` com `{ "erro": { "codigo": "nao_autenticado", "mensagem": "Entre para continuar." } }`. Ficam liberados: `/entrar`, `/api/auth/*`, `/api/saude`, `/api/jobs/*` e os arquivos estáticos do Next (`/_next/*`, `favicon`, `manifest`, ícones).
7. **Sair.** `/` mostra um botão "Sair"; ao clicar, a sessão é encerrada e a pessoa volta a `/entrar`. Com sessão aberta, `/entrar` redireciona para `/`.

Casos-limite:
- Dois cadastros simultâneos no banco vazio: só um passa; o outro recebe `403` (restrição no banco, CA4).
- Senha com menos de 12 caracteres no cadastro: recusada com `400` e mensagem em português.
- `/api/jobs/*` fica liberado nesta issue, mas nenhuma rota de job existe ainda; a autenticação delas (`Authorization: Bearer $JOBS_SECRET`) vem com a primeira rota de job.
- Banco fora do ar: as rotas protegidas respondem `503` com `{ "erro": { "codigo": "indisponivel", "mensagem": "Serviço indisponível. Tente de novo em instantes." } }`, sem expor detalhe do erro.

## Critérios de aceite
| ID | Critério | Verificação |
|---|---|---|
| CA1 | `docker compose up -d db` (via `make db-up`) sobe o Postgres e `make db-migrate` aplica a migração inicial sem erro, também numa segunda execução (idempotente) | manual na branch: `make db-up && make db-migrate` duas vezes; e no CI, que migra o banco do serviço |
| CA2 | a migração versionada cria `user`, `session`, `account`, `verification`, `rate_limit` e `preferences`, e a tabela `preferences` tem as colunas e os padrões do modelo de dados (em inglês) | unitário: teste de integração consulta `information_schema` |
| CA3 | o primeiro cadastro cria o usuário e uma linha em `preferences` com `theme='system'`, `default_contribution_cents=500000`, `min_order_cents=10000`, `round_lot_cents=1000`, `methodology_version='v1'` | unitário: teste de integração |
| CA4 | o segundo cadastro responde `403` e não cria usuário; dois cadastros simultâneos resultam em exatamente um usuário | unitário: teste de integração, com `Promise.all` de dois cadastros |
| CA5 | cadastro com senha de menos de 12 caracteres responde `400` e não cria usuário | unitário |
| CA6 | entrar com credencial errada responde `401` com a mensagem única, igual para e-mail inexistente e para senha errada | unitário |
| CA7 | a sexta tentativa de entrada em 60 s responde `429`; depois da janela, uma tentativa correta volta a funcionar | unitário: relógio simulado (`vi.useFakeTimers`) |
| CA8 | `GET /` sem sessão redireciona para `/entrar`; com sessão responde `200` | unitário: teste do `proxy` |
| CA9 | `GET /api/qualquer-rota` sem sessão responde `401` com o corpo `erro.nao_autenticado`; `/api/saude`, `/api/auth/*` e `/api/jobs/*` não passam por essa checagem | unitário: teste do `proxy` |
| CA10 | "Sair" encerra a sessão: a sessão deixa de existir no banco e `/` volta a redirecionar para `/entrar` | e2e: no fluxo manual abaixo; unitário no nível da API (`sign-out`) |
| CA11 | com o banco indisponível, as rotas protegidas respondem `503` com o corpo `indisponivel`, sem detalhe do erro | unitário: teste do `proxy` com falha injetada |
| CA12 | `.env.example` lista todas as variáveis usadas (`DATABASE_URL`, `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB`) sem valores reais, e nenhum segredo entra no repositório | manual: `git diff --staged` e leitura do arquivo; unitário: teste confere que toda variável lida em `apps/web/src` consta no `.env.example` |
| CA13 | o CI sobe o Postgres como serviço, migra e roda `make test` e `make lint` verdes | depois do merge — o resultado do CI só existe depois que o PR é aberto; a revisão confere o CI do próprio PR |
| CA14 | nenhum dado pessoal (e-mail, senha, token de sessão) aparece em log ou em mensagem de erro | unitário: teste captura `console` durante um login inválido e um cadastro e confere a ausência do e-mail e da senha |

## Fora de escopo
- Recuperação de senha por e-mail e verificação de e-mail.
- Outras tabelas do modelo de dados (`posicoes`, `fechamentos` etc.).
- Visual final de `/entrar` e do botão "Sair" (story 1.3) e o menu do Perfil (1.4 em diante).
- Autenticação das rotas `/api/jobs/*` (vem com a primeira rota de job) e autenticação por token de API.
- Gravar o tema na tabela `preferences` (a #3 usa cookie; a gravação vem com a tela de Perfil).

## Desenho técnico
**Arquivos e módulos:**
- `docker-compose.yml` (serviço `db` com volume nomeado e `healthcheck`; `web` entra com a issue do deploy).
- `.env.example` e leitura de variáveis em `apps/web/src/server/env.ts` (validação com Zod, falha cedo se faltar variável).
- `apps/web/src/db/schema.ts` (Drizzle), `apps/web/src/db/client.ts`, `apps/web/drizzle.config.ts`, `apps/web/drizzle/` (migrações SQL geradas e versionadas), `apps/web/src/db/migrate.ts`.
- `apps/web/src/server/auth/auth.ts` (configuração do Better Auth com adaptador Drizzle), `apps/web/src/app/api/auth/[...all]/route.ts`.
- `apps/web/src/proxy.ts` (proteção das rotas; em Next.js 16 o antigo `middleware` chama-se `proxy`).
- `apps/web/src/app/entrar/page.tsx` e um componente cliente do formulário; `apps/web/src/app/page.tsx` ganha o botão "Sair".
- Testes: `apps/web/src/server/auth/auth.test.ts`, `apps/web/src/proxy.test.ts`, `apps/web/src/db/schema.test.ts`, `apps/web/src/server/env.test.ts`.
- `Makefile`: alvos `db-up`, `db-down`, `db-migrate`. `package.json` do `apps/web`: scripts `db:generate`, `db:migrate`, `db:studio`.
- `.github/workflows/ci.yml`: serviço Postgres no job, variáveis de teste e passo `make db-migrate` antes de `make test`.
- `docs/dominio/glossario.md` (termos novos), `docs/operations/ambiente-local.md` (comandos de banco) e a story `docs/stories/1.2.banco-compose-e-autenticacao.story.md` (checklist, arquivos e evidências).

**Dados:**
- Tabelas do Better Auth (`user`, `session`, `account`, `verification`) e `rate_limit`, geradas pelo esquema do Better Auth para Drizzle e conferidas na migração.
- `preferences`: `user_id` text PK e FK para `user.id` com `ON DELETE CASCADE`; `theme` text (`system`, `light`, `dark`), padrão `system`; `default_contribution_cents` bigint, padrão 500000; `min_order_cents` bigint, padrão 10000; `round_lot_cents` bigint, padrão 1000; `methodology_version` text, padrão `v1`; `updated_at` timestamptz, padrão `now()`. Mapeamento dos nomes em português do modelo de dados: `usuario_id`→`user_id`, `tema`→`theme`, `aporte_padrao_centavos`→`default_contribution_cents`, `ordem_minima_centavos`→`min_order_cents`, `multiplo_centavos`→`round_lot_cents`, `metodologia_versao`→`methodology_version`, `atualizado_em`→`updated_at`.
- Índice único de uma linha só em `user`: `CREATE UNIQUE INDEX single_user ON "user" ((true))`, que impede o segundo usuário mesmo em corrida. É a única alteração às tabelas padrão do Better Auth.
- Migração só contra dev e homologação, nunca produção (ADR 0006 da fábrica).

**Interfaces:**
- `/api/auth/*`: rotas do Better Auth (`sign-up/email`, `sign-in/email`, `sign-out`, `get-session`).
- Erros no formato `{ "erro": { "codigo", "mensagem" } }` de `docs/arquitetura/api.md` nas respostas do `proxy`.
- Hook `databaseHooks.user.create.before`: se já existir usuário, lança `APIError("FORBIDDEN")`. Hook `user.create.after`: insere a linha de `preferences` com os padrões.
- `rateLimit`: `enabled: true` (por padrão só vale em produção), `storage: "database"`, `customRules` com `"/sign-in/email": { window: 60, max: 5 }`.

**Decisões:**
- Nomes de tabelas e colunas em inglês, mapeamento no glossário — recomendação da triagem. Alternativa descartada: manter `preferencias` como no modelo de dados, por contradizer o `CLAUDE.md`.
- `make db-up`, `db-down` e `db-migrate` delegando aos scripts `db:*` e ao Compose — recomendação da triagem. Alternativa descartada: só `npm run db:*`.
- Testes de auth contra o Postgres do Compose, que o CI sobe como serviço; os testes usam o banco `ancora_test`, criado pela migração, e limpam as tabelas entre casos, sem paralelismo entre arquivos que usam banco — recomendação da triagem. Alternativa descartada: mock do banco, por esconder falhas de migração.
- Limite de tentativas pelo `rateLimit` do Better Auth, 5 por 60 s com armazenamento em banco (sobrevive a reinício) — recomendação da triagem; os números 5 e 60 são escolha desta spec. Alternativa descartada: contador próprio.
- Cadastro único por duas camadas: o hook recusa com `403` e o índice `single_user` impede a corrida. Alternativa descartada: só o hook (corrida entre duas requisições passaria).
- Senha mínima de 12 caracteres (o padrão do Better Auth é 8), por RNF-04 e porque o app guarda dados financeiros de uma pessoa. Alternativa descartada: manter 8.
- Driver `pg` (node-postgres) com `drizzle-orm/node-postgres` — é o que o Better Auth lista como par e o que o Drizzle documenta com a API `drizzle({ connection })`. Alternativa descartada: `postgres` (postgres.js), por exigir um cliente separado com `max: 1` para migrar.
- Proteção em `src/proxy.ts` (nome do Next.js 16) validando a sessão com `auth.api.getSession` — doc do Better Auth para Next.js 16. Alternativa descartada: checar sessão em cada layout, por esquecer rotas novas.
- Versão do Postgres da imagem: a major estável atual, a confirmar por quem implementa em `hub.docker.com/_/postgres` ou `postgresql.org`; a spec não a fixa, porque o acesso à fonte oficial não foi possível. Alternativa descartada: versão de memória, proibida pelo `CLAUDE.md`.
- Versões, conferidas em 2026-11-11 no registro npm: better-auth 1.7.21, drizzle-orm 0.45.4, drizzle-kit 0.31.11, pg 8.23.1, zod 4.6.7; os pares exigidos pelo Better Auth (drizzle-orm ^0.45.2, drizzle-kit >=0.31.4, pg ^8, next ^16, vitest ^5) são atendidos.
- `docs/design.md`: a triagem classificou `Interface: sim`, mas `/entrar` e o botão "Sair" são provisórios e sem visual próprio (story 1.3). O `docs/design.md` é criado pela spec da #3, que implementa o sistema visual; criá-lo aqui e na #3 geraria dois arquivos concorrentes na `main`. É um desvio da regra do ADR 0009 da fábrica, a confirmar por você.

**Fontes da documentação:**
- Better Auth 1.7.21 — Context7 `/better-auth/better-auth/v1.7.15` (versão próxima; versão não confirmada): `databaseHooks.user.create.before`, `emailAndPassword`, `rateLimit` com `customRules` e `storage: "database"`, `toNextJsHandler` e `getSession` no `proxy`.
- Drizzle ORM 0.45.4 — Context7 `/drizzle-team/drizzle-orm/0.45.4`: `drizzle({ connection })` com node-postgres e `migrate()`. A sintaxe de `drizzle.config.ts` e do índice com expressão não foi coberta pela consulta: quem implementa consulta a doc local após o `npm install` e, se o Drizzle não gerar `(true)` no índice, escreve esse trecho na migração SQL à mão.
- Next.js 16.4.6 — Context7 `/vercel/next.js/v16.4.5` (via Better Auth: o `middleware` virou `proxy.ts` no Next.js 16).
- pg 8.23.1, zod 4.6.7, drizzle-kit 0.31.11 — registro npm; documentação não consultada, versão não confirmada.
- gh 2.103.3 — nenhuma flag citada neste desenho.

**ADR:** `docs/adr/0009-autenticacao-de-usuario-unico.md`, status `proposto`: cadastro único por hook mais índice único, sessão por cookie e limite de tentativas em banco. A decisão afeta todas as issues seguintes (padrão de autenticação).
## Testes
- CA2: `schema.test.ts` consulta `information_schema` e confere tabelas, colunas e padrões.
- CA3 a CA7, CA10 (API) e CA14: `auth.test.ts` chama a API do Better Auth contra o Postgres de teste; usa `Promise.all` para a corrida do CA4 e `vi.useFakeTimers` para a janela do CA7.
- CA8, CA9 e CA11: `proxy.test.ts` chama a função `proxy` com `NextRequest` simulados e sessão simulada na ponta (a sessão real é coberta pelo teste de auth).
- CA12: `env.test.ts` compara as variáveis lidas com o `.env.example`.
- CA10 na tela, fluxo manual na branch: `make db-up && make db-migrate && npm run dev`, abrir `/` (vai a `/entrar`), criar acesso, sair, entrar de novo.
- Comandos: `make test`, `make lint`. `make e2e` não muda nesta issue (a #4 traz o Playwright).

## Passos de produção
- Antes do primeiro deploy: rodar `db:migrate` contra o Postgres de produção, definir `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL` e `DATABASE_URL` nos secrets do deploy e criar o primeiro usuário em `/entrar`. Item para o runbook, executado por você; nenhum CA depende dele.

## Riscos e dúvidas
- O índice `single_user` altera uma tabela padrão do Better Auth; uma atualização futura da biblioteca que recrie a tabela pode perdê-lo. A migração e o teste do CA4 detectam isso.
- Better Auth e Drizzle em versões novas: o esquema gerado pode diferir do esperado; o teste do CA2 é o juiz, e o desvio vai para a spec.
- O `proxy` valida a sessão no banco a cada requisição; para um usuário só, o custo é aceitável (RNF-02 mede a tela Hoje, não o proxy).
- Faltam duas confirmações de fonte oficial: a major do Postgres e a sintaxe do índice com expressão no Drizzle (ver Fontes).
- O arquivo `docs/design.md` fica para a #3 (ver Decisões).

## Histórico
- 2026-11-11: criação.
- 2026-11-12: aprovada.
