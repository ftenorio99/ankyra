# SPEC-78: adiciona a lista de lições, a leitura e o progresso

**Issue:** #78 · **PRD:** F10 (RF-50; item 33 do fatiamento, M6) · **Fonte do escopo:** `docs/stories/6.2.lista-leitura-e-progresso.story.md` · **Classe:** implementacao-complexa · **Tamanho:** M
**Status:** aprovada · **Atualizada em:** 2026-11-26

## Contexto
O RF-50 (`docs/produto/prd.md`) pede listar as lições, abrir uma lição, marcar como lida e mostrar o progresso. A #77 (SPEC-77) já pôs as oito lições em `content/aprender/`, com frontmatter `ordem`, `titulo` e `resumo`. Hoje a tela `/aprender` mostra só títulos de exemplo (`apps/web/src/example-data/lessons.ts`), com o aviso "valores de exemplo" e "0 de 8 lições lidas" fixo. Esta issue liga a tela ao conteúdo real, cria a página de leitura e guarda o progresso no banco. A API já estava prevista em `docs/arquitetura/api.md` (`GET /api/aprender` e `POST /api/aprender/:licao/lida`).

## Objetivo
O usuário vê as oito lições reais em `/aprender` com o progresso de leitura, abre cada uma em `/aprender/<slug>` e a marca ou desmarca como lida, com o estado salvo no banco e igual em qualquer aparelho.

## Comportamento esperado

**Lições (fonte única):** o servidor lê os arquivos `content/aprender/*.md`. O slug de cada lição é o nome do arquivo sem `.md` (ex.: `01-o-desafio-do-investidor-brasileiro`). A lista sai em ordem crescente de `ordem`. O total é o número de arquivos lidos (hoje, 8); nada no código fixa o número 8.

**Lista (`/aprender`):**
1. A abertura mostra o título "Aprender" e a frase `<N> de <total> lições lidas.`, seguida de uma barra de progresso com `N/total` preenchido (a mesma `.progress` de `screen.module.css` usada em `/evolucao`), com `aria-label` igual à frase.
2. A seção "Lições" lista cada lição numa linha: rótulo `<ordem> · <título>` como link para `/aprender/<slug>`, valor `lida` ou `não lida`, e o `resumo` como nota abaixo (`footnote` do `ListRow`).
3. A seção "Mais" continua com "Glossário" e "Quiz" como texto sem link (até #79 e #80).
4. O aviso "valores de exemplo" sai da tela: os dados passam a ser reais.

**Contagem nas bordas:**
- Nenhuma lida: `0 de 8 lições lidas.` e a barra vazia (largura 0%).
- Todas lidas: `8 de 8 lições lidas.` e a barra cheia, sem frase de parabéns nem destaque (`docs/produto/linguagem-e-avisos.md`: sem celebração).
- Uma marca de leitura no banco cujo slug não existe mais em `content/aprender/` (arquivo renomeado ou removido) não conta: `N` só conta slugs presentes, e nunca passa do total.

**Lição (`/aprender/<slug>`):**
1. Mostra "Lição <ordem> de <total>", o título como `h1`, o resumo e o corpo Markdown renderizado (seções `##`, parágrafos, listas, tabelas, negrito, citações).
2. Mostra o estado (`Lida.` ou `Não lida.`) e um botão: `Marcar como lida` quando não lida; `Desmarcar` quando lida.
3. Clicar no botão envia `POST /api/aprender/<slug>/lida`; enquanto a requisição não volta, o botão fica desabilitado. Ao voltar 200, a página mostra o novo estado (e a lista, ao voltar a ela, também). Se a requisição falhar, o estado não muda e aparece a frase `Não foi possível salvar. Tente de novo.`
4. Um link "Voltar para Aprender" leva a `/aprender`.
5. Slug que não é de nenhum arquivo (ex.: `/aprender/09-nao-existe`, `/aprender/%3Cscript%3E`) responde 404 com a página de não encontrado do app, sem consultar a gravação.
6. HTML cru no Markdown não é renderizado (é ignorado), e o corpo não passa por `dangerouslySetInnerHTML`.

**API:**
- `GET /api/aprender` → 200 `{ lessons: [{ slug, order, title, summary, read, readAt }], readCount, total }` (`readAt` ISO 8601 ou `null`).
- `POST /api/aprender/:licao/lida` com corpo `{ "read": true }` ou `{ "read": false }` → 200 `{ slug, read, readAt }`. Idempotente: marcar uma lição já lida mantém o `readAt` original; desmarcar uma não lida devolve 200 com `read: false`.
- Erros, no formato `{ erro: { codigo, mensagem } }` de `preferences/handlers.ts`, com `Cache-Control: no-store` em toda resposta: 401 `nao-autenticado` (também barrado antes pelo `proxy.ts`); 404 `licao-inexistente` para slug fora da lista, sem gravar; 400 `json-invalido`; 422 `dados-invalidos` para corpo sem `read` booleano ou com chave a mais; 503 `banco-indisponivel`. O log leva só a classe do erro, nunca o slug, o id do usuário nem o corpo.

## Telas

### aprender
**Rota:** /aprender

**O que aparece:**
- Título "Aprender", a frase `<N> de <total> lições lidas.` e a barra de progresso.
- Seção "Lições": oito linhas com `<ordem> · <título>` (link), `lida` ou `não lida` e o resumo abaixo.
- Seção "Mais": "Glossário" e "Quiz" sem link.

**Ações:**
- Tocar numa lição → abre `/aprender/<slug>`.

**Estados:**
| Estado | Como chegar | Captura |
|---|---|---|
| padrao | lições 1 e 2 marcadas como lidas pelo helper do e2e (`2 de 8 lições lidas.`) | sim |
| nenhuma-lida | nenhuma marca de leitura no banco (`0 de 8 lições lidas.`) | sim |
| carregando | `loading.tsx` do grupo `(app)` durante a leitura | não — dura menos que a captura |

**Referência:** nenhuma

### licao
**Rota:** /aprender/<slug>

**O que aparece:**
- "Lição <ordem> de <total>", título, resumo e corpo da lição em texto corrido.
- Estado (`Lida.` ou `Não lida.`) e o botão `Marcar como lida` ou `Desmarcar`.
- Link "Voltar para Aprender".

**Ações:**
- `Marcar como lida` → grava a leitura; a página passa a mostrar `Lida.` e `Desmarcar`.
- `Desmarcar` → apaga a leitura; a página volta a `Não lida.` e `Marcar como lida`.
- "Voltar para Aprender" → `/aprender`.

**Estados:**
| Estado | Como chegar | Captura |
|---|---|---|
| padrao | `/aprender/01-o-desafio-do-investidor-brasileiro` sem marca de leitura | sim |
| lida | a mesma lição marcada como lida pelo helper do e2e | sim |
| inexistente | `/aprender/09-nao-existe` | não — é a página 404 padrão do app, que esta issue não muda |

**Referência:** nenhuma

## Critérios de aceite
| ID | Critério | Verificação |
|---|---|---|
| CA1 | `listLessons()` lê `content/aprender/` e devolve as 8 lições em ordem de `ordem`, com `slug` igual ao nome do arquivo sem `.md`, `title` e `summary` do frontmatter e `body` sem o bloco de frontmatter; `findLesson(slug)` devolve a lição ou `null` para slug desconhecido, inclusive `""`, `../x`, `01-o-desafio-do-investidor-brasileiro.md` e texto com `<script>`. | unitário (`apps/web/src/server/lessons/lesson-files.test.ts`) |
| CA2 | A tabela `lesson_reads` existe com PK (`user_id`, `lesson_slug`), `user_id` com FK para `user` em cascata e `read_at` não nulo; a migração `0009_lesson_reads.sql` é só aditiva. | unitário (`apps/web/src/db/schema.test.ts`) |
| CA3 | `computeProgress(lessons, readSlugs)` conta só os slugs presentes nas lições: com 0 lidas dá `0 de 8`; com as 8 dá `8 de 8`; com 2 lidas mais um slug que não existe nos arquivos dá `2 de 8`. | unitário (`apps/web/src/server/lessons/progress.test.ts`) |
| CA4 | `GET /api/aprender` responde 200 com as 8 lições, `read`/`readAt` de cada uma, `readCount` e `total`; sem sessão responde 401; banco fora responde 503 `banco-indisponivel`, com log só da classe do erro. | unitário (`apps/web/src/server/lessons/handlers.test.ts`) |
| CA5 | `POST /api/aprender/:licao/lida` com `{ "read": true }` grava a leitura e responde 200 com `read: true` e `readAt`; repetir mantém uma única linha e o mesmo `readAt`; com `{ "read": false }` apaga e responde `read: false`, também quando não havia linha. | unitário (`apps/web/src/server/lessons/handlers.test.ts`) |
| CA6 | `POST /api/aprender/:licao/lida` responde 404 `licao-inexistente` para slug fora da lista, 400 `json-invalido` para corpo que não é JSON e 422 `dados-invalidos` para `{}`, `{ "read": "sim" }` ou `{ "read": true, "x": 1 }`, sem gravar nada em nenhum dos casos; toda resposta tem `Cache-Control: no-store`. | unitário (`apps/web/src/server/lessons/handlers.test.ts`) |
| CA7 | `/aprender` mostra `<N> de <total> lições lidas.`, a barra com largura `N/total`, as 8 linhas com link para `/aprender/<slug>`, `lida`/`não lida` e o resumo, "Glossário" e "Quiz" sem link, e não mostra "valores de exemplo". | unitário (`apps/web/src/app/(app)/aprender/page.test.tsx`) |
| CA8 | `/aprender/<slug>` renderiza o título como `h1`, "Lição <ordem> de <total>", o resumo e o corpo, com `##` como `h2`, listas e tabelas; um `<script>` ou `<img>` no Markdown não vira elemento na página; slug desconhecido chama `notFound()`. | unitário (`apps/web/src/app/(app)/aprender/[licao]/page.test.tsx`) |
| CA9 | O botão da lição mostra `Marcar como lida` ou `Desmarcar` conforme o estado, fica desabilitado enquanto a requisição está pendente e, numa falha, mantém o estado e mostra `Não foi possível salvar. Tente de novo.` | unitário (`apps/web/src/app/(app)/aprender/[licao]/read-toggle.test.tsx`) |
| CA10 | Fluxo completo: com o banco sem leituras, `/aprender` mostra `0 de 8 lições lidas.`; abrir a lição 1, tocar `Marcar como lida` mostra `Lida.`; voltar mostra `1 de 8 lições lidas.` e `lida` na linha 1; abrir de novo e tocar `Desmarcar` volta a `0 de 8`. Depois de recarregar a página, o estado persiste. | e2e (`tests/e2e/learn.spec.ts`) |
| CA11 | Com as 8 lições marcadas pelo helper, `/aprender` mostra `8 de 8 lições lidas.`, a barra cheia e nenhuma frase além dessa. | e2e (`tests/e2e/learn.spec.ts`) |
| CA12 | Entrada inválida: `/aprender/09-nao-existe` e `/aprender/%3Cscript%3Ealert(1)%3C%2Fscript%3E` respondem 404 sem executar script; `POST /api/aprender/09-nao-existe/lida` responde 404 e `POST` com corpo `{ "read": "<b>x</b>" }` responde 422, e em ambos `lesson_reads` continua vazia. | e2e (`tests/e2e/learn.spec.ts`) |
| CA13 | Sem sessão: `/aprender/01-o-desafio-do-investidor-brasileiro` redireciona para `/entrar` e `POST /api/aprender/01-o-desafio-do-investidor-brasileiro/lida` responde 401, sem gravar. | e2e (`tests/e2e/learn.spec.ts`) |
| CA14 | Duplo envio: dois `POST` simultâneos com `{ "read": true }` para a mesma lição respondem 200 e deixam uma única linha em `lesson_reads`; na tela, dois cliques seguidos no botão geram uma só requisição (o botão fica desabilitado). | e2e (`tests/e2e/learn.spec.ts`) |
| CA15 | `/aprender/01-o-desafio-do-investidor-brasileiro` passa nas verificações de acessibilidade e de largura de `accessibility.spec.ts` e `responsive.spec.ts`, nos dois temas. | e2e (`tests/e2e/accessibility.spec.ts`, `tests/e2e/responsive.spec.ts`) |
| CA16 | `make screenshots` grava em `screenshots/` os pares `celular` e `computador` de `aprender--padrao`, `aprender--nenhuma-lida`, `licao--padrao` e `licao--lida` (8 arquivos). | e2e (`make screenshots`) |
| CA17 | `make lint`, `make test` e `make e2e` verdes; a story 6.2 tem critérios, tarefas, arquivos alterados e evidências preenchidos; `api.md`, `modelo-de-dados.md` e `glossario.md` atualizados. | manual (saída dos comandos e diff) |

**Casos adversariais não aplicáveis:** ID de outro usuário na URL ou na API — o app tem um usuário só (ADR 0009, índice `single_user`), e a leitura é sempre a do usuário da sessão, sem id na URL; abuso de limite — o fluxo não tem regra com limite de tamanho, quantidade ou frequência, e o slug fora da lista fechada de arquivos já cai no 404 do CA12.

## Fora de escopo
- Conteúdo das lições (#77) e figuras nelas.
- Glossário (#79), quiz (#80) e links "por quê?" (#81); "Glossário" e "Quiz" continuam sem link.
- Navegação "próxima/anterior" entre lições, tempo de leitura, marcação automática ao rolar até o fim.
- Exportar o progresso.

## Desenho técnico
**Arquivos e módulos:**
- `apps/web/src/server/lessons/lesson-files.ts` (novo): `listLessons()`, `findLesson(slug)`, parser do frontmatter plano (o mesmo formato validado em `apps/web/src/content/lessons-content.test.ts`, que passa a importar o parser daqui). Lê os arquivos uma vez por processo (cache em memória).
- `apps/web/src/server/lessons/progress.ts` (novo): `computeProgress`.
- `apps/web/src/server/lessons/repository.ts` (novo): `createLessonReadsRepository(db)` com `listReads(userId)`, `markRead(userId, slug, now)` (`INSERT ... ON CONFLICT DO NOTHING`, depois lê a linha) e `unmarkRead(userId, slug)`.
- `apps/web/src/server/lessons/handlers.ts`, `deps.ts` (novos), no padrão de `server/preferences/`: `handleGetLessons`, `handlePostLessonRead`.
- `apps/web/src/server/lessons/session-lessons.ts` (novo): `loadSessionLessons()` e `loadSessionLesson(slug)` para as páginas, com `redirect("/entrar")` sem sessão, como `session-preferences.ts`.
- `apps/web/src/server/contracts/lessons.ts` (novo): `LessonDto`, `LessonsDto`, `lessonReadBodySchema` (zod, `strictObject({ read: boolean })`).
- `apps/web/src/app/api/aprender/route.ts` e `apps/web/src/app/api/aprender/[licao]/lida/route.ts` (novos).
- `apps/web/src/app/(app)/aprender/page.tsx` (alterado) e `page.test.tsx` (reescrito).
- `apps/web/src/app/(app)/aprender/[licao]/page.tsx`, `lesson-body.tsx` (renderização com `react-markdown`), `read-toggle.tsx` (`"use client"`, `fetch` + `router.refresh()`) e testes ao lado (novos).
- `apps/web/src/example-data/lessons.ts` (removido) e o export em `example-data/index.ts`.
- `apps/web/src/db/schema.ts` e `apps/web/drizzle/0009_lesson_reads.sql` (gerada com `db:generate`, com o snapshot em `drizzle/meta`).
- `apps/web/next.config.ts`: `outputFileTracingRoot` na raiz do repositório e `outputFileTracingIncludes` com `content/aprender/*.md` para `/aprender/*` e `/api/aprender/**`.
- `apps/web/package.json` e `package-lock.json`: `react-markdown` e `remark-gfm`.
- `tests/e2e/learn.spec.ts` e `tests/e2e/helpers/lesson-reads.ts` (novos; o helper só roda contra `ankyra_e2e`, como `helpers/month-closes.ts`); `/aprender/01-o-desafio-do-investidor-brasileiro` entra em `PATHS` de `accessibility.spec.ts` e `responsive.spec.ts`; `learn.spec.ts` entra no modo `critical` de `run.mjs`.
- Screenshots (primeira spec com telas no projeto, pelo guia `docs/guias/telas-e-screenshots.md` da fábrica): alvo `screenshots` no `Makefile` (`node tests/e2e/run.mjs telas`), modo `telas` em `run.mjs`, `tests/e2e/playwright.telas.config.ts`, `tests/e2e/telas/learn.spec.ts`, `testIgnore: '**/telas/**'` no `playwright.config.ts` e `screenshots/` no `.gitignore`.
- Documentação: `docs/arquitetura/api.md` (contratos das duas rotas), `docs/arquitetura/modelo-de-dados.md` (tabela nova), `docs/dominio/glossario.md` (nomes abaixo; remove `EXAMPLE_LESSONS`), story 6.2.

**Dados:** tabela `lesson_reads` (uma linha por lição lida; desmarcar apaga a linha):

| Coluna | Tipo | Observação |
|---|---|---|
| `user_id` | text, PK composta | FK `user.id`, `ON DELETE CASCADE` |
| `lesson_slug` | text, PK composta | nome do arquivo sem `.md`; sem `CHECK` nem FK, porque as lições moram em arquivos |
| `read_at` | timestamptz, não nulo | instante da marcação; não muda ao marcar de novo |

Migração só aditiva; nenhuma tabela existente muda.

**Interfaces:**
- `type Lesson = { slug: string; order: number; title: string; summary: string; body: string }`.
- `listLessons(): Lesson[]`; `findLesson(slug: string): Lesson | null` (só aceita slug igual a um nome de arquivo; nunca monta caminho com o valor recebido).
- `computeProgress(lessons: Lesson[], readSlugs: Iterable<string>): { readCount: number; total: number }`.
- `LessonDto = { slug, order, title, summary, read: boolean, readAt: string | null }`; `LessonsDto = { lessons: LessonDto[]; readCount: number; total: number }`.
- Rotas: `GET /api/aprender` e `POST /api/aprender/:licao/lida`, como em "Comportamento esperado".

**Nomes em inglês (glossário):** leitura de lição → `lesson_reads` / `lessonReads`; slug da lição → `slug` (`lesson_slug` no banco); resumo → `summary`; ordem → `order`; progresso de leitura → `progress` (`readCount`, `total`); marcar como lida → `markRead`; desmarcar → `unmarkRead`.

**Decisões:**
- Progresso em tabela nova no Postgres, por usuário e slug (recomendação da triagem) — o app já guarda os dados do usuário no banco e roda como PWA em mais de um aparelho, e o estado precisa ser o mesmo nos dois. Alternativa descartada: `localStorage`, que perderia o progresso entre aparelhos.
- Slug da lição é o nome do arquivo sem `.md`, usado como `[licao]` (recomendação da triagem) — o nome é único, legível e já existe na `main`. Alternativa descartada: só o número de 1 a 8, que quebraria se a ordem mudar.
- "Glossário" e "Quiz" continuam sem link até #79 e #80 (recomendação da triagem) — as rotas ainda não existem e o link daria 404. Alternativa descartada: links já apontando para rotas inexistentes.
- Lida = linha existe; desmarcar apaga a linha — o modelo fica mínimo e o `ON CONFLICT DO NOTHING` torna o duplo envio inofensivo. Alternativa descartada: coluna booleana `read` com `updated_at`, que guarda linhas sem informação.
- Corpo `{ "read": boolean }` num único `POST`, como `api.md` já prevê ("marca ou desmarca") — uma rota só, idempotente nos dois sentidos. Alternativa descartada: `PUT` para marcar e `DELETE` para desmarcar, que mudaria o contrato documentado.
- Markdown renderizado com `react-markdown` 10.1.0 e `remark-gfm` 4.0.1 (tabelas), sem `rehype-raw` e com `skipHtml` — gera elementos React sem `dangerouslySetInnerHTML` e ignora HTML cru; as lições usam tabelas, que pedem o GFM. Alternativa descartada: `marked` com `dangerouslySetInnerHTML`, que exigiria sanitizar o HTML; e um parser próprio, que teria de cobrir tabelas e listas aninhadas.
- Frontmatter lido por um parser próprio de chaves planas, sem `gray-matter` — o formato tem três chaves de uma linha, já validado pelo teste da #77. Alternativa descartada: `gray-matter`, uma dependência a mais para um caso que o parser cobre.
- Arquivos lidos do disco no servidor, com `outputFileTracingRoot` e `outputFileTracingIncludes` — mantém `content/aprender/` como fonte única e garante os `.md` no build, que fica fora de `apps/web`. Alternativa descartada: gerar um módulo TypeScript com o conteúdo num passo de build, que cria um artefato a manter em sincronia.
- Marca só pelo botão na página da lição — RF-50 diz "marcar como lida", uma ação do usuário. Alternativa descartada: marcar ao rolar até o fim, que marcaria leituras que não aconteceram.

**Fontes da documentação:**
- next 16.4.6 (lockfile) — doc local `node_modules/next/dist/docs/01-app/03-api-reference/03-file-conventions/dynamic-routes.md` (`params` como `Promise`) e `.../05-config/01-next-config-js/output.md` (`outputFileTracingRoot`, `outputFileTracingIncludes`).
- react-markdown 10.1.0 (`npm view`, versão atual) — Context7 `/remarkjs/react-markdown`, versão 10.1.0 (`remarkPlugins`, `skipHtml`, HTML escapado sem `rehype-raw`).
- remark-gfm 4.0.1 (`npm view`, versão atual) — Context7 `/remarkjs/react-markdown` (exemplo de uso com tabelas); a doc do próprio pacote não foi consultada.
- drizzle-orm 0.45.4 e drizzle-kit ^0.31.11 — sem API nova: `pgTable`, `primaryKey`, `onConflictDoNothing` e `db:generate` já usados no projeto; não consultadas.
- zod ^4.6.7 — `strictObject` no padrão de `contracts/preferences.ts`; não consultada.
- gh — a spec não cita comando do `gh`.

**ADR:** nenhum.

**Interface:** `docs/design.md` e `DESIGN.md` existentes valem como estão; as telas reaproveitam `Section`, `ListRow` (com `footnote`), `SecondaryButton`, `ActionLink` e as classes de `screen.module.css` (`.progress`, `.progressFill`). O corpo da lição ganha estilos tipográficos só para `h2`, listas, tabelas e citações, num `lesson-body.module.css`, com os tokens do `docs/design.md`.

## Testes
- `apps/web/src/server/lessons/lesson-files.test.ts`: CA1 (lê os arquivos reais de `content/aprender/`).
- `apps/web/src/db/schema.test.ts`: CA2.
- `apps/web/src/server/lessons/progress.test.ts`: CA3.
- `apps/web/src/server/lessons/handlers.test.ts`: CA4, CA5 e CA6, com repositório falso injetado e um repositório que lança erro para o 503.
- `apps/web/src/app/(app)/aprender/page.test.tsx`: CA7; `[licao]/page.test.tsx`: CA8 (com um corpo de teste contendo `<script>` e `<img>`); `[licao]/read-toggle.test.tsx`: CA9.
- `tests/e2e/learn.spec.ts`: CA10 a CA14, com `helpers/lesson-reads.ts` limpando e semeando `lesson_reads` antes de cada teste.
- `accessibility.spec.ts` e `responsive.spec.ts`: CA15.
- `tests/e2e/telas/learn.spec.ts` via `make screenshots`: CA16.
- Comandos: `make lint`, `make test`, `make e2e`, `make screenshots` (CA17).

## Passos de produção
- Aplicar a migração `0009_lesson_reads.sql` no banco de produção (`db:migrate`), antes ou junto do deploy.

## Riscos e dúvidas
- `outputFileTracingRoot` na raiz do monorepo muda o trace de todo o app; se o build quebrar, a alternativa é copiar `content/aprender/` para dentro de `apps/web` num passo de build (decisão a reabrir na spec, não na implementação).
- Primeira spec com telas no projeto: o modo `telas` do `run.mjs` e a config do Playwright nascem aqui e serão reaproveitados pelas próximas issues com interface.
- O teste de contrato da #77 (`lessons-content.test.ts`) passa a usar o parser de `lesson-files.ts`; o comportamento dele não pode mudar.

## Histórico
- 2026-11-26: criação.
- 2026-11-26: aprovada.
