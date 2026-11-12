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

O `.env` fica na raiz do monorepo. Os scripts `dev`, `build` e `start` do app e o `drizzle-kit` o leem de lá. `make test` precisa do Postgres no ar: os testes usam o banco `ancora_test`, que eles mesmos criam e migram no mesmo servidor.

## Comandos
Alvos do `Makefile`, que delegam aos scripts do `package.json`:

| Comando | Faz |
|---|---|
| `make lint` | ESLint, Prettier (verificação) e `tsc --noEmit` em todos os workspaces |
| `make test` | Vitest em todos os workspaces |
| `make e2e` | Marcador que avisa que o Playwright chega na story 1.4 |
| `npm run dev` | Aplicação em modo de desenvolvimento |
| `npm run build` | Build da aplicação |
| `npm run format` | Formata com o Prettier |
| `make db-up` · `make db-down` | Sobe e derruba o Postgres do Compose (o volume permanece) |
| `make db-migrate` | Aplica as migrações versionadas de `apps/web/drizzle` |
| `npm run db:generate -w @ancora/web` | Gera uma migração a partir de `apps/web/src/db/schema.ts` |
| `npm run db:studio -w @ancora/web` | Explorador do banco (Drizzle Studio) |
| `npm run dados:semente` | Carga histórica das séries (story 3.6) |
| `npm run dados:atualizar` | Roda os jobs de coleta uma vez (épico 3) |

## Dados de exemplo
`npm run dados:exemplo` carrega a carteira de exemplo dos vetores de teste para o usuário local (a partir do épico 2).

## Windows
O repositório fica em `C:\projetos\ancora`. Finais de linha: LF (ver `.editorconfig`). Rodar os comandos no terminal do editor ou no PowerShell.
