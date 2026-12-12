# SPEC-92: feat: adiciona a publicação com imagem, Compose de produção, cópias de segurança e runbook

**Issue:** #92 · **PRD:** item 42 do M8 (base) · **Fonte do escopo:** `docs/stories/8.1.publicacao-imagem-compose-e-runbook.story.md` · **Classe:** implementacao-complexa · **Tamanho:** G
**Status:** rascunho · **Atualizada em:** 2026-12-12

## Contexto

Os épicos 1 a 7 estão na `main`, mas o app só roda na máquina de desenvolvimento: não há imagem, não há Compose de produção, não há HTTPS e não há cópia de segurança do banco. Sem produção, os fechamentos mensais (RN-24) ficam num Postgres local sem cópia, e os jobs (#21, #22, #24, #85) não rodam sozinhos. A arquitetura (`docs/arquitetura/visao-geral.md`, ADR 0002) já fixou o formato: Docker Compose com web e Postgres numa instância única, e o critério do épico 8 pede "restauração de cópia de segurança testada".

O Fernando decidiu usar o servidor que já tem (acesso por Tailscale). Ele roda Ubuntu 24.04 em **ARM64**, 2 vCPUs, cerca de 3,7 GB de RAM (folga de ~1,3 GB) e ~9 GB livres de disco, com Docker e Compose e dezenas de outros contêineres. As portas 80 e 443 já são do **Nginx Proxy Manager** (contêiner `npm-app-1`, rede Docker `npm_default`), que serve outros subdomínios do domínio do Fernando com HTTPS. Por isso esta spec não sobe proxy próprio: o Ankyra entra atrás do proxy existente. O subdomínio e o destino das cópias entram só como variáveis de ambiente e no runbook.

## Objetivo

Publicar o Ankyra num servidor com HTTPS, a partir de uma imagem versionada, com o banco copiado todo dia para fora do servidor, cifrado, e com a restauração verificada automaticamente no CI e manualmente no runbook.

## Comportamento esperado

1. **Imagem do app.**
   - `apps/web/next.config.ts` passa a usar `output: "standalone"`, mantendo `outputFileTracingRoot` e `outputFileTracingIncludes` (lições, glossário e quiz continuam no pacote).
   - `Dockerfile` na raiz, em estágios: dependências (`npm ci`), build (`npm run build`) e execução, construída para `linux/arm64` (e `linux/amd64`, para o CI). A versão do Node vem de `.nvmrc` por `ARG NODE_VERSION` (sem repetir o número no Dockerfile). A execução roda como usuário sem privilégio, com `TZ=America/Sao_Paulo`, `NODE_ENV=production` e `HEALTHCHECK` em `GET /api/saude`.
   - A imagem não contém `.env`, código de teste nem `node_modules` de desenvolvimento. `.dockerignore` exclui `.env*` (exceto `.env.example`), `node_modules`, `.next`, `screenshots`, `test-results` e `.git`.
   - `config/metodologia-v1.json` e `config/copom.json` vão na imagem sem alteração.
2. **Migrações na subida.** `apps/web/scripts/migrate.mjs` aplica as migrações de `apps/web/drizzle/` reaproveitando `runMigrations` de `apps/web/src/db/migrate.ts` (migrador do `drizzle-orm`), sem `drizzle-kit` na imagem; a pasta `drizzle/` vai para a imagem. O comando do contêiner roda as migrações e só então inicia o servidor; se a migração falhar, o contêiner sai com código diferente de zero e não serve tráfego.
3. **Publicação da imagem.** Novo workflow `.github/workflows/imagem.yml`: em push na `main` (depois do CI verde) e em tag `v*`, constrói a imagem multiarquitetura (`linux/arm64` e `linux/amd64`, com `docker buildx` e QEMU) e publica no GitHub Container Registry como `ghcr.io/ftenorio99/ankyra:<sha-curto>`, `:main` e, nas tags, `:<tag>`. Ações fixadas por SHA, como em `ci.yml`. Permissão mínima (`packages: write`, `contents: read`).
4. **Compose de produção.** `deploy/compose.prod.yml`, projeto `ankyra`, separado dos demais contêineres do servidor, com três serviços:
   - `db`: `postgres:18-alpine`, só na rede interna `ankyra_internal`, sem porta publicada, volume nomeado, `healthcheck` com `pg_isready`, limite de memória de 384 MB.
   - `web`: a imagem do GHCR (tag em `ANKYRA_IMAGE_TAG`), `env_file: .env.production`, sem porta publicada no host; nas redes `ankyra_internal` e `npm_default` (externa, a do Nginx Proxy Manager), com o nome de contêiner fixo `ankyra-web`; depende de `db` saudável; limite de memória de 512 MB.
   - `backup`: descrito no item 5, só na rede interna, limite de memória de 256 MB.
   - Todos com `restart: unless-stopped` e limite de logs (`json-file`, `max-size` e `max-file`).
   - **Cabeçalhos de segurança no app**, para não depender do proxy: `next.config.ts` envia HSTS, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin` e `X-Frame-Options: DENY` em todas as rotas.
   - **Proxy:** o runbook descreve o host no Nginx Proxy Manager (subdomínio em `ANKYRA_DOMAIN` → `http://ankyra-web:3000`, certificado Let's Encrypt, "Force SSL", HTTP/2) e uma *custom location* que nega `/api/jobs/` vindo de fora. Criar o host e o DNS é ação do Fernando.
5. **Cópias de segurança.**
   - `deploy/backup/` com uma imagem pequena (Postgres 18 cliente + `restic` + `supercronic`) e o script `backup.sh`: `pg_dump --format=custom` do banco, enviado por `restic backup --stdin` para o repositório em `RESTIC_REPOSITORY` (qualquer destino que o `restic` aceite: S3 compatível, SFTP ou pasta local). O `restic` cifra a cópia com `RESTIC_PASSWORD`.
   - Agenda diária às 03:00 de `America/Sao_Paulo`, pelo `supercronic` dentro do serviço `backup`. Retenção: 7 diárias, 4 semanais e 12 mensais (`restic forget --prune`). Depois de cada cópia, `restic check` sem ler todos os dados.
   - `restore.sh <snapshot|latest> [banco-destino]`: restaura num banco **separado** (padrão `ankyra_restore_check`), nunca sobre o banco do app sem a opção explícita `--sobre-o-banco-do-app` e confirmação digitada. Ao final, compara a contagem de linhas das tabelas de domínio (todas as tabelas de `apps/web/src/db/schema.ts`, como `positions`, `month_closes`, `selic_target` e `connections`) com o banco de origem e imprime o resultado.
   - Os scripts não imprimem senhas, `DATABASE_URL` nem dados das tabelas; só nomes de tabela, contagens, ids de snapshot e tamanhos.
6. **Teste de restauração no CI.** Novo job `restauracao` em `ci.yml` (ou script `deploy/test-restore.sh` chamado por ele): sobe `db` e `backup` do Compose de produção com um repositório `restic` em pasta local, aplica as migrações, grava dados de exemplo (usuário, posições e um fechamento), roda `backup.sh`, apaga o banco, roda `restore.sh latest` e confere que as contagens e um fechamento específico voltaram idênticos.
7. **Primeiro acesso seguro.** Como o primeiro cadastro cria o único usuário (ADR 0009), o runbook manda criar a conta antes de abrir o site: na primeira subida, o host no Nginx Proxy Manager ainda não existe e o acesso é por túnel SSH pela Tailscale (`ssh -L 3000:127.0.0.1:3010 root@n8n`). O arquivo `deploy/compose.primeiro-acesso.yml`, usado só nessa subida, publica `web` apenas em `127.0.0.1:3010` (a 3000 do host já está ocupada). Só depois de criar a conta o host do proxy é criado.
8. **Runbook.** `docs/operations/runbook-producao.md`, em português, com:
   - Requisitos (Docker e Compose, arquitetura ARM64 ou AMD64, ~1 GB de RAM livre e ~3 GB de disco) e o que o Fernando precisa ter: o servidor, o registro DNS do subdomínio, o host no Nginx Proxy Manager e o destino das cópias.
   - Primeira ida para produção, passo a passo: conferir memória e disco livres (e `docker image prune` se o Fernando quiser), login no GHCR, `.env.production` a partir de `deploy/.env.production.example`, geração de segredos, primeira subida com o perfil `primeiro-acesso`, criação da conta pelo túnel, criação do host no Nginx Proxy Manager, verificação de `/api/saude`, configuração da URL do webhook da Pluggy (`https://<domínio>/api/open-finance/webhook`) e troca de `PLUGGY_ENVIRONMENT` só quando o Fernando decidir.
   - Atualização (trocar `ANKYRA_IMAGE_TAG`, `docker compose pull` e `up -d`) e volta para a versão anterior.
   - Cópias: como listar snapshots, restaurar no banco de verificação, restaurar de verdade e o teste de restauração manual mensal (junto da rotina mensal).
   - O que fazer se o servidor for perdido: novo servidor, mesmo runbook, restaurar o último snapshot.
   - Todas as ações que tocam em produção ficam marcadas como ação do Fernando (`acao-externa`): o agente não as executa.
9. **Exemplo de ambiente e lista de produção.**
   - `deploy/.env.production.example` com todas as variáveis (sem valores reais): as de `.env.example`, mais `ANKYRA_DOMAIN`, `NPM_NETWORK` (padrão `npm_default`), `ANKYRA_IMAGE_TAG`, `RESTIC_REPOSITORY`, `RESTIC_PASSWORD` e as credenciais do destino (`AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY` ou equivalentes).
   - `.fabrica/producao.txt` criado com os literais de produção (nomes das variáveis de segredo e `ankyra.blackboxinovacao.com.br`), como o `CLAUDE.md` já prevê.
10. **Documentação.** `README.md` ganha a seção "Produção" apontando para o runbook; `docs/arquitetura/visao-geral.md` atualiza a linha "Execução"; `docs/operations/ambiente-local.md` remove o comentário "o app web entra na issue do deploy" do `docker-compose.yml` de desenvolvimento; a story 8.1 recebe checklist, arquivos e evidências.

## Telas

Nenhuma tela nova ou alterada.

## Critérios de aceite

| ID | Critério | Verificação |
|---|---|---|
| CA1 | `docker buildx build --platform linux/arm64,linux/amd64 .` gera a imagem com Node da versão de `.nvmrc`, roda como usuário sem privilégio e não contém `.env`, `.git` nem arquivos de teste | comando (`docker build`, `docker run --rm <img> id -u` diferente de 0, inspeção de arquivos) |
| CA2 | O contêiner `web` aplica as migrações e serve `GET /api/saude` com 200; com `DATABASE_URL` inválida, sai com código diferente de zero sem servir tráfego | comando (Compose de produção local) + unitário de `migrate.mjs` |
| CA3 | As telas que leem lições, glossário e quiz funcionam na imagem standalone (`/aprender`, `/aprender/glossario`, `/aprender/quiz` respondem 200 depois do login) | `e2e` contra a imagem (smoke) |
| CA4 | `deploy/compose.prod.yml` não publica nenhuma porta no host; `db` e `backup` só na rede interna; `web` nas redes interna e `npm_default` (externa); todos com limite de memória; `compose.primeiro-acesso.yml` publica `web` só em `127.0.0.1:3010` | comando (`docker compose config`) + teste que lê o YAML |
| CA5 | Toda resposta do app traz HSTS, `X-Content-Type-Options: nosniff`, `Referrer-Policy` e `X-Frame-Options: DENY` | unitário de `next.config.ts` + `e2e` (cabeçalhos de `/entrar`) |
| CA6 | `backup.sh` grava um snapshot cifrado no repositório `restic`, aplica a retenção 7/4/12 e roda `restic check`; falha de `pg_dump` ou do destino sai com código diferente de zero | job `restauracao` no CI |
| CA7 | Teste de restauração: depois de backup, perda do banco e `restore.sh latest`, as contagens das tabelas de domínio e o conteúdo de um fechamento de exemplo são idênticos aos de antes | job `restauracao` no CI |
| CA8 | `restore.sh` sem a opção explícita nunca escreve no banco do app; com ela, pede confirmação digitada | job `restauracao` no CI (tentativa sem a opção não altera o banco) |
| CA9 | Nenhum script imprime `RESTIC_PASSWORD`, `DATABASE_URL`, senhas ou linhas de tabela; a saída tem só ids, tamanhos, nomes de tabela e contagens | job `restauracao` (busca dos segredos de teste na saída) |
| CA10 | O workflow `imagem.yml` publica `ghcr.io/ftenorio99/ankyra` com as tags `<sha-curto>` e `main` em push na `main`, com ações fixadas por SHA e permissões mínimas | leitura do workflow + execução após o merge |
| CA11 | `docs/operations/runbook-producao.md` cobre primeira ida, primeiro acesso pelo túnel, host no Nginx Proxy Manager com bloqueio de `/api/jobs/`, atualização, volta de versão, cópias, restauração e perda do servidor, com as ações de produção marcadas para o Fernando | manual — leitura |
| CA12 | `deploy/.env.production.example` lista todas as variáveis sem valores reais; `.fabrica/producao.txt` existe; nenhum segredo entra no repositório | leitura + `git diff --staged` |
| CA13 | `make lint`, `make test` e `make e2e` verdes | comando |

**Casos adversariais:** acesso direto ao Postgres pela internet (CA4); cadastro de terceiro antes do dono (item 7 e CA4); falta de memória no servidor compartilhado (limites do CA4); restauração acidental sobre o banco do app (CA8); vazamento de segredo em log (CA9).

## Fora de escopo

- Agendamento dos jobs de dados (#93).
- Lembretes e avisos (#94).
- Criar o registro DNS, o host no Nginx Proxy Manager e o destino das cópias: ações do Fernando, descritas no runbook.
- Mexer nos outros contêineres do servidor ou no Nginx Proxy Manager além do host do Ankyra.
- Monitoramento externo e alertas de falha da cópia (pode virar issue depois; o `/api/saude` já mostra o frescor dos dados).
- Mais de uma instância, réplica do banco ou Kubernetes (princípio 6 da arquitetura).

## Desenho técnico

**Arquivos e módulos:**
- `Dockerfile`, `.dockerignore`
- `apps/web/next.config.ts` (`output: "standalone"`), `apps/web/scripts/migrate.mjs` e teste
- `deploy/compose.prod.yml`, `deploy/compose.primeiro-acesso.yml`, `deploy/.env.production.example`
- `deploy/backup/Dockerfile`, `deploy/backup/backup.sh`, `deploy/backup/restore.sh`, `deploy/backup/crontab`, `deploy/test-restore.sh`
- `.github/workflows/imagem.yml`, `.github/workflows/ci.yml` (job `restauracao`)
- `docs/operations/runbook-producao.md`, `docs/operations/ambiente-local.md`, `docs/arquitetura/visao-geral.md`, `README.md`, `.fabrica/producao.txt`, story 8.1

**Dados:** nenhuma tabela nova. O volume do Postgres de produção é separado do de desenvolvimento.

**Decisões:**
- **Atrás do Nginx Proxy Manager existente.** O servidor já usa as portas 80 e 443 para outros apps com HTTPS; o Ankyra entra na rede `npm_default` sem publicar porta. Alternativa descartada: Caddy próprio, que brigaria pelas mesmas portas.
- **Cabeçalhos de segurança no Next.js.** Valem com qualquer proxy e são testáveis no repositório (RNF-04).
- **Imagem multiarquitetura construída no CI.** O servidor é ARM64 e tem pouca memória livre; compilar o Next.js nele competiria com os outros apps.
- **`restic` para as cópias.** Cifra, deduplica, aplica retenção e aceita S3 compatível, SFTP ou pasta, então o destino fica para o Fernando escolher sem mudar código. Alternativa descartada: `pg_dump` com `gzip` e `rclone`, sem cifra nem retenção prontas.
- **Migração na subida do `web`, com o migrador do `drizzle-orm`.** Uma instância só, então não há corrida entre réplicas; evita levar `drizzle-kit` (dependência de desenvolvimento) para a imagem.
- **Imagem no GHCR.** Já é o GitHub do projeto, sem conta nova. O servidor só baixa a imagem; não compila.
- **Primeira conta pelo túnel SSH pela Tailscale.** Fecha a janela em que um estranho poderia criar o único usuário.

## Pendências com o Fernando

- Servidor: decidido, o servidor `n8n` do Fernando (ARM64, atrás do Nginx Proxy Manager).
- Subdomínio: decidido, `ankyra.blackboxinovacao.com.br`, público atrás do Nginx Proxy Manager (o registro DNS e o host no proxy são ações do Fernando).
- Destino das cópias: recomendado o Cloudflare R2, que o Fernando já usa para outro app, com bucket e credencial só do Ankyra (o `restic` usa o endpoint S3 do R2). A confirmar pelo Fernando; não muda código.

Nenhuma delas muda o código desta spec; entram no `.env.production` e no runbook.

## Ajustes na implementação

Registrados depois da aprovação, sem mudar o comportamento pedido:

- **Agendador das cópias:** o `crond` do BusyBox da própria imagem `postgres:18-alpine`, em vez do `supercronic`. A base já tem `pg_dump` 18 e os dados de fuso, compartilha camadas com o `db` no servidor e evita baixar binários de fora; o `restic` vem da imagem oficial `restic/restic:0.20.0`. Como o `crond` não repassa o ambiente, o `entrypoint.sh` grava as variáveis num arquivo só do root (`/run/backup.env`). O arquivo da agenda é `deploy/backup/crontab`.
- **Imagem das cópias publicada:** o workflow `imagem.yml` também publica `ghcr.io/ftenorio99/ankyra-backup`, para o servidor não construir nada.
- **Arquivo de ambiente:** no servidor, o arquivo se chama `.env` (ao lado do `compose.prod.yml`), para o Compose ler as variáveis sem opção extra. O modelo continua em `deploy/.env.production.example`.
- **Primeiro acesso:** além do app em `127.0.0.1:3010`, o `compose.primeiro-acesso.yml` publica o banco em `127.0.0.1:5433`, para rodar a carga histórica (`npm run dados:semente`) pelo túnel, já que a imagem não leva `tsx`.
- **Bloqueio de `/api/jobs/`** no Nginx Proxy Manager responde 403 (`deny all`).
- **Teste do Compose e da restauração:** `deploy/test-restore.sh`, chamado pelo job `producao` do `ci.yml`, cobre CA2, CA4 e CA6 a CA9 e o disparo real do agendador (SPEC-93 CA7).
