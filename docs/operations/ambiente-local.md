# Ambiente local

Comandos reais do ambiente local. Os do banco, da autenticação e dos dados chegam nas stories seguintes e estão marcados.

## Requisitos
- Node.js 26 (LTS; versão lida do `.nvmrc`) e npm
- Docker (para o Postgres, a partir da story 1.2)
- Git

## Primeira execução
```
npm install
npm run dev                 # http://localhost:3000
```
Confira com `curl http://localhost:3000/api/saude`, que responde `{ "ok": true }`.

Depois da story 1.2 (banco, Compose e autenticação), a primeira execução passa a incluir:
```
cp .env.example .env        # story 1.2: preencher BETTER_AUTH_SECRET e JOBS_SECRET
docker compose up -d db     # story 1.2
npm run db:migrate          # story 1.2
```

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
| `npm run db:generate` · `db:migrate` · `db:studio` | Banco (story 1.2) |
| `npm run dados:semente` | Carga histórica das séries (story 3.6) |
| `npm run dados:atualizar` | Roda os jobs de coleta uma vez (épico 3) |

## Dados de exemplo
`npm run dados:exemplo` carrega a carteira de exemplo dos vetores de teste para o usuário local (a partir do épico 2).

## Windows
O repositório fica em `C:\projetos\ancora`. Finais de linha: LF (ver `.editorconfig`). Rodar os comandos no terminal do editor ou no PowerShell.
