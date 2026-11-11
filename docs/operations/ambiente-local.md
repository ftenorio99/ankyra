# Ambiente local

Este documento é completado pela story 1.1 com os comandos reais. Alvo:

## Requisitos
- Node.js LTS e npm
- Docker (para o Postgres)
- Git

## Primeira execução
```
cp .env.example .env        # preencher BETTER_AUTH_SECRET e JOBS_SECRET
npm install
docker compose up -d db
npm run db:migrate
npm run dev                 # http://localhost:3000
```

## Comandos
| Comando | Faz |
|---|---|
| `npm run dev` | Aplicação em modo de desenvolvimento |
| `npm run lint` · `typecheck` · `test` | Portões de qualidade |
| `npm run e2e:smoke` · `e2e:critical` | Testes de ponta a ponta |
| `npm run db:generate` · `db:migrate` · `db:studio` | Banco |
| `npm run dados:semente` | Carga histórica das séries (story 3.6) |
| `npm run dados:atualizar` | Roda os jobs de coleta uma vez |

## Dados de exemplo
`npm run dados:exemplo` carrega a carteira de exemplo dos vetores de teste para o usuário local.

## Windows
O repositório fica em `C:\projetos\ancora`. Finais de linha: LF (ver `.editorconfig`). Rodar os comandos no terminal do editor ou no PowerShell.
