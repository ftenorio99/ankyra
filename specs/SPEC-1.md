# SPEC-1: cria o scaffold do monorepo e os portões de qualidade

**Issue:** #1 · **PRD:** RNF-09 (base de RNF-01) · **Classe:** implementacao-complexa · **Tamanho:** G
**Status:** aprovada · **Atualizada em:** 2026-11-12

## Contexto
É a primeira issue da Fundação (EPIC-1, story 1.1): todas as outras partem dela. Hoje o repositório só tem documentação e `config/`; não existe `package.json`, código nem CI. O PRD exige `lint`, `typecheck` e testes verdes em toda story (RNF-09), e o ADR 0003 exige o núcleo de domínio puro, sem rede, arquivo nem dependência de `apps/*`.

## Objetivo
O repositório passa a ter um monorepo npm executável, com TypeScript estrito, lint, formatação, Vitest, a rota `/api/saude`, a restrição de importação do núcleo verificada e um CI que roda `make lint` e `make test` em todo push e PR.

## Comportamento esperado
1. `npm install` na raiz instala os três workspaces (`apps/web`, `packages/core`, `packages/market-data`).
2. `make lint` roda ESLint, Prettier (verificação) e `tsc --noEmit` em todos os workspaces. `make test` roda o Vitest em todos. `make e2e` roda o script `e2e:smoke`, que por ora é um marcador que sai com sucesso e avisa que o Playwright chega na story 1.4.
3. `npm run dev` sobe a aplicação; `GET /api/saude` responde `200` com o corpo `{ "ok": true }` e sem nenhum dado além disso.
4. `packages/core` exporta `identity<T>(value: T): T` como função de exemplo, com teste Vitest. Não há regra de negócio.
5. Em `packages/core`, importar de `apps/*`, de `@ancora/market-data` ou de módulos de rede e de arquivo (`node:fs`, `node:fs/promises`, `node:net`, `node:http`, `node:https`, `node:child_process`, `fs`, `http`, `https`, `net`) é erro de lint e faz `make lint` falhar. Um teste cria um arquivo-isca com cada violação e confere que o ESLint a recusa. A restrição vale só para o código-fonte do núcleo (`packages/core/src`); os testes do núcleo podem ler arquivos.
6. O CI roda em `push` e em `pull_request`: `npm ci`, depois `make lint` e `make test`, com a versão do Node lida do `.nvmrc`.
7. Um teste em `packages/core/test` lê `config/metodologia-v1.json` e confere que os pesos de `pesos_alvo` somam 1 (tolerância 1e-9) e que são seis. O teste só lê o arquivo.

Casos-limite:
- Soma dos pesos fora de 1 ± 1e-9, ou número de classes diferente de seis: o teste falha, e o arquivo não é alterado para passar.
- `make` sem `node_modules`: os alvos não instalam nada sozinhos; falham com a mensagem do npm.
- O arquivo-isca do teste da restrição fica num diretório temporário e nunca no repositório.

## Critérios de aceite
| ID | Critério | Verificação |
|---|---|---|
| CA1 | `npm install` na raiz instala os três workspaces sem erro e gera `package-lock.json` | manual na branch: `npm ci` limpo |
| CA2 | `make lint` e `make test` existem, passam e propagam o código de saída diferente de zero quando um workspace falha | unitário: o teste de lint (CA5) e execução com falha induzida no PR |
| CA3 | `make e2e` existe, sai com sucesso e imprime que o Playwright chega na story 1.4 | manual: `make e2e` |
| CA4 | `GET /api/saude` responde `200` com exatamente `{ "ok": true }` | unitário: teste do handler em `apps/web` |
| CA5 | importações proibidas em `packages/core/src` (apps, market-data, módulos de rede e de arquivo) são erro de lint, e importações permitidas passam | unitário: o teste roda a API do ESLint sobre arquivos-isca e confere as mensagens |
| CA6 | `packages/core` exporta `identity` e tem um teste Vitest dela | unitário |
| CA7 | o teste de `config/metodologia-v1.json` confere seis pesos que somam 1 (tolerância 1e-9) e não escreve no arquivo | unitário |
| CA8 | `.nvmrc` tem a Node LTS vigente, `engines.node` do `package.json` raiz repete a faixa, e o CI lê o `.nvmrc` | manual: conferir os três arquivos; o CI usa `node-version-file` |
| CA9 | o workflow `.github/workflows/ci.yml` roda `npm ci`, `make lint` e `make test` em `push` e `pull_request` e fica verde no PR | depois do merge — o resultado do CI só existe depois que o PR é aberto; a revisão confere o CI do próprio PR |
| CA10 | `TypeScript strict` está ligado na base compartilhada (`tsconfig.base.json`) e todos os workspaces a estendem | unitário: `tsc --noEmit` passa em todos |
| CA11 | `docs/operations/ambiente-local.md` lista os comandos reais (`make`, `npm run dev`) e os do banco ficam marcados como "story 1.2" | manual: leitura do arquivo |
| CA12 | `config/metodologia-v1.json` e `docs/dominio/vetores-de-teste.md` não são alterados pelo PR | manual: `git diff origin/main --stat` |

## Fora de escopo
- Banco, autenticação, estilos, telas, PWA e Playwright (stories 1.2 a 1.4).
- Qualquer regra RN-xx e os vetores de teste do núcleo (épico 2).
- Renomear as chaves em português de `config/metodologia-v1.json` (issue de padronização, #5).

## Desenho técnico
**Arquivos e módulos:**
- Raiz: `package.json` (workspaces, scripts `dev`, `build`, `lint`, `typecheck`, `test`, `format`, `e2e:smoke`, `engines`), `package-lock.json`, `.nvmrc`, `.editorconfig` (LF), `.prettierrc.json`, `.prettierignore`, `tsconfig.base.json`, `eslint.config.mjs`, `Makefile`, `.env.example` (sem variáveis ainda, só o cabeçalho), `.gitignore` (já existe; conferir).
- `apps/web/`: `package.json`, `tsconfig.json`, `next.config.ts`, `src/app/layout.tsx`, `src/app/page.tsx` (página mínima, sem visual), `src/app/api/saude/route.ts`, `src/app/api/saude/route.test.ts`.
- `packages/core/`: `package.json`, `tsconfig.json`, `src/index.ts` (exporta `identity`), `src/identity.ts`, `test/identity.test.ts`, `test/metodologia-config.test.ts`, `test/import-restrictions.test.ts`.
- `packages/market-data/`: `package.json`, `tsconfig.json`, `src/index.ts` (`export {}`), um teste mínimo que prova o workspace em pé.
- `.github/workflows/ci.yml`.
- `docs/operations/ambiente-local.md` (comandos reais) e a story `docs/stories/1.1.scaffold-monorepo-e-portoes.story.md` (checklist, arquivos alterados e versões, como o `CLAUDE.md` pede).

**Dados:** nenhum.

**Interfaces:**
- `GET /api/saude` → `200 { "ok": true }`, sem autenticação (a regra de sessão chega na story 1.2).
- `identity<T>(value: T): T` em `@ancora/core`.
- `make lint` → `npm run lint && npm run typecheck`; `make test` → `npm test`; `make e2e` → `npm run e2e:smoke`.

**Decisões:**
- Gerenciador npm com workspaces e nomes `@ancora/web`, `@ancora/core`, `@ancora/market-data` — ADR 0002 e `CLAUDE.md`. Alternativa descartada: pnpm, por contradizer o ADR.
- Versões, conferidas em 2026-11-11 no registro npm (`npm view`): Next.js 16.4.6, React e React DOM 19.3.1, TypeScript 6.0.3, Vitest 5.1.0, ESLint 10.14.0 com `eslint-config-next` 16.4.6 e `typescript-eslint` 8.72.2, Prettier 3.10.0. O `package.json` fixa a faixa `^` da versão atual de cada uma e o `package-lock.json` trava o resto. Alternativa descartada: versões de memória, proibidas pelo `CLAUDE.md`.
- **TypeScript 6.0.3 em vez da 7.0.2 (ajuste de 2026-11-12, pedido do usuário):** a `typescript-eslint` 8.72.2, a última estável, declara `peer typescript >=4.8.4 <6.1.0`, então o TypeScript 7 faz o `npm install` falhar com `ERESOLVE` (conferido no registro npm). O `package.json` fixa `typescript` em `^6.0.3` (a última 6.x, dentro da faixa), sem `--legacy-peer-deps` nem versão canary. Quando a `typescript-eslint` aceitar o TypeScript 7, uma issue `chore` atualiza. Alternativas descartadas: manter o TypeScript 7.0.2 com `--legacy-peer-deps` (resolução fora do contrato, e o `npm ci` do CI precisaria da mesma flag) e usar o canary `8.72.3-alpha.8` (pré-lançamento sem garantia de suporte).
- Runtime fixado em Node 26 no `.nvmrc` (valor `26`) e `engines.node` como `>=26 <27` — recomendação da triagem. Node 26 entrou em LTS em outubro de 2026 (calendário oficial, via Context7); o Vitest 5.1.0 e o Next.js 16.4.6 aceitam essa versão. A versão menor exata não foi confirmada, porque o `nodejs.org` está bloqueado no sandbox: quem implementa confirma o `26.x` mais novo pelo `nodejs.org/dist/index.json` e, se a linha 26 não estiver em LTS ou outra for mais nova, para e pergunta na issue (`precisa-info`). Alternativa descartada: Node 24, que já está em Maintenance LTS.
- ESLint em configuração plana (`eslint.config.mjs`) com `eslint-config-next/core-web-vitals` e `typescript-eslint`, mais uma regra `no-restricted-imports` com padrões para `packages/core/src/**` — doc do Next.js v16.4.5 (Context7) e story. Alternativa descartada: `eslint-plugin-boundaries`, por uma dependência a mais para uma regra simples.
- Testes da restrição pela API do ESLint (`new ESLint(...).lintText`) sobre texto de isca, sem criar arquivos — comportamento verificável e sem sobras no disco. Alternativa descartada: rodar o CLI sobre arquivos temporários, mais lento e mais frágil.
- `Makefile` delega aos scripts do `package.json` — recomendação da triagem; alternativa descartada: só `npm run`, por contradizer o `CLAUDE.md`.
- `e2e:smoke` como marcador que sai com 0 — recomendação da triagem; alternativa descartada: instalar o Playwright já aqui, por ser da story 1.4.
- Pasta `config/` intocada, e o teste só lê o arquivo — recomendação da triagem; alternativa descartada: nenhuma, a regra é imutável.
- Nomes do domínio em inglês no código novo (`identity`, `health`); o termo `saude` fica só na URL `/api/saude`, que a story e o `ambiente-local.md` fixam. O glossário (`docs/dominio/glossario.md`) ganha a linha `/api/saude` → rota `health`.

**Fontes da documentação:**
- Next.js 16.4.6 — Context7 `/vercel/next.js/v16.4.5` (versão próxima; a 16.4.6 não consta nos IDs, versão não confirmada): Route Handler com `NextResponse.json` e `eslint.config.mjs` com `eslint-config-next/core-web-vitals`.
- Node.js 26 — Context7 `/nodejs/nodejs.org`: calendário de LTS (Node 26 em LTS desde outubro de 2026). Versão menor não confirmada.
- Vitest 5.1.0, ESLint 10.14.0, typescript-eslint 8.72.2, Prettier 3.10.0 — registro npm (`npm view <pacote> version`); documentação não consultada, versão não confirmada.
- TypeScript 6.0.3 e `peerDependencies` do `typescript-eslint` 8.72.2 (`typescript >=4.8.4 <6.1.0`) e do `eslint-config-next` 16.4.6 (`typescript >=3.3.1`) — registro npm, consultado em 2026-11-12; documentação do TypeScript 6 não consultada. Quem implementa consulta a doc local depois do `npm install`.
- gh 2.103.3 — nenhuma flag nova é citada neste desenho; `gh` só aparece no CI do fluxo da fábrica, fora desta spec.

**ADR:** nenhum. O ADR 0002 já cobre monorepo e stack, e o 0003 cobre o núcleo puro.

## Testes
- CA4: Vitest em `apps/web/src/app/api/saude/route.test.ts` chama `GET()` e confere status 200 e corpo.
- CA5: `packages/core/test/import-restrictions.test.ts` usa a API do ESLint com a configuração da raiz sobre textos-isca (um por import proibido e um com import permitido) e confere as mensagens de `no-restricted-imports`.
- CA6 e CA10: `identity.test.ts` e o `typecheck` em todos os workspaces.
- CA7: `metodologia-config.test.ts` lê `config/metodologia-v1.json`.
- CA2, CA3, CA8 e CA12: verificados à mão e pelo PR; CA9 pelo CI do próprio PR.
- Comandos: `make lint`, `make test`, `make e2e`.

## Passos de produção
nenhum

## Riscos e dúvidas
- Versões muito novas (ESLint 10, Vitest 5): `typescript-eslint` 8.72.2 e `eslint-config-next` 16.4.6 podem exigir ajuste de configuração; quem implementa registra o desvio na spec.
- A soma dos pesos em ponto flutuante pode dar `1.0000000000000002`; por isso a tolerância de 1e-9.
- A regra `no-restricted-imports` cobre `import` estático, mas não `import()` dinâmico nem `require`. A implementação confirma na doc do ESLint 10 e, se faltar cobertura, acrescenta `no-restricted-syntax` para esses casos e um isca no teste do CA5.
- O `nodejs.org` está bloqueado no sandbox: a confirmação do `26.x` pode exigir liberar o host.

## Histórico
- 2026-11-11: criação.
- 2026-11-12: aprovada.
- 2026-11-12: mudança (alterar) — a `typescript-eslint` 8.72.2 não aceita o TypeScript 7 (`ERESOLVE`), e o usuário pediu o TypeScript 6.0.3. CAs: incluídos nenhum; removidos nenhum; alterados nenhum (CA10 continua valendo: `strict` na base e `tsc --noEmit` verde, agora com o TypeScript 6.0.3). Troca a versão de `typescript` na decisão de versões. Volta a rascunho até nova aprovação.
- 2026-11-12: aprovada (com o TypeScript 6.0.3).
