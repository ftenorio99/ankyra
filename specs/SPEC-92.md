# SPEC-92: feat: adiciona a publicação com imagem, Compose de produção, cópias de segurança e runbook

**Issue:** #92 · **PRD:** item 42 do M8 (base) · **Fonte do escopo:** `docs/stories/8.1.publicacao-imagem-compose-e-runbook.story.md` · **Classe:** implementacao-complexa · **Tamanho:** G
**Status:** rascunho · **Atualizada em:** 2026-12-12

## Contexto

Os épicos 1 a 7 estão na `main`, mas o app só roda na máquina de desenvolvimento: não há imagem, não há Compose de produção, não há HTTPS e não há cópia de segurança do banco. Sem produção, os fechamentos mensais (RN-24) ficam num Postgres local sem cópia, e os jobs (#21, #22, #24, #85) não rodam sozinhos. A arquitetura (`docs/arquitetura/visao-geral.md`, ADR 0002) já fixou o formato: Docker Compose com web e Postgres numa instância única, e o critério do épico 8 pede "restauração de cópia de segurança testada".

Esta spec é independente do provedor: vale para qualquer servidor Linux com Docker e IP público. O provedor, o domínio e o destino externo das cópias são escolhas do Fernando e entram só como variáveis de ambiente e no runbook.

## Objetivo

Publicar o Ankyra num servidor com HTTPS, a partir de uma imagem versionada, com o banco copiado todo dia para fora do servidor, cifrado, e com a restauração verificada automaticamente no CI e manualmente no runbook.

## Comportamento esperado

1. **Imagem do app.**
   - `apps/web/next.config.ts` passa a usar `output: "standalone"`, mantendo `outputFileTracingRoot` e `outputFileTracingIncludes` (lições, glossário e quiz continuam no pacote).
   - `Dockerfile` na raiz, em estágios: dependências (`npm ci`), build (`npm run build`) e execução. A versão do Node vem de `.nvmrc` por `ARG NODE_VERSION` (sem repetir o número no Dockerfile). A execução roda como usuário sem privilégio, com `TZ=America/Sao_Paulo`, `NODE_ENV=production` e `HEALTHCHECK` em `GET /api/saude`.
   - A imagem não contém `.env`, código de teste nem `node_modules` de desenvolvimento. `.dockerignore` exclui `.env*` (exceto `.env.example`), `node_modules`, `.next`, `screenshots`, `test-results` e `.git`.
   - `config/metodologia-v1.json` e `config/copom.json` vão na imagem sem alteração.
2. **Migrações na subida.** `apps/web/scripts/migrate.mjs` aplica as migrações de `apps/web/drizzle/` reaproveitando `runMigrations` de `apps/web/src/db/migrate.ts` (migrador do `drizzle-orm`), sem `drizzle-kit` na imagem; a pasta `drizzle/` vai para a imagem. O comando do contêiner roda as migrações e só então inicia o servidor; se a migração falhar, o contêiner sai com código diferente de zero e não serve tráfego.
3. **Publicação da imagem.** Novo workflow `.github/workflows/imagem.yml`: em push na `main` (depois do CI verde) e em tag `v*`, constrói a imagem e publica no GitHub Container Registry como `ghcr.io/ftenorio99/ankyra:<sha-curto>`, `:main` e, nas tags, `:<tag>`. Ações fixadas por SHA, como em `ci.yml`. Permissão mínima (`packages: write`, `contents: read`).
4. **Compose de produção.** `deploy/compose.prod.yml` com quatro serviços numa rede interna:
   - `db`: `postgres:18-alpine`, sem porta publicada, volume nomeado, `healthcheck` com `pg_isready`.
   - `web`: a imagem do GHCR (tag em `ANKYRA_IMAGE_TAG`), `env_file: .env.production`, sem porta publicada para fora; depende de `db` saudável.
   - `caddy`: única porta publicada (80 e 443), HTTPS automático para `ANKYRA_DOMAIN`, proxy para `web:3000`, cabeçalhos de segurança (HSTS, `X-Content-Type-Options`, `Referrer-Policy`, `X-Frame-Options: DENY`) e logs de acesso sem query string. Configuração em `deploy/Caddyfile`.
   - `backup`: descrito no item 5.
   - Todos com `restart: unless-stopped` e limite de logs (`json-file`, `max-size` e `max-file`).
5. **Cópias de segurança.**
   - `deploy/backup/` com uma imagem pequena (Postgres 18 cliente + `restic` + `supercronic`) e o script `backup.sh`: `pg_dump --format=custom` do banco, enviado por `restic backup --stdin` para o repositório em `RESTIC_REPOSITORY` (qualquer destino que o `restic` aceite: S3 compatível, SFTP ou pasta local). O `restic` cifra a cópia com `RESTIC_PASSWORD`.
   - Agenda diária às 03:00 de `America/Sao_Paulo`, pelo `supercronic` dentro do serviço `backup`. Retenção: 7 diárias, 4 semanais e 12 mensais (`restic forget --prune`). Depois de cada cópia, `restic check` sem ler todos os dados.
   - `restore.sh <snapshot|latest> [banco-destino]`: restaura num banco **separado** (padrão `ankyra_restore_check`), nunca sobre o banco do app sem a opção explícita `--sobre-o-banco-do-app` e confirmação digitada. Ao final, compara a contagem de linhas das tabelas de domínio (todas as tabelas de `apps/web/src/db/schema.ts`, como `positions`, `month_closes`, `selic_target` e `connections`) com o banco de origem e imprime o resultado.
   - Os scripts não imprimem senhas, `DATABASE_URL` nem dados das tabelas; só nomes de tabela, contagens, ids de snapshot e tamanhos.
6. **Teste de restauração no CI.** Novo job `restauracao` em `ci.yml` (ou script `deploy/test-restore.sh` chamado por ele): sobe `db` e `backup` do Compose de produção com um repositório `restic` em pasta local, aplica as migrações, grava dados de exemplo (usuário, posições e um fechamento), roda `backup.sh`, apaga o banco, roda `restore.sh latest` e confere que as contagens e um fechamento específico voltaram idênticos.
7. **Primeiro acesso seguro.** Como o primeiro cadastro cria o único usuário (ADR 0009), o runbook manda criar a conta antes de abrir o site: na primeira subida, o `caddy` fica parado e o acesso é por túnel SSH à porta do `web`; só depois de criar a conta o `caddy` sobe. O `compose.prod.yml` tem o perfil `primeiro-acesso`, que publica `web` apenas em `127.0.0.1:3000`.
8. **Runbook.** `docs/operations/runbook-producao.md`, em português, com:
   - Requisitos do servidor (Linux com Docker e Compose, 1 vCPU, 2 GB de RAM, 20 GB de disco) e o que o Fernando precisa ter: servidor, domínio apontado para ele, destino das cópias.
   - Primeira ida para produção, passo a passo: firewall (22, 80, 443), usuário de deploy, login no GHCR, `.env.production` a partir de `deploy/.env.production.example`, geração de segredos, primeira subida com o perfil `primeiro-acesso`, criação da conta pelo túnel, subida do `caddy`, verificação de `/api/saude`, configuração da URL do webhook da Pluggy (`https://<domínio>/api/open-finance/webhook`) e troca de `PLUGGY_ENVIRONMENT` só quando o Fernando decidir.
   - Atualização (trocar `ANKYRA_IMAGE_TAG`, `docker compose pull` e `up -d`) e volta para a versão anterior.
   - Cópias: como listar snapshots, restaurar no banco de verificação, restaurar de verdade e o teste de restauração manual mensal (junto da rotina mensal).
   - O que fazer se o servidor for perdido: novo servidor, mesmo runbook, restaurar o último snapshot.
   - Todas as ações que tocam em produção ficam marcadas como ação do Fernando (`acao-externa`): o agente não as executa.
9. **Exemplo de ambiente e lista de produção.**
   - `deploy/.env.production.example` com todas as variáveis (sem valores reais): as de `.env.example`, mais `ANKYRA_DOMAIN`, `ANKYRA_IMAGE_TAG`, `RESTIC_REPOSITORY`, `RESTIC_PASSWORD` e as credenciais do destino (`AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY` ou equivalentes).
   - `.fabrica/producao.txt` criado com os literais de produção (nome das variáveis de segredo e o domínio quando o Fernando o informar), como o `CLAUDE.md` já prevê.
10. **Documentação.** `README.md` ganha a seção "Produção" apontando para o runbook; `docs/arquitetura/visao-geral.md` atualiza a linha "Execução"; `docs/operations/ambiente-local.md` remove o comentário "o app web entra na issue do deploy" do `docker-compose.yml` de desenvolvimento; a story 8.1 recebe checklist, arquivos e evidências.

## Telas

Nenhuma tela nova ou alterada.

## Critérios de aceite

| ID | Critério | Verificação |
|---|---|---|
| CA1 | `docker build .` gera a imagem com Node da versão de `.nvmrc`, roda como usuário sem privilégio e não contém `.env`, `.git` nem arquivos de teste | comando (`docker build`, `docker run --rm <img> id -u` diferente de 0, inspeção de arquivos) |
| CA2 | O contêiner `web` aplica as migrações e serve `GET /api/saude` com 200; com `DATABASE_URL` inválida, sai com código diferente de zero sem servir tráfego | comando (Compose de produção local) + unitário de `migrate.mjs` |
| CA3 | As telas que leem lições, glossário e quiz funcionam na imagem standalone (`/aprender`, `/aprender/glossario`, `/aprender/quiz` respondem 200 depois do login) | `e2e` contra a imagem (smoke) |
| CA4 | `deploy/compose.prod.yml` publica só as portas 80 e 443 do `caddy`; `db` e `web` sem porta publicada fora do perfil `primeiro-acesso`; no perfil, `web` publica só em `127.0.0.1:3000` | comando (`docker compose config`) + teste que lê o YAML |
| CA5 | O `Caddyfile` envia HSTS, `X-Content-Type-Options: nosniff`, `Referrer-Policy` e `X-Frame-Options: DENY` e não registra query string nos logs | comando (`caddy validate`) + leitura do arquivo |
| CA6 | `backup.sh` grava um snapshot cifrado no repositório `restic`, aplica a retenção 7/4/12 e roda `restic check`; falha de `pg_dump` ou do destino sai com código diferente de zero | job `restauracao` no CI |
| CA7 | Teste de restauração: depois de backup, perda do banco e `restore.sh latest`, as contagens das tabelas de domínio e o conteúdo de um fechamento de exemplo são idênticos aos de antes | job `restauracao` no CI |
| CA8 | `restore.sh` sem a opção explícita nunca escreve no banco do app; com ela, pede confirmação digitada | job `restauracao` no CI (tentativa sem a opção não altera o banco) |
| CA9 | Nenhum script imprime `RESTIC_PASSWORD`, `DATABASE_URL`, senhas ou linhas de tabela; a saída tem só ids, tamanhos, nomes de tabela e contagens | job `restauracao` (busca dos segredos de teste na saída) |
| CA10 | O workflow `imagem.yml` publica `ghcr.io/ftenorio99/ankyra` com as tags `<sha-curto>` e `main` em push na `main`, com ações fixadas por SHA e permissões mínimas | leitura do workflow + execução após o merge |
| CA11 | `docs/operations/runbook-producao.md` cobre primeira ida, primeiro acesso pelo túnel, atualização, volta de versão, cópias, restauração e perda do servidor, com as ações de produção marcadas para o Fernando | manual — leitura |
| CA12 | `deploy/.env.production.example` lista todas as variáveis sem valores reais; `.fabrica/producao.txt` existe; nenhum segredo entra no repositório | leitura + `git diff --staged` |
| CA13 | `make lint`, `make test` e `make e2e` verdes | comando |

**Casos adversariais:** acesso direto ao Postgres pela internet (CA4); cadastro de terceiro antes do dono (item 7 e CA4); restauração acidental sobre o banco do app (CA8); vazamento de segredo em log (CA9).

## Fora de escopo

- Agendamento dos jobs de dados (#93).
- Lembretes e avisos (#94).
- Criar a conta no provedor, comprar o domínio, apontar o DNS e criar o destino das cópias: ações do Fernando, descritas no runbook.
- Monitoramento externo e alertas de falha da cópia (pode virar issue depois; o `/api/saude` já mostra o frescor dos dados).
- Mais de uma instância, réplica do banco ou Kubernetes (princípio 6 da arquitetura).

## Desenho técnico

**Arquivos e módulos:**
- `Dockerfile`, `.dockerignore`
- `apps/web/next.config.ts` (`output: "standalone"`), `apps/web/scripts/migrate.mjs` e teste
- `deploy/compose.prod.yml`, `deploy/Caddyfile`, `deploy/.env.production.example`
- `deploy/backup/Dockerfile`, `deploy/backup/backup.sh`, `deploy/backup/restore.sh`, `deploy/backup/crontab`, `deploy/test-restore.sh`
- `.github/workflows/imagem.yml`, `.github/workflows/ci.yml` (job `restauracao`)
- `docs/operations/runbook-producao.md`, `docs/operations/ambiente-local.md`, `docs/arquitetura/visao-geral.md`, `README.md`, `.fabrica/producao.txt`, story 8.1

**Dados:** nenhuma tabela nova. O volume do Postgres de produção é separado do de desenvolvimento.

**Decisões:**
- **Caddy como borda.** HTTPS automático com Let's Encrypt e configuração curta. Alternativa descartada: Nginx com Certbot, mais peças para manter.
- **`restic` para as cópias.** Cifra, deduplica, aplica retenção e aceita S3 compatível, SFTP ou pasta, então o destino fica para o Fernando escolher sem mudar código. Alternativa descartada: `pg_dump` com `gzip` e `rclone`, sem cifra nem retenção prontas.
- **Migração na subida do `web`, com o migrador do `drizzle-orm`.** Uma instância só, então não há corrida entre réplicas; evita levar `drizzle-kit` (dependência de desenvolvimento) para a imagem.
- **Imagem no GHCR.** Já é o GitHub do projeto, sem conta nova. O servidor só baixa a imagem; não compila.
- **Primeira conta pelo túnel SSH.** Fecha a janela em que um estranho poderia criar o único usuário.

## Pendências com o Fernando

- Provedor do servidor (pergunta feita na thread).
- Domínio: se já existe um e qual subdomínio usar.
- Destino das cópias (ex.: Backblaze B2, Cloudflare R2 ou Hetzner Storage Box).

Nenhuma delas muda o código desta spec; entram no `.env.production` e no runbook.
