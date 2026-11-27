# SPEC-79: adiciona o glossário pesquisável

**Issue:** #79 · **PRD:** F10 (RF-51; item 34 do fatiamento, M6) · **Fonte do escopo:** `docs/stories/6.3.glossario-pesquisavel.story.md` · **Classe:** implementacao-simples · **Tamanho:** P
**Status:** aprovada · **Atualizada em:** 2026-11-26

## Contexto
O RF-51 (`docs/produto/prd.md`, prioridade S) pede um glossário pesquisável dentro do app, e a story 6.3 fixa a fonte: o próprio `docs/dominio/glossario.md`, sem cópia manual. Hoje a tela `/aprender` mostra "Glossário" como texto sem destino (`apps/web/src/app/(app)/aprender/page.tsx`, seção "Mais"). O arquivo tem duas partes: a tabela inicial `| Termo | Significado |`, com os conceitos (hoje 37 linhas), e a seção `## Nomes em inglês no código`, que é o contrato interno de nomes (SPEC-5).

## Objetivo
O usuário abre `/aprender/glossario` a partir de `/aprender` e encontra qualquer termo da tabela inicial de `docs/dominio/glossario.md` digitando parte do termo ou do significado.

## Comportamento esperado
**Fonte:** o servidor lê `docs/dominio/glossario.md` a cada renderização da página e usa só a primeira tabela do arquivo: as linhas `|` que vêm depois do título `# Glossário` e antes do primeiro título `## `. Tudo a partir de `## Nomes em inglês no código` fica de fora. Uma mudança no arquivo aparece no app no build seguinte, sem passo manual.

**Leitura de cada linha** (`parseGlossary`):
- A linha de cabeçalho (`| Termo | Significado |`) e a de separação (`| --- | --- |`) não viram termo.
- A célula 1 dá o **termo** (o texto dentro do primeiro `**…**`) e o **complemento** (o que sobra depois dele, aparado; ex.: `(bloco)` em `**Âncora** (bloco)`, `` (`/api/saude`) `` em `**Saúde** (`/api/saude`)`). Sem complemento, o campo fica vazio.
- A célula 2 dá o **significado**.
- O complemento e o significado viram trechos: `` `x` `` → código, `**x**` → negrito, o resto → texto. Nenhum outro Markdown é interpretado, e o texto vai para a tela como texto do React (nunca por `dangerouslySetInnerHTML`): um `<b>` escrito no arquivo aparece literalmente.
- Linha com menos de duas células ou sem `**…**` na célula 1 é ignorada, sem erro.
- Arquivo sem a tabela (ou com a tabela sem linhas de termo) → lista vazia.
- Arquivo ausente ou ilegível → a leitura lança erro e a página cai no `error.tsx` do grupo `(app)`, que já existe.

**Ordem:** os termos aparecem em ordem alfabética do termo, com `Intl.Collator("pt-BR", { sensitivity: "base" })` (então "Âncora" fica entre os termos com A). Empate no termo (ex.: dois "Âncora" com complementos diferentes) segue a ordem do arquivo.

**Busca** (no navegador, sem chamada de rede):
- Um campo "Buscar no glossário" filtra a lista a cada tecla.
- A comparação usa termo, complemento e significado em texto puro (sem as crases e os asteriscos), com maiúsculas e minúsculas iguais e sem acentos (`normalize("NFD")` e remoção das marcas combinantes). Ex.: `ancora`, `ÂNCORA` e `Âncora` acham os mesmos termos; `cdi` acha "Carteira Âncora" pelo significado.
- O texto digitado é aparado antes de comparar. Busca vazia ou só com espaços mostra todos os termos.
- A busca é por trecho contínuo (`includes`), sem dividir em palavras: `selic copom` só acha termos em que esse trecho aparece igual.

| Situação | O que aparece |
|---|---|
| Busca vazia | todos os termos; abaixo do campo, `<N> termos.` |
| Busca com 2 ou mais resultados | só os termos que contêm o trecho; `<k> termos encontrados.` |
| Busca com 1 resultado | o termo; `1 termo encontrado.` |
| Busca sem resultado | nenhuma linha da lista; `Nenhum termo encontrado.` |
| Glossário sem termos | sem campo de busca; `O glossário ainda não tem termos.` |

A linha de contagem fica numa região `aria-live="polite"`, para o leitor de tela anunciar o resultado.

## Telas
### glossario
**Rota:** /aprender/glossario

**O que aparece:**
- Link "Aprender" de volta para `/aprender`, no padrão `.back` de `screen.module.css`.
- `h1` "Glossário" e a frase "Os termos do app e da Carteira Âncora."
- Campo de busca com rótulo visível "Buscar no glossário" (`type="search"`), no estilo do campo de `docs/design.md` (só a linha inferior de 1 px `--ink`, foco com contorno `--link`).
- Linha de contagem (tabela acima).
- Lista de definições (`<dl>`): cada termo em negrito como `<dt>`, com o complemento logo depois em `--faint`; o significado como `<dd>`, com os trechos de código em fonte monoespaçada.
- Sem o aviso "valores de exemplo": o conteúdo é o real.

**Ações:**
- Digitar no campo → a lista e a contagem mudam na hora.
- Apagar o texto (ou o "x" nativo do campo de busca) → todos os termos voltam.
- Tocar "Aprender" → volta para `/aprender`.

**Estados:**
| Estado | Como chegar | Captura |
|---|---|---|
| padrao | abrir `/aprender/glossario` com o `glossario.md` real | sim |
| busca | digitar `selic` no campo | sim |
| sem-resultado | digitar `xyzw` no campo | sim |
| vazio | glossário sem termos | não — exigiria trocar o `docs/dominio/glossario.md` real no build do e2e; coberto pelo teste unitário (CA6) |
| erro | arquivo ausente ou ilegível | não — exigiria apagar o arquivo do build; é o `error.tsx` existente |
| carregando | `loading.tsx` do grupo `(app)` | não — dura menos que a captura |

**Referência:** nenhuma

### aprender
**Rota:** /aprender

**O que aparece:** igual a hoje, com uma mudança: na seção "Mais", "Glossário" vira link (`ActionLink`) para `/aprender/glossario`. "Quiz" continua texto sem destino.

**Ações:**
- Tocar "Glossário" → abre `/aprender/glossario`.

**Estados:**
| Estado | Como chegar | Captura |
|---|---|---|
| padrao | abrir `/aprender` depois de entrar | sim |

**Referência:** nenhuma

## Critérios de aceite
| ID | Critério | Verificação |
|---|---|---|
| CA1 | `parseGlossary` aplicado ao `docs/dominio/glossario.md` real devolve exatamente as linhas de termo da primeira tabela (o número de linhas `\| **` antes de `## Nomes em inglês no código`, hoje 37), e nenhum termo das tabelas seguintes (ex.: nenhum termo `Português`, `anchor` ou `Blocos e classes`). | unitário (`apps/web/src/server/glossary/glossary.test.ts`) |
| CA2 | Em `**Âncora** (bloco)` o termo é `Âncora` e o complemento `(bloco)`; em `**Saúde** (`/api/saude`)` o complemento traz um trecho de código `/api/saude`; em `**Termômetro**` o complemento é vazio; no significado de **Saúde**, `` `{ "ok": true }` `` vira trecho de código e `**dentro**` (em **Sinal dos juros**) vira negrito. | unitário (`glossary.test.ts`) |
| CA3 | Linhas de cabeçalho e de separação, linhas com uma célula só e linhas sem `**…**` na célula 1 não viram termo; um significado com `<script>alert(1)</script>` vira trecho de texto com esses caracteres literais. | unitário (`glossary.test.ts`, com texto de exemplo) |
| CA4 | A lista sai em ordem alfabética pt-BR do termo ("Alvo" antes de "Âncora" antes de "Ankyra"); empate no termo mantém a ordem do arquivo. | unitário (`glossary.test.ts`) |
| CA5 | `matchesQuery`: `ancora`, `ÂNCORA` e `  âncora  ` acham os mesmos termos; `cdi` acha "Carteira Âncora" pelo significado; `api/saude` acha "Saúde" pelo complemento; busca vazia ou só com espaços acha todos. | unitário (`apps/web/src/server/glossary/search.test.ts`) |
| CA6 | `GlossarySearch` com termos de exemplo: sem busca mostra todos e `<N> termos.`; com busca de 1 resultado mostra `1 termo encontrado.`; com 2 ou mais, `<k> termos encontrados.`; sem resultado, nenhuma linha e `Nenhum termo encontrado.`; com lista vazia, sem campo e `O glossário ainda não tem termos.`; a contagem está numa região `aria-live="polite"`. | unitário (`apps/web/src/app/(app)/aprender/glossario/glossary-search.test.tsx`) |
| CA7 | Em `/aprender`, "Glossário" é um link para `/aprender/glossario` e "Quiz" continua sem link. | unitário (`apps/web/src/app/(app)/aprender/page.test.tsx`, atualizado) |
| CA8 | Fluxo completo, depois de entrar: em `/aprender`, tocar "Glossário" abre `/aprender/glossario` com o `h1` "Glossário" e todos os termos do arquivo real; digitar `selic` deixa só os termos que contêm "selic" (sem acento e sem caixa) e a contagem correspondente; digitar `xyzw` mostra `Nenhum termo encontrado.`; apagar o campo volta todos os termos; tocar "Aprender" volta para `/aprender`. | e2e (`tests/e2e/glossary.spec.ts`) |
| CA9 | Entrada maliciosa: digitar `<script>alert(1)</script>` e `<img src=x onerror=alert(1)>` no campo não abre diálogo (`page.on("dialog")` não dispara), não cria elemento `script` nem `img` novo na lista e mostra `Nenhum termo encontrado.`. | e2e (`tests/e2e/glossary.spec.ts`) |
| CA10 | Sem sessão, `/aprender/glossario` redireciona para `/entrar` e nenhum termo do glossário aparece. | e2e (`tests/e2e/glossary.spec.ts`) |
| CA11 | `make screenshots` grava em `screenshots/` os pares `celular` e `computador` de `glossario--padrao`, `glossario--busca`, `glossario--sem-resultado` e `aprender--padrao` (8 arquivos). | e2e (`make screenshots`) |
| CA12 | Com `next build`, o trace do servidor da rota `/aprender/glossario` inclui `docs/dominio/glossario.md` (o arquivo aparece no `.nft.json` da rota em `apps/web/.next/server/app/(app)/aprender/glossario/`). | manual (comando e trecho do `.nft.json` no PR) |
| CA13 | `make lint`, `make test`, `make e2e` e `make screenshots` verdes; story 6.3 com critérios, arquivos alterados e evidências; nomes novos registrados no glossário. | manual (comandos e diff no PR) |

**Casos adversariais não aplicáveis:** ID de outro usuário na URL ou na API — o glossário é o mesmo para todos e não tem registro com dono nem id na URL; duplo envio — a busca não cria nem altera dado; abuso de limite — o fluxo não tem regra com limite de tamanho, quantidade ou frequência, e a busca roda só no navegador, sem rede.

## Fora de escopo
- Editar o glossário pelo app (story 6.3).
- Exibir a seção `## Nomes em inglês no código`.
- Mudar o conteúdo de `docs/dominio/glossario.md` além da nova subseção de nomes desta spec (inclusive reescrever as linhas mais técnicas da tabela inicial, como **Preferências** e **Limite de tentativas**).
- Links das outras telas ou das lições para um termo (os "por quê?" são o RF-52), âncora por termo na URL, destaque do trecho achado, busca por várias palavras.
- Rota de API para o glossário (`docs/arquitetura/api.md` não muda).
- Quiz.

## Desenho técnico
**Arquivos e módulos:**
- `apps/web/src/server/glossary/glossary.ts` (novo): `GLOSSARY_PATH`, `parseGlossary(markdown)` e `readGlossary(path = GLOSSARY_PATH)`; teste ao lado.
- `apps/web/src/server/glossary/search.ts` (novo): `normalizeForSearch(text)`, `plainText(segments)` e `matchesQuery(term, query)`; puro, sem `node:fs`, para ser importado pelo componente de cliente; teste ao lado.
- `apps/web/src/app/(app)/aprender/glossario/page.tsx` (novo): componente de servidor, `metadata = { title: "Glossário · Ankyra" }`, chama `readGlossary()` e passa os termos ao `GlossarySearch`.
- `apps/web/src/app/(app)/aprender/glossario/glossary-search.tsx` (novo, `"use client"`), com `glossary-search.module.css` e teste ao lado.
- `apps/web/src/app/(app)/aprender/page.tsx` e `page.test.tsx`: "Glossário" vira `ActionLink`.
- `apps/web/next.config.ts`: `outputFileTracingRoot` na raiz do repositório e `outputFileTracingIncludes` com `"/aprender/glossario": ["../../docs/dominio/glossario.md"]`. Se a #78 já estiver na `main`, só acrescenta a chave à configuração dela.
- `tests/e2e/glossary.spec.ts` (novo): CA8 a CA10, com o `signIn` de `tests/e2e/helpers/auth.ts`.
- Screenshots: `tests/e2e/telas/glossary.spec.ts` (novo), rodado por `make screenshots`. Se o alvo ainda não existir na `main` (ele nasce na #78), esta issue o cria pelo mesmo desenho da SPEC-78: alvo `screenshots` no `Makefile` (`node tests/e2e/run.mjs telas`), modo `telas` em `tests/e2e/run.mjs`, `tests/e2e/playwright.telas.config.ts` com os dispositivos `celular` e `computador` do guia de telas da fábrica, `testIgnore: '**/telas/**'` no `tests/e2e/playwright.config.ts` e `screenshots/` no `.gitignore`.
- `docs/dominio/glossario.md`: nova subseção `### Glossário pesquisável (SPEC-79)` em "Nomes em inglês no código", com os nomes abaixo. A tabela inicial não muda.
- `docs/stories/6.3.glossario-pesquisavel.story.md`: regras, critérios (CA1 a CA13), notas técnicas, tarefas, arquivos alterados e evidências.

**Dados:** nenhuma tabela nem migração.

**Interfaces:**
```ts
type GlossarySegment = { kind: "text" | "code" | "strong"; text: string };
type GlossaryTerm = {
  term: string;                  // texto dentro de **…**
  qualifier: GlossarySegment[];  // vazio quando não há complemento
  meaning: GlossarySegment[];
};
parseGlossary(markdown: string): GlossaryTerm[];          // já em ordem alfabética pt-BR
readGlossary(path?: string): Promise<GlossaryTerm[]>;     // lança se o arquivo não puder ser lido
normalizeForSearch(text: string): string;                 // minúsculas, sem acentos
matchesQuery(term: GlossaryTerm, query: string): boolean; // query aparada; vazia → true
<GlossarySearch terms={GlossaryTerm[]} />
```
`GLOSSARY_PATH` é `resolve(process.cwd(), "../../docs/dominio/glossario.md")`, porque `next dev`, `next start` e o `vitest` de `@ankyra/web` rodam em `apps/web`; o teste do CA1 usa o mesmo caminho.

**Nomes em inglês (glossário):** glossário → `glossary`; termo → `term`; complemento → `qualifier`; significado → `meaning`; trecho → `segment` (`GlossarySegment`); busca do glossário → `GlossarySearch`; normalizar para a busca → `normalizeForSearch`.

**Decisões:**
- Exibir só a tabela inicial de `docs/dominio/glossario.md`, omitindo a seção `## Nomes em inglês no código` (recomendação da triagem) — a tabela inicial reúne os conceitos voltados ao usuário, e a seção seguinte é o contrato interno de nomes do código (SPEC-5). Alternativa descartada: exibir o arquivo inteiro, que poria nomes de tabelas e chaves internas na tela do investidor. Observação: a tabela inicial já tem quatro linhas técnicas (**Saúde**, **Preferências**, **Sessão**, **Limite de tentativas**, com nomes de colunas e de rotas); elas aparecem como estão, porque reescrever o glossário está fora do escopo.
- Filtrar no navegador, a cada tecla, por termo, complemento e significado, sem caixa e sem acentos (recomendação da triagem) — a lista é pequena (dezenas de termos) e já chega inteira na página, então a resposta é imediata e não há chamada de rede. Alternativa descartada: busca por rota de API no servidor, que acrescenta latência e uma rota a proteger sem ganho.
- Leitor próprio da tabela (`parseGlossary`), sem biblioteca de Markdown — o formato é fixo (uma tabela de duas colunas com `**`, crases e texto), e o resultado em trechos tipados evita HTML e `dangerouslySetInnerHTML`. Alternativa descartada: `react-markdown` com `remark-gfm` (que a #78 traz para as lições), que renderizaria a tabela inteira como HTML e não daria os campos separados para buscar e listar.
- Ler o arquivo do disco no servidor, com `outputFileTracingIncludes` — mantém `docs/dominio/glossario.md` como fonte única (story 6.3: "sem cópia manual") e garante o arquivo no build, que fica fora de `apps/web`; é o mesmo padrão da SPEC-78 para `content/aprender/`. Alternativa descartada: gerar um módulo TypeScript com os termos num passo de build, que cria um artefato a manter em sincronia.
- Ordem alfabética pt-BR do termo — é a ordem que se espera de um glossário e torna a lista navegável sem busca. Alternativa descartada: a ordem do arquivo, que agrupa por assunto mas obriga a ler a lista inteira para achar um termo.
- Lista de definições (`<dl>`/`<dt>`/`<dd>`) — é a marcação semântica de pares termo/definição. Alternativa descartada: `ListRow`, que é feito para rótulo e valor curtos alinhados à direita.

**Fontes da documentação:**
- next 16.4.6 (lockfile e `node_modules/next/package.json`) — doc local `node_modules/next/dist/docs/01-app/03-api-reference/05-config/01-next-config-js/output.md` (`outputFileTracingIncludes`: chaves são globs de rota, valores são globs a partir da raiz do projeto Next, `apps/web`).
- `Intl.Collator` e `String.prototype.normalize` — APIs padrão do JavaScript, não verificadas em doc nesta etapa.

**ADR:** nenhum

## Testes
- `apps/web/src/server/glossary/glossary.test.ts`: CA1 (arquivo real), CA2 a CA4 (textos de exemplo e arquivo real).
- `apps/web/src/server/glossary/search.test.ts`: CA5.
- `apps/web/src/app/(app)/aprender/glossario/glossary-search.test.tsx` (jsdom, Testing Library e `user-event`): CA6.
- `apps/web/src/app/(app)/aprender/page.test.tsx`: CA7.
- `tests/e2e/glossary.spec.ts`: CA8, CA9 e CA10.
- `tests/e2e/telas/glossary.spec.ts` via `make screenshots`: CA11.
- `npm run build -w @ankyra/web` e inspeção do `.nft.json`: CA12.
- Comandos: `make lint`, `make test`, `make e2e`, `make screenshots` (CA13).

## Passos de produção
nenhum

## Riscos e dúvidas
- A #78 também mexe em `apps/web/src/app/(app)/aprender/page.tsx`, `page.test.tsx`, `apps/web/next.config.ts`, no `Makefile` e na infraestrutura de screenshots. A que entrar depois resolve o conflito mantendo as duas mudanças; o `aprender--padrao` passa a refletir as duas.
- A rota estática `/aprender/glossario` convive com a dinâmica `/aprender/[licao]` da #78: no App Router a estática tem precedência, e nenhum slug de lição pode ser `glossario` (os slugs começam pelo número da lição).
- `outputFileTracingRoot` na raiz do monorepo muda o trace de todo o app; se o build quebrar, a alternativa é copiar o arquivo para dentro de `apps/web` num passo de build (decisão a reabrir na spec, não na implementação).
- Se alguém reorganizar o `glossario.md` (ex.: um `##` antes da tabela inicial), a lista fica vazia em vez de quebrar; o CA1 pega isso no `make test`.

## Histórico
- 2026-11-26: criação.
- 2026-11-27: aprovada.
