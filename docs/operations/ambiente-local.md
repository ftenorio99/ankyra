# Ambiente local

Comandos reais do ambiente local. Os do banco, da autenticação e dos dados chegam nas stories seguintes e estão marcados.

## Requisitos

- Node.js 26 (LTS; versão lida do `.nvmrc`) e npm
- Docker com Compose (para o Postgres)
- Git

## Primeira execução

```
npm install
npm run dev                 # http://localhost:3000
```

Confira com `curl http://localhost:3000/api/saude`, que responde `{ "ok": true }`.

Com o banco e a autenticação (story 1.2), a primeira execução completa é:

```
cp .env.example .env        # preencher BETTER_AUTH_SECRET (openssl rand -base64 32) e JOBS_SECRET
npm install
make db-up                  # Postgres 18 no Compose, com healthcheck
make db-migrate             # aplica as migrações (pode rodar de novo, é idempotente)
npm run dev                 # http://localhost:3000
```

Na primeira visita, `/entrar` mostra "Criar acesso". Depois do primeiro usuário, o cadastro fecha e só o login funciona.

O `.env` fica na raiz do monorepo. Os scripts `dev`, `build` e `start` do app e o `drizzle-kit` o leem de lá. `make test` precisa do Postgres no ar: os testes usam o banco `ankyra_test`, que eles mesmos criam e migram no mesmo servidor.

## Comandos

Alvos do `Makefile`, que delegam aos scripts do `package.json`:

| Comando                              | Faz                                                                              |
| ------------------------------------ | -------------------------------------------------------------------------------- |
| `make lint`                          | ESLint, Prettier (verificação) e `tsc --noEmit` em todos os workspaces           |
| `make test`                          | Vitest em todos os workspaces                                                    |
| `make e2e`                           | Marcador que avisa que o Playwright chega na story 1.4                           |
| `npm run dev`                        | Aplicação em modo de desenvolvimento                                             |
| `npm run build`                      | Build da aplicação                                                               |
| `npm run format`                     | Formata com o Prettier                                                           |
| `make db-up` · `make db-down`        | Sobe e derruba o Postgres do Compose (o volume permanece)                        |
| `make db-migrate`                    | Aplica as migrações versionadas de `apps/web/drizzle`                            |
| `npm run db:generate -w @ankyra/web` | Gera uma migração a partir de `apps/web/src/db/schema.ts`                        |
| `npm run db:studio -w @ankyra/web`   | Explorador do banco (Drizzle Studio)                                             |
| `npm run dados:semente`              | Carga histórica das séries (story 3.6); veja "Carga histórica"                   |
| `npm run dados:atualizar`            | Roda os jobs de coleta uma vez (épico 3; ainda não existe, veja "Jobs de dados") |

## Carga histórica

Depois de `make db-up` e `make db-migrate`, rode uma vez:

```bash
npm run dados:semente
```

O comando lê `dados_v1.csv` e `selic_meta_diaria.csv` de `packages/core/test/fixtures/` e grava 178 meses × 7 séries em `monthly_returns` e 6.152 dias em `selic_target`. Na primeira vez imprime `inseridas=1246` e `inseridas=6152`; repetir é seguro e imprime `inseridas=0`, porque linhas que já existem (inclusive as dos jobs) nunca são sobrescritas. Lê a `DATABASE_URL` do `.env` da raiz. Em caso de erro imprime só `semente: falhou (<código>)`, sem valores nem caminhos, e sai com código 1. Em produção, rode-o uma vez, no ambiente do deploy, depois da migração `0004_monthly_returns`.

## Jobs de dados

Os jobs de coleta são rotas `POST /api/jobs/*`, protegidas pelo `JOBS_SECRET`. Existem três:

- **Selic** (`/api/jobs/selic`): busca a meta Selic de 2010 até hoje no Banco Central, grava a série e registra o frescor da fonte `selic`.
- **Focus** (`/api/jobs/focus`): busca no Olinda (Banco Central) as expectativas da Selic da pesquisa Focus mais recente, grava todas as reuniões dela e registra o frescor da fonte `focus`. Só informativo: não muda pesos, sinal nem plano.
- **Séries mensais** (`/api/jobs/series-mensais`): busca o CDI e a PTAX no SGS, o IMA na Anbima e Ibovespa e VT no Yahoo, e grava os retornos mensais das competências fechadas dos últimos 12 meses. Registra o frescor de `cdi`, `ptax`, `anbima` e `yahoo`.

**Segredo.** Gere o valor e coloque no `.env` da raiz (mínimo de 32 caracteres; mais curto, o servidor trata como não configurado):

```bash
openssl rand -base64 32
```

**Disparar em dev**, com o app no ar (`npm run dev`):

```bash
curl -X POST -H "Authorization: Bearer $JOBS_SECRET" http://localhost:3000/api/jobs/selic
curl -X POST -H "Authorization: Bearer $JOBS_SECRET" http://localhost:3000/api/jobs/focus
curl -X POST -H "Authorization: Bearer $JOBS_SECRET" http://localhost:3000/api/jobs/series-mensais
```

Selic:

| Status | Significa                                                                                                                                        |
| ------ | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| 200    | Série atualizada. O corpo traz `pontos`, `cobreAte`, `cargaInicial` e `mudanca` (a primeira mudança da Selic desde a última execução, ou `null`) |
| 401    | Cabeçalho ausente ou com o segredo errado                                                                                                        |
| 502    | O Banco Central não respondeu. Nada foi apagado: o último dado continua valendo, e o erro fica registrado no frescor                             |
| 503    | `JOBS_SECRET` ausente ou com menos de 32 caracteres no servidor                                                                                  |

Focus:

| Status | Significa                                                                                                                                                                                                                                                    |
| ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 200    | Pesquisa gravada. O corpo traz `dataPesquisa` e `reunioes` (a pesquisa recebida agora), `cobreAte` (a pesquisa mais recente gravada) e `proximaReuniao` e `oitavaReuniao` (`reuniao` e `mediana`; a oitava é `null` se a pesquisa tiver menos de 8 reuniões) |
| 401    | Cabeçalho ausente ou com o segredo errado                                                                                                                                                                                                                    |
| 502    | O Olinda não respondeu ou respondeu fora do esperado. Nada foi apagado: o último dado continua valendo, e o erro fica registrado no frescor                                                                                                                  |
| 503    | `JOBS_SECRET` ausente ou com menos de 32 caracteres no servidor                                                                                                                                                                                              |

Séries mensais:

| Status | Significa                                                                                                                            |
| ------ | ------------------------------------------------------------------------------------------------------------------------------------ |
| 200    | Todas as fontes gravaram ou estavam em dia. O corpo traz `fim` e `fontes` (`gravadas` e `cobreAte` por fonte)                        |
| 401    | Cabeçalho ausente ou com o segredo errado                                                                                            |
| 502    | Uma fonte falhou. As outras gravaram; a que falhou mantém o último dado, e o erro fica no frescor. O corpo lista cada fonte com `ok` |
| 500    | Erro inesperado numa fonte. As outras gravaram; o detalhe fica só no banco                                                           |
| 503    | `JOBS_SECRET` ausente ou com menos de 32 caracteres no servidor                                                                      |

Rodar qualquer job de novo é seguro: os três são idempotentes.

**Frescor.** `GET http://localhost:3000/api/saude` lista as seis fontes (`selic`, `cdi`, `ptax`, `focus`, `anbima`, `yahoo`) com o último sucesso, a última tentativa, até que data a série cobre (`cobreAte`) e `comErro`. Fonte com os campos `null` nunca rodou. O texto do erro não aparece na saúde: só no banco (`source_freshness.error`), como um código curto (`http 503`, `network`, `timeout`, `schema`, `unexpected`). Dado velho não derruba a saúde; banco fora do ar responde 503.

**Frequência.** O job da Selic roda uma vez por dia, às 20h, e o do Focus uma vez por semana, segunda às 10h, os dois em `America/Sao_Paulo` (`docs/arquitetura/visao-geral.md`). O agendamento no servidor ainda não existe (item 43 do fatiamento). Até lá, um exemplo de linhas de `crontab` no host, com o fuso do host em `America/Sao_Paulo` e o segredo num arquivo legível só pelo usuário:

```cron
0 20 * * * curl -fsS -X POST -H "Authorization: Bearer $(cat ~/.ankyra-jobs-secret)" http://localhost:3000/api/jobs/selic > /dev/null
0 10 * * 1 curl -fsS -X POST -H "Authorization: Bearer $(cat ~/.ankyra-jobs-secret)" http://localhost:3000/api/jobs/focus > /dev/null
0 9 3,6 * * curl -fsS -X POST -H "Authorization: Bearer $(cat ~/.ankyra-jobs-secret)" http://localhost:3000/api/jobs/series-mensais > /dev/null
```

## Dados de exemplo

`npm run dados:exemplo` carrega a carteira de exemplo dos vetores de teste para o usuário local (a partir do épico 2).

## Windows

O repositório fica em `C:\projetos\ankyra`. Finais de linha: LF (ver `.editorconfig`). Rodar os comandos no terminal do editor ou no PowerShell.
