# SPEC-32: renomeia o produto de Âncora para Ankyra

**Issue:** #32 · **PRD:** nenhuma F (identidade do produto: `PRODUCT.md`, `docs/produto/prd.md`) · **Classe:** implementacao-complexa · **Tamanho:** M
**Status:** aprovada · **Atualizada em:** 2026-11-16

## Contexto
O aplicativo passa a se chamar **Ankyra** ("âncora" em grego), na linha dos outros projetos do autor. O repositório (`ftenorio99/ankyra`) e a pasta local já foram renomeados fora desta issue. Falta trocar o nome no que o usuário vê, no escopo dos pacotes, nos identificadores internos, no banco de dev e de teste e na documentação viva. "Âncora" também é termo do domínio (a metodologia Carteira Âncora e o bloco Âncora) e continua nesses usos.

## Objetivo
O app aparece e é instalado como "Ankyra", o código e o ambiente local não usam mais o nome antigo, e "Âncora" sobra só onde é a metodologia ou o bloco, nos ADRs e nas specs já fechadas.

## Comportamento esperado
**Regra de decisão, arquivo a arquivo:** troca quando o texto se refere ao **aplicativo**; mantém quando se refere à **metodologia** (Carteira Âncora) ou ao **bloco** Âncora (inclusive "à Âncora", "na Âncora", "Âncora e Inflação").

| O que | Antes | Depois |
|---|---|---|
| Nome exibido (manifest `name` e `short_name`, `title` do layout raiz, `appName` do `Header`) | `Âncora` | `Ankyra` |
| Título das telas | `"<Tela> · Âncora"` | `"<Tela> · Ankyra"` |
| Pacotes | `ancora`, `@ancora/web`, `@ancora/core`, `@ancora/market-data` | `ankyra`, `@ankyra/web`, `@ankyra/core`, `@ankyra/market-data` |
| Banco de dev (usuário, senha, banco) | `ancora` | `ankyra` |
| Banco dos testes e do e2e | `ancora_test`, `ancora_e2e` | `ankyra_test`, `ankyra_e2e` |
| Volume e projeto do Compose | `ancora-db`, `ancora-e2e` | `ankyra-db`, `ankyra-e2e` |
| Pool global do banco | `__ancoraPool` | `__ankyraPool` |
| `description` do manifest | "Apoio à decisão para a Carteira Âncora." | igual (metodologia) |
| Rótulos do bloco (`AllocationBar label="Âncora"`, `block: "Âncora"`, dados de exemplo, lição "A Carteira Âncora") | | iguais (domínio) |

**Ambiente local depois do merge:** quem já tem o banco `ancora` recria o volume (`docker compose down -v` e `docker compose up -d`) e copia os valores novos do `.env.example` para o `.env`. Só há dados de dev. O PR descreve esse passo.

## Critérios de aceite
| ID | Critério | Verificação |
|---|---|---|
| CA1 | O manifest devolve `name` e `short_name` iguais a `Ankyra`, e a `description` continua "Apoio à decisão para a Carteira Âncora." | unitário — `apps/web/src/app/manifest.test.ts` |
| CA2 | O `title` padrão do layout raiz é `Ankyra`, e o cabeçalho das telas e do showcase mostra `Ankyra` | unitário — `Header.test.tsx` e `apps/web/src/app/%5Fdesign/page.test.tsx` |
| CA3 | As seis telas (`/`, `/carteira`, `/plano`, `/sinais`, `/evolucao`, `/aprender`) têm título `"<Tela> · Ankyra"` (ex.: `Hoje · Ankyra`) | e2e — `tests/e2e/smoke.spec.ts` |
| CA4 | Os pacotes se chamam `ankyra`, `@ankyra/web`, `@ankyra/core` e `@ankyra/market-data`; scripts do `package.json` raiz, `Makefile`, `eslint.config.mjs`, `tests/e2e/run.mjs` e testes usam o escopo novo, e `git grep -n '@ancora'` não acha nada | `make lint` e `make test` verdes, mais o comando |
| CA5 | O `package-lock.json` é regenerado sem mudança de versão de nenhuma dependência: o diff dele só troca os nomes dos pacotes do workspace | manual — `git diff origin/main -- package-lock.json` |
| CA6 | Regra do `eslint.config.mjs` continua barrando `@ankyra/web` e `@ankyra/market-data` dentro de `packages/core`, com a mensagem atualizada | unitário — `packages/core/test/import-restrictions.test.ts` |
| CA7 | `.env.example`, `docker-compose.yml`, `tests/e2e/docker-compose.yml`, `.github/workflows/ci.yml`, `apps/web/test/` e `apps/web/vitest.config.mts` usam `ankyra`, `ankyra_test`, `ankyra_e2e`, o volume `ankyra-db` e o projeto `ankyra-e2e`; o `pg_isready` do CI usa o usuário e o banco novos | `make test` e `make e2e` verdes contra o banco local recriado; CI verde no PR |
| CA8 | `apps/web/src/db/client.ts` guarda o pool em `__ankyraPool` | `make lint` e `make test` verdes, mais `git grep -n '__ancoraPool'` vazio |
| CA9 | Os usos do domínio ficam intactos: `config/metodologia-v1.json`, `docs/dominio/vetores-de-teste.md`, `docs/metodologia/carteira-ancora-v1.md` (nome e conteúdo), os ADRs (`docs/adr/`) e as specs fechadas (`specs/SPEC-1.md` a `SPEC-15.md`) não aparecem no diff | manual — `git diff --stat origin/main -- config docs/dominio/vetores-de-teste.md docs/metodologia docs/adr 'specs/SPEC-[0-9].md' 'specs/SPEC-1[0-9].md'` vazio |
| CA10 | A documentação viva chama o app de Ankyra: título do `README.md` com uma nota curta de que o app se chamava Âncora; `PRODUCT.md`; a seção "Projeto" do `CLAUDE.md`; os títulos de `docs/prd.md` e `docs/produto/prd.md`; `docs/design.md`; `docs/produto/linguagem-e-avisos.md`; `docs/arquitetura/reaproveitamento.md`; `docs/operations/ambiente-local.md` (comandos com `@ankyra/web`, banco `ankyra_test` e o caminho da pasta) | manual — leitura do diff e CA11 |
| CA11 | `git grep -n -i -e 'ancora' -e 'Âncora' -e 'âncora'` só acha: a Carteira Âncora, o bloco Âncora, o caminho `carteira-ancora-v1`, os ADRs, as specs fechadas, a nota do README, esta spec e o glossário (linha do Ankyra). O PR lista as ocorrências que sobraram fora de `docs/adr/` e `specs/`, cada uma com o motivo | manual — o comando, com a lista no corpo do PR |
| CA12 | O glossário ganha a linha **Ankyra**: nome do aplicativo (antes Âncora), distinto do bloco Âncora e da Carteira Âncora | manual — leitura de `docs/dominio/glossario.md` |

## Fora de escopo
- Mover a pasta local e recriar a VM do `sbx` (já feitos pelo usuário, no host).
- Editar ADRs aceitos e specs de issues fechadas, que são registros históricos.
- Mudar `config/metodologia-v1.json`, os vetores ou o nome do arquivo da metodologia.
- Corrigir os links `ftenorio99/ancora` nos corpos de issues antigas (o GitHub redireciona).
- Renomear qualquer banco ou segredo de produção: a app lê `DATABASE_URL`, e o valor de produção fica no provedor.
- Ícones, cores ou qualquer outra mudança visual além do nome.

## Desenho técnico
**Arquivos e módulos:**
- Nome exibido: `apps/web/src/app/manifest.ts` e `manifest.test.ts`, `apps/web/src/app/layout.tsx`, `apps/web/src/app/(app)/layout.tsx`, os `metadata.title` de `apps/web/src/app/(app)/{page,carteira/page,plano/page,sinais/page,evolucao/page,aprender/page}.tsx`, `apps/web/src/app/%5Fdesign/showcase.tsx` e `page.test.tsx`, `apps/web/src/components/Header/Header.test.tsx`, comentários de `apps/web/public/sw.js` e `apps/web/src/styles/tokens.css`.
- Pacotes: `package.json` (raiz), `apps/web/package.json`, `packages/core/package.json`, `packages/market-data/package.json`, `package-lock.json`, `Makefile`, `eslint.config.mjs`, `tests/e2e/run.mjs`, `packages/core/test/import-restrictions.test.ts`, `packages/market-data/test/index.test.ts`, `apps/web/src/example-data/example-data.test.ts` (só o `@ancora/core` da regex e do nome do teste).
- Banco: `.env.example`, `docker-compose.yml`, `tests/e2e/docker-compose.yml`, `.github/workflows/ci.yml`, `apps/web/vitest.config.mts`, `apps/web/test/global-setup.ts`, `apps/web/test/test-url.mts`, e as URLs de exemplo de `apps/web/src/server/env.test.ts` e `apps/web/src/proxy.test.ts`.
- Identificador: `apps/web/src/db/client.ts`.
- Documentação: `README.md`, `PRODUCT.md`, `CLAUDE.md`, `docs/prd.md`, `docs/produto/prd.md`, `docs/design.md`, `docs/produto/linguagem-e-avisos.md`, `docs/arquitetura/reaproveitamento.md`, `docs/operations/ambiente-local.md`, `docs/dominio/glossario.md`.

**Dados:** nenhuma tabela, coluna ou migração muda. Só o nome do banco, do usuário e do volume de dev e de teste.

**Interfaces:** nenhuma função pública, rota ou componente muda de assinatura. O `Header` continua recebendo `appName`; muda o valor passado.

**Decisões:**
- Banco renomeado para `ankyra` (usuário, senha e banco), com `ankyra_test`, `ankyra_e2e`, o volume `ankyra-db` e o projeto `ankyra-e2e`, e o passo de recriar o banco local descrito no PR (recomendação da triagem) — é a recomendação do corpo da issue, e o critério de pronto pede que o nome antigo só sobre no domínio. Alternativa descartada: manter `ancora` como nome técnico, que deixaria o nome antigo espalhado pelo ambiente.
- Grafia exibida `Ankyra`, com inicial maiúscula, no manifest, no `title` e no `appName`; títulos das telas `"<Tela> · Ankyra"` (recomendação da triagem) — é o que diz o corpo da issue. Alternativa descartada: `ANKYRA` ou `ankyra`, que fogem do padrão tipográfico do `docs/design.md`.
- `@ancora/market-data` também passa a `@ankyra/market-data`, com a regra do ESLint e o teste de `import-restrictions` (recomendação da triagem) — o corpo cita só `web` e `core`, mas o critério de pronto não deixa sobrar `@ancora/*`. Alternativa descartada: deixar o `market-data` para depois, com dois escopos convivendo.
- Specs de issues fechadas (`specs/SPEC-1.md` a `SPEC-15.md`) ficam como estão, como registros históricos, ao lado dos ADRs (recomendação da triagem) — é o mesmo motivo que o corpo da issue dá para os ADRs. Os documentos vivos trocam o nome quando se referem ao app. Alternativa descartada: reescrever as specs fechadas, que deixariam de corresponder ao que foi aprovado.
- O `README.md` ganha uma nota curta dizendo que o app se chamava Âncora (recomendação da triagem) — o corpo da issue sugere, e ela explica o nome antigo nos ADRs e nas specs.
- A busca de verificação é `git grep -n -i -e 'ancora' -e 'Âncora' -e 'âncora'`, e não só `git grep -i 'ancora'` — o `-i` não junta `Â` com `a`, e a busca da issue deixaria passar todo "Âncora" com acento.
- O texto de interface usa "o Ankyra" (o aplicativo) onde o artigo aparece, como já faz `docs/produto/linguagem-e-avisos.md` ("O Âncora registra..."); `docs/design.md`, que hoje diz "a Âncora", passa a "o Ankyra". Alternativa descartada: "a Ankyra", que lê o nome como a palavra "âncora" e se confunde com o bloco.
- O `package-lock.json` é regenerado com `npm install`, sem `npm update` — só os nomes do workspace mudam. Alternativa descartada: editar o lockfile à mão, sujeito a esquecer uma entrada de `node_modules/@ancora/*`.
- O glossário ganha a linha do Ankyra — evita confundir o nome do app com o bloco Âncora, que segue no glossário. Alternativa descartada: não registrar e depender só do README.

**Fontes da documentação:**
- Nenhuma decisão de biblioteca nesta issue.

**ADR:** nenhum. O ADR 0001 (repositório novo) fica como registro histórico.

## Testes
- `make test`: `manifest.test.ts` (CA1), `Header.test.tsx` e `%5Fdesign/page.test.tsx` (CA2), `import-restrictions.test.ts` (CA6), os testes de banco contra `ankyra_test` (CA7) e o resto da suíte, que não pode quebrar com o escopo novo (CA4, CA8).
- `make lint`: typecheck e ESLint com o escopo `@ankyra/*` (CA4, CA6, CA8).
- `make e2e`: o smoke confere os seis títulos `"<Tela> · Ankyra"` contra o banco `ankyra_e2e` (CA3, CA7).
- CI do PR: o job com o Postgres do serviço (usuário e banco `ankyra`) fica verde (CA7).
- Verificação manual, registrada no PR: os comandos de CA4, CA5, CA8, CA9 e CA11, e a leitura de CA10 e CA12.

## Passos de produção
nenhum. A app lê `DATABASE_URL`, e o banco de produção, se existir, não precisa mudar de nome.

## Riscos e dúvidas
- O banco local do agente e do usuário usa `ancora`. Antes de `make test`, recrie o volume e atualize o `.env` (que não é versionado) com os valores do `.env.example`; senão os testes de banco falham por credencial.
- A fronteira entre o app e o domínio é decidida linha a linha. Na dúvida, mantenha "Âncora" e liste a ocorrência no PR (CA11) para o usuário decidir na revisão.
- Um nome de pacote esquecido quebra o `npm run -w` ou o ESLint; o `make lint` e o `make e2e` pegam os casos do `Makefile` e do `run.mjs`.
- O `.github/workflows/ci.yml` é arquivo sensível: a revisão humana do PR é obrigatória.

## Histórico
- 2026-11-16: criação.
- 2026-11-16: aprovada.
