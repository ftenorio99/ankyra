# SPEC-134: ci: publica a produção pelo padrão do stoa, com postgres 19

**Issue:** #134 · **PRD:** — (operação; RNF-04 apoia o `environment` explícito por serviço) · **Fonte do escopo:** — (corpo da issue) · **Classe:** implementacao-complexa · **Tamanho:** G
**Status:** rascunho · **Atualizada em:** 2026-12-15

## Contexto
O servidor dos apps tem um padrão único de publicação, o `stoa` (repositório `ftenorio99/stoa`, ADRs 0001 a 0003). Nele, o `app-publish <app>-<ambiente> install|deploy|rollback|version`, rodado da máquina do usuário, gera as imagens com `make release-images`, envia-as por SSH e chama o `app-deploy` no servidor. O `app-deploy` faz o dump do banco, roda o migrador, testa um candidato ao lado da versão no ar e troca os serviços, com volta automática se o healthcheck falhar. O skopia, o opsonia, o kairo e o kineo já publicam assim.

O Ankyra ainda publica pelo GHCR (workflow "Imagem"), com a versão no `.env` (`ANKYRA_IMAGE_TAG`), `pull`/`up` manuais e cópias por um container `restic` (SPEC-92 e SPEC-93). Em 2026-12-15, o usuário decidiu:
- gerar as imagens na própria máquina;
- subir o banco para o Postgres 19 num volume novo;
- levar o backup ao padrão do servidor, com o `backup-bancos.sh` e o `offsite-backup`.

A troca em produção é do usuário, por um runbook.

## Objetivo
O repositório passa a ter a pilha de produção no padrão do `stoa` (`deploy/prod/`, `make release-images`), testada de pé no CI. O caminho antigo (GHCR, `ANKYRA_IMAGE_TAG`, restic) deixa de existir, e um runbook leva o usuário pela troca, da pilha atual em `/opt/ankyra` (Postgres 18) para `/opt/ankyra-prod` (Postgres 19).

## Comportamento esperado

**Publicação (depois da troca, feita pelo usuário):**

| Situação | O que acontece |
|---|---|
| `app-publish ankyra-prod deploy` com a `main` | `make release-images TAG=<12 hex>` gera `ankyra:<tag>` para `linux/arm64`. O `app-deploy` sobe o `db` sem recriá-lo, faz o dump e roda o `migrate`, que aplica as migrações e termina com 0. Depois sobe o `web-candidate`, que precisa ficar saudável em até `HEALTH_TIMEOUT` s, e troca `web` e `scheduler` |
| Migração falha | O `migrate` termina com código diferente de 0, o deploy para e a versão no ar continua |
| Candidato não fica saudável (ex.: não alcança o banco) | O `/api/saude` dá 503, o healthcheck falha, o deploy para e a versão no ar continua |
| `make release-images` com `TAG` fora de `^[0-9a-f]{12}$` (vazia, 7 caracteres, maiúsculas) | Falha com mensagem antes de chamar o `docker` |
| O `web` sobe | Só o servidor roda, sem migrar. Quem migra é o `migrate` |
| O `web-candidate` sobe | Fica só na rede `internal`, recebe `APP_CANDIDATE=1` e não recebe as variáveis do Telegram. O `scheduler` só chama `http://web:3000`, e os webhooks só chegam pelo NPM ao `ankyra-prod-web`, então o candidato não recebe jobs nem webhooks e não envia mensagens |
| O laço do `scheduler` para (processo travado) | O arquivo de batimento envelhece e o container fica `unhealthy` |

**Pilha (`deploy/prod/compose.yaml`):**

| Serviço | Imagem | Redes | Perfil | Observações |
|---|---|---|---|---|
| `db` | `postgres:19.0-alpine` | `internal` | — | `container_name: ${COMPOSE_PROJECT_NAME}-db` (em produção, `ankyra-prod-db`), o mesmo `command` enxuto de hoje, volume `db-data:/var/lib/postgresql` |
| `web` | `ankyra:${APP_TAG}` | `internal`, `egress`, `proxy` | — | `container_name: ${COMPOSE_PROJECT_NAME}-web` (em produção, `ankyra-prod-web`), `command: ["node", "apps/web/server.js"]` |
| `scheduler` | `ankyra:${APP_TAG}` | `internal` | — | `command` do agendador e healthcheck pelo arquivo de batimento, no caminho fixo `/tmp/ankyra-scheduler-heartbeat` |
| `migrate` | `ankyra:${APP_TAG}` | `internal` | `deploy` | `command: ["node", "apps/web/scripts/migrate.mjs"]`, `restart: "no"`, healthcheck desligado (roda e termina) |
| `web-candidate` | `ankyra:${APP_TAG}` | `internal` | `deploy` | Mesmo healthcheck do `web`, com `APP_CANDIDATE: "1"` |

**Variáveis por serviço** (nenhum usa `env_file`):

| Serviço | Variáveis |
|---|---|
| `db` | `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB`, `TZ` |
| `web` | `DATABASE_URL` (montada como hoje), `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL` (`https://${ANKYRA_DOMAIN}`), `JOBS_SECRET`, `PLUGGY_CLIENT_ID`, `PLUGGY_CLIENT_SECRET`, `PLUGGY_WEBHOOK_SECRET`, `PLUGGY_ENVIRONMENT`, `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`, `TZ`, `NODE_OPTIONS` |
| `web-candidate` | As do `web`, menos `TELEGRAM_BOT_TOKEN` e `TELEGRAM_CHAT_ID`, mais `APP_CANDIDATE: "1"` |
| `migrate` | `DATABASE_URL`, `TZ` |
| `scheduler` | `JOBS_SECRET`, `JOBS_BASE_URL` (`http://web:3000`), `TZ`, `NODE_OPTIONS` |

São obrigatórias (`:?`) as variáveis `POSTGRES_*`, `BETTER_AUTH_SECRET`, `JOBS_SECRET` e `ANKYRA_DOMAIN`. As do Pluggy e do Telegram ficam opcionais (`:-`), como hoje, em que o app as recebe se estiverem no `.env` e funciona sem elas.

## Telas
nenhuma (Interface: não)

## Critérios de aceite
| ID | Critério | Verificação |
|---|---|---|
| CA1 | `docker compose -f deploy/prod/compose.yaml config` falha sem `COMPOSE_PROJECT_NAME` e falha sem `APP_TAG`. Com os dois, o projeto tem o nome dado, e todas as imagens próprias são `ankyra:<APP_TAG>` | CI — teste estático em `tests/deploy/prod-stack.sh` |
| CA2 | Toda imagem de terceiros tem versão exata (`postgres:19.0-alpine`, com `MAJOR.MINOR`); nenhum serviço publica porta; todo serviço tem `mem_limit` igual ao `memswap_limit`, `oom_score_adj: 500`, `security_opt: [no-new-privileges:true]` e log `json-file` com `max-size` e `max-file`; todo serviço, menos o `migrate`, tem healthcheck ligado | CI — teste estático |
| CA3 | Redes: `db`, `scheduler`, `migrate` e `web-candidate` só na `internal`, que tem `internal: true`; `web` em `internal`, `egress` e `proxy`; só o `web` na `proxy` (externa, nome de `NPM_NETWORK`, padrão `npm_default`) | CI — teste estático |
| CA4 | `migrate` e `web-candidate` estão no perfil `deploy`, e os demais serviços não têm perfil. O `container_name` do `db` é `<projeto>-db` e o do `web` é `<projeto>-web`. A soma dos `mem_limit` de `db`, `web` e `scheduler` fica em até 850 MB | CI — teste estático |
| CA5 | Nenhum serviço tem `env_file`. Cada serviço recebe exatamente as variáveis da tabela "Variáveis por serviço": o `web` não recebe nenhuma variável `RESTIC_*` nem `AWS_*`, e o `web-candidate` tem `APP_CANDIDATE=1` e nenhuma `TELEGRAM_*` | CI — teste estático |
| CA6 | `deploy/prod/app.conf` tem só linhas `NOME=valor` ou comentários, com `IMAGES=ankyra`, `DB_SERVICE=db`, `MIGRATE_SERVICE=migrate`, `SERVICES=web scheduler`, `CANDIDATES=web-candidate`, `MIN_DEPLOY_MIB=416` e `HEALTH_TIMEOUT=60`. Todo serviço citado existe no compose | CI — teste estático |
| CA7 | `deploy/prod/env.example` lista todas as variáveis que o compose lê do `.env`, sem valor, e nenhuma `ANKYRA_IMAGE_TAG`, `RESTIC_*` ou `AWS_*` | CI — teste estático |
| CA8 | Com a pilha de pé no CI, num projeto de teste (`ankyra-test`), na ordem do `app-deploy`: o `web` sobe sobre um banco vazio com `up -d --no-deps web`, **sem `--wait`**, porque sem as tabelas ele fica `unhealthy` de propósito. Depois de 20 s com o container em execução, o esquema `drizzle` não existe; o `migrate` (`run --rm -T --no-deps`) termina com 0 e deixa em `drizzle.__drizzle_migrations` tantas linhas quantas entradas há em `apps/web/drizzle/meta/_journal.json` | CI — teste de pilha em `tests/deploy/prod-stack.sh` |
| CA9 | Com a pilha de pé no CI: o `web-candidate` (`up -d --wait --no-deps`) fica `healthy`. Conferido com `docker inspect` no container de pé, ele tem `APP_CANDIDATE=1` no ambiente e está só na rede `ankyra-test_internal` | CI — teste de pilha |
| CA10 | Com o `db` parado, `web` e `web-candidate` ficam `unhealthy` em até 90 s. Com o `db` de volta, os dois voltam a `healthy` em até 90 s | CI — teste de pilha |
| CA11 | Com o `web` de pé, `up -d --wait --no-deps web scheduler` deixa o `scheduler` `healthy`. Com o batimento mais velho que 2 min (`touch -d` no passado em `/tmp/ankyra-scheduler-heartbeat`), o healthcheck do `scheduler` falha. O caminho é o mesmo no código e no healthcheck, sem variável de ambiente | CI — teste de pilha; unitário em `apps/web/scripts/scheduler.test.ts` para a gravação do batimento a cada volta do laço |
| CA12 | Nenhuma senha, segredo ou chave de teste aparece na saída do teste nem nos logs dos containers | CI — teste de pilha |
| CA13 | `make release-images TAG=<12 hex>` gera `ankyra:<tag>` com `Architecture` igual a `arm64`, usuário diferente de root e sem `.env` nem `.git` dentro da imagem | manual — `docker image inspect` e `docker run` na máquina do implementador, com a saída colada na story/PR; o CI confere usuário e conteúdo na imagem `amd64` (`PLATFORM=linux/amd64`) |
| CA14 | `make release-images` com `TAG` vazia, `872e381`, `ABCDEF123456` ou `872e381zzzzz` termina com código diferente de 0 e mensagem, sem chamar o `docker` | CI — passo do job `producao` (com `docker` fora do `PATH` no teste da tag inválida) |
| CA15 | Saíram `.github/workflows/imagem.yml`, `deploy/compose.prod.yml`, `deploy/compose.primeiro-acesso.yml`, `deploy/backup/`, `deploy/test-restore.sh` e `deploy/.env.production.example`. O job `producao` do CI roda o teste novo no lugar do `test-restore.sh`, e os jobs `qualidade` e `producao` mantêm os nomes | manual — leitura do diff e do `ci.yml` |
| CA16 | `git grep -n -i -E "ghcr|ANKYRA_IMAGE_TAG|restic"` não acha nada fora de `docs/` e `specs/`. Dentro de `docs/`, o caminho antigo só aparece no ADR novo, no runbook e na nota histórica das stories 8.1 e 8.2 | CI — passo do job `producao` (para fora de `docs/` e `specs/`); manual para `docs/` |
| CA17 | `.fabrica/producao.txt` perdeu as linhas do host do R2, de `RESTIC_PASSWORD` e de `AWS_SECRET_ACCESS_KEY`, e as outras linhas ficaram iguais | manual — `git diff` do arquivo |
| CA18 | O ADR `docs/adr/0013-publicacao-pelo-stoa.md` registra a troca da publicação (SPEC-93) e do backup (SPEC-92) pelo padrão do `stoa` e do servidor, com as decisões desta spec | manual — leitura |
| CA19 | `docs/operations/runbook-producao.md` foi reescrito para o `app-publish`, com o runbook da troca em caixas que o usuário roda uma por vez, todos os passos da seção "Passos de produção" e nenhum valor de segredo (só marcadores como `<usuário>`) | manual — leitura, conferindo item a item |
| CA20 | `make lint` e `make test` verdes; o job `producao` verde no CI | CI |

## Fora de escopo
- A troca em produção, que é do usuário, pelo runbook. Nenhuma etapa de agente fala com o servidor.
- Apagar os pacotes do GHCR, o bucket do restic, a pilha antiga, `/opt/ankyra` e o volume `ankyra_db-data`. Isso fica para depois de 30 dias, com aprovação do usuário, e o runbook só registra o prazo.
- Mudar o `stoa`, o `backup-bancos.sh` ou o `offsite-backup`.
- Código no app que leia `APP_CANDIDATE` (ver Decisões).
- Ensaio local completo da troca (decisão A7 do plano). O runbook traz um ensaio opcional da restauração 18 → 19 com um banco de teste.

## Desenho técnico
**Arquivos e módulos:**

| Arquivo | Ação |
|---|---|
| `deploy/prod/compose.yaml` | novo; substitui `deploy/compose.prod.yml` (removido) |
| `deploy/prod/app.conf` | novo |
| `deploy/prod/env.example` | novo; substitui `deploy/.env.production.example` (removido). Variáveis: `ANKYRA_DOMAIN`, `NPM_NETWORK`, `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB`, `BETTER_AUTH_SECRET`, `JOBS_SECRET`, `PLUGGY_CLIENT_ID`, `PLUGGY_CLIENT_SECRET`, `PLUGGY_WEBHOOK_SECRET`, `PLUGGY_ENVIRONMENT`, `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID` |
| `tests/deploy/prod-stack.sh` | novo; substitui `deploy/test-restore.sh` (removido). Teste estático e teste da pilha de pé. Recebe a imagem já construída. Fica fora de `deploy/prod/`, porque o `app-publish install` só envia `compose.yaml`, `app.conf` e `env.example` |
| `Makefile` | novos alvos: `release-images` (`TAG` obrigatória e validada; `PLATFORM ?= linux/arm64`; `docker buildx build --platform $(PLATFORM) --build-arg NODE_VERSION=$(cat .nvmrc) --tag ankyra:$(TAG) --load .`) e `deploy-test` (gera a imagem local e roda `tests/deploy/prod-stack.sh`; fica fora do `make test`, porque precisa de Docker) |
| `Dockerfile` | `CMD` passa a ser só `node apps/web/server.js`; o `HEALTHCHECK` da imagem fica; os comentários deixam de citar o CI e o `amd64` como destino |
| `apps/web/scripts/scheduler.mjs` | grava o arquivo de batimento, no caminho fixo `/tmp/ankyra-scheduler-heartbeat` (constante exportada, sem variável de ambiente), no início e a cada volta do laço; a falha ao gravar vai para o log, sem derrubar o laço |
| `apps/web/scripts/scheduler.test.ts` | teste da gravação do batimento |
| `.github/workflows/ci.yml` | job `producao`: constrói a imagem por `make release-images TAG=<12 hex do commit> PLATFORM=linux/amd64`, confere usuário e conteúdo, testa a tag inválida, roda `tests/deploy/prod-stack.sh` e o `git grep` do CA16 |
| `.github/workflows/imagem.yml` | removido |
| `deploy/compose.primeiro-acesso.yml`, `deploy/backup/` | removidos |
| `.gitignore` | sai a exceção `!deploy/.env.production.example` |
| `docker-compose.yml` | o comentário da linha 1 aponta para `deploy/prod/compose.yaml` |
| `.fabrica/producao.txt` | saem as linhas 3, 7 e 8 (host do R2, `RESTIC_PASSWORD`, `AWS_SECRET_ACCESS_KEY`) |
| `docs/adr/0013-publicacao-pelo-stoa.md` | novo |
| `docs/operations/runbook-producao.md` | reescrito |
| `README.md` | a linha 34 troca o caminho antigo pelo `app-publish` e pelo runbook |
| `docs/stories/8.1.publicacao-imagem-compose-e-runbook.story.md`, `docs/stories/8.2.agendamento-dos-jobs-no-servidor.story.md` | nota no topo dizendo que a publicação e o backup foram substituídos pelo ADR 0013 (o resto fica como registro histórico) |
| `CLAUDE.md`, `AGENTS.md` | nada a mudar: nenhum dos dois cita a publicação |
| `specs/SPEC-92.md`, `specs/SPEC-93.md`, `specs/SPEC-94.md` | ficam como estão (histórico) |

**Dados:** nenhuma migração nova. O banco muda de versão (18 → 19) por dump e restauração, só no runbook.

**Interfaces:**
- `make release-images TAG=<12 hex> [PLATFORM=linux/arm64]` → imagem local `ankyra:<TAG>`.
- `make deploy-test` → roda `tests/deploy/prod-stack.sh` com uma imagem local.
- `tests/deploy/prod-stack.sh <imagem>` → código 0 e `OK` no fim, ou `FALHOU: <regra>` e código 1. Usa o projeto `ankyra-test` e uma rede de proxy própria, e apaga tudo ao sair (`trap`).
- Healthcheck do `scheduler`: `find /tmp/ankyra-scheduler-heartbeat -mmin -2 | grep -q .`, com o mesmo caminho literal da constante do `scheduler.mjs`. O teste estático confere que os dois coincidem.
- Healthcheck do `web` e do `web-candidate`: `wget -q -O /dev/null http://127.0.0.1:3000/api/saude`, com `interval: 5s`, `timeout: 5s`, `retries: 12` e `start_period: 10s`.

**Decisões:**
- **Migrações só no `migrate`, inclusive no `CMD` da imagem** (recomendação da triagem). Sem migração no início do container, o candidato e o `rollback` não migram fora da ordem do `app-deploy`, e quem subir a imagem sem `command` também não migra. Alternativa descartada: mudar só o `command` do `web` no compose, que deixaria a imagem migrando por padrão.
- **Candidato isolado pela rede, sem código no app** (recomendação da triagem). Jobs só chegam pelo `scheduler` a `http://web:3000`, webhooks só pelo NPM na rede `proxy`, e o Telegram só envia a partir de jobs (`api/jobs/lembretes`). O candidato também fica sem as variáveis do Telegram. Alternativa descartada: um desvio no app quando `APP_CANDIDATE=1`, mais código para um caso que a rede já impede.
- **Healthcheck do `scheduler` por arquivo de batimento** (recomendação da triagem). O agendador não abre porta, e o batimento prova que o laço está vivo. Alternativa descartada: testar o `/api/saude` do `web`, que mediria o `web`, não o agendador.
- **Caminho do batimento fixo** (`/tmp/ankyra-scheduler-heartbeat`, ajuste do usuário). Igual no código e no healthcheck, e sem variável, para não existir um caso em que o healthcheck procure um caminho vazio. Alternativa descartada: `SCHEDULER_HEARTBEAT_FILE`, que ficaria fora da tabela de variáveis do CA5 e, ausente, deixaria o `scheduler` sempre `unhealthy`.
- **A versão `872e381` não grava o batimento.** Por isso, na troca, o `scheduler` só sobe no primeiro deploy pelo `stoa`, e o `previous=872e381` não serve para `rollback` (ajuste do usuário). Alternativa descartada: uma versão intermediária com o batimento publicada pelo caminho antigo, mais um deploy no GHCR que está saindo.
- **Healthcheck do `web` declarado no compose** (recomendação da triagem), para o teste estático enxergar a regra e o tempo bater com o `HEALTH_TIMEOUT=60` (12 × 5 s). Alternativa descartada: herdar o `HEALTHCHECK` da imagem (`interval` de 30 s, lento demais para o `--wait-timeout 60`).
- **Teste da pilha no job `producao`, no lugar do `test-restore.sh`** (recomendação da triagem). Hoje a `main` não tem checks obrigatórios, mas os nomes dos jobs ficam. Alternativa descartada: um job novo.
- **`postgres:19.0-alpine`** (recomendação da triagem). Conferido no Docker Hub em 2026-12-15: `19.0-alpine` é a tag mais nova da série 19, a mesma do kineo e do modelo do `stoa`. Alternativa descartada: `19-alpine`, que não é versão exata.
- **Rede `internal` com `internal: true` e rede `egress` só para o `web`**, como no modelo do `stoa` (`exemplo/compose.yaml`). O `web` precisa de saída para o BCB, o Pluggy e o Telegram, e o banco, o migrador, o candidato e o agendador não precisam. Alternativa descartada: manter a `internal` de hoje, com saída para a internet, mais aberta sem necessidade.
- **`container_name` a partir do projeto** (`${COMPOSE_PROJECT_NAME}-db` e `-web`), como no kineo. Em produção os nomes são `ankyra-prod-db` e `ankyra-prod-web`, e o projeto de teste do CI não colide com eles. Alternativa descartada: nomes fixos no arquivo, que fariam o teste colidir com uma pilha local.
- **Nome da imagem `ankyra`** (`IMAGES=ankyra`), uma só para `web`, `scheduler`, `migrate` e `web-candidate`. Alternativa descartada: imagens separadas, sem ganho, já que o código é o mesmo.
- **Teste em shell com `jq`, em `tests/deploy/`**, como o `test-restore.sh` de hoje. Alternativa descartada: vitest como no kineo, que traria uma configuração nova ao projeto para o mesmo resultado.
- **`MIN_DEPLOY_MIB=416`**: o maior consumidor do deploy é o `web-candidate` (320 MiB), e o `migrate` (128 MiB) roda e termina antes dele, então sobram 96 MiB de folga. É o mesmo valor do modelo do `stoa`. Alternativa descartada: somar candidato e migrador (448), que não rodam juntos.
- **Stories 8.1 e 8.2 com nota no topo**, sem reescrever o texto. As stories registram o que foi entregue e quando, e a nota aponta para o ADR 0013. Alternativa descartada: reescrever as stories, o que apagaria o histórico.
- **Variáveis do Pluggy e do Telegram opcionais** (`:-`), como no `.env` de hoje. O app já trata a ausência (`telegram.ts` desliga o canal). Alternativa descartada: torná-las obrigatórias, o que impediria uma pilha de teste sem esses serviços.

**Fontes da documentação:**
- Docker Compose — Context7 `/websites/docker_compose` (redes `internal: true`, healthcheck com `start_period` e `retries`).
- `stoa` (`ftenorio99/stoa`, `origin/main`) — `exemplo/compose.yaml`, `exemplo/app.conf`, `bin/app-deploy` (ordem do deploy, tag de 12 hex no `deploy` e de 7 a 40 no `adopt`) e `bin/app-publish` (envia só `compose.yaml`, `app.conf` e `env.example`).
- kineo (`origin/main`) — `deploy/prod/compose.yaml`, `deploy/prod/app.conf`, alvo `release-images` do `Makefile`.
- Postgres — Docker Hub, tags `19-alpine` e `19.0-alpine`, consultadas em 2026-12-15.

**ADR:** `docs/adr/0013-publicacao-pelo-stoa.md`

## Testes
- `tests/deploy/prod-stack.sh` (CA1 a CA12): primeiro a parte estática, com `docker compose config --format json` (com e sem `--profile deploy`) e `jq` sobre o compose, o `app.conf` e o `env.example`. Depois, a parte de pé, na ordem do `app-deploy`: `up -d --wait --no-recreate db` → `up -d --no-deps web` sem `--wait` sobre o banco vazio e conferência do esquema (CA8) → `run --rm -T --no-deps migrate` → `--profile deploy up -d --wait --no-deps web-candidate` → `docker inspect` do candidato → parar e voltar o `db` com `web` e `web-candidate` de pé → `up -d --wait --no-deps web scheduler` → batimento velho → procura dos segredos de teste na saída e nos logs. Gera os segredos de teste na hora e não os imprime.
- `apps/web/scripts/scheduler.test.ts` (CA11): o laço grava o batimento antes de esperar a virada do minuto, e uma falha de gravação não interrompe o laço.
- Job `producao` do CI (CA13 em `amd64`, CA14, CA15, CA16): imagem por `make release-images ... PLATFORM=linux/amd64`, usuário e conteúdo, tag inválida, teste da pilha e `git grep`.
- Manual (CA13 em `arm64`, CA17 a CA19): saída colada no PR.
- `make lint` e `make test` (CA20). `make e2e` não se aplica: a issue não toca em tela.

## Passos de produção
Todos ficam no runbook e são executados pelo usuário. Nenhum CA depende deles.
1. Depois do merge: `app-publish ankyra-prod install`, que cria `/opt/ankyra-prod` e o `.env` a partir do `env.example`. O usuário preenche o `.env` com os valores do `.env` de hoje, sem `ANKYRA_IMAGE_TAG` e sem as variáveis do restic e do R2.
2. Registrar a versão no ar: `docker tag ghcr.io/ftenorio99/ankyra:872e381 ankyra:872e381` e `app-deploy ankyra-prod adopt 872e381`.
3. **Início da parada:** parar `web`, `scheduler` e `backup` da pilha antiga (`/opt/ankyra`). Fazer o dump do banco 18 (`pg_dump -Fc`) e conferi-lo com `pg_restore --list`. Tirar as contagens por tabela e das migrações aplicadas, com o banco 18 ainda no ar.
4. Subir só o banco novo (`app-deploy ankyra-prod compose up -d --wait db`), restaurar, conferir `SHOW server_version` (19.0) e comparar as contagens com `diff`.
5. Subir **só o `web`** na `872e381` sobre o banco novo (`app-deploy ankyra-prod compose up -d --wait web`) e testar o `/api/saude` por dentro do container. O `scheduler` não sobe aqui: a `872e381` não grava o batimento, então o `scheduler` dela nunca ficaria `healthy` e o `--wait` falharia. Ele sobe no primeiro deploy (passo 8). Até lá, os jobs não rodam. O runbook lista os horários da agenda (`scheduler.mjs`) e manda disparar à mão, depois do passo 8, os que tiverem passado (`scheduler.mjs run <job>`).
6. **Fim da parada:** trocar o destino no NPM de `ankyra-web` para `ankyra-prod-web` e testar no navegador.
7. **Backup do banco novo:** a linha `"ankyra-prod-db|<usuário>|<banco>"` no `/etc/backup-bancos.conf`, **com as aspas** (sem elas, a rotina não faz o backup e ainda diz que concluiu). Testar a rotina na hora. Vem antes do deploy para o banco novo entrar na rotina mesmo que o deploy fique para outro dia. No dia seguinte, conferir o dump local e a cópia no R2.
8. Primeiro `app-publish ankyra-prod deploy` da `main` (migração `0023`, batimento do `scheduler`), sem `adopt`. Ele sobe o `scheduler` pela primeira vez na pilha nova.
   - **Se a troca falhar:** o `app-deploy` tenta voltar `web` e `scheduler` para a `872e381`. O `web` volta, mas o `scheduler` dela não fica `healthy` e o `app-deploy` termina com "ATENÇÃO". Nesse caso: conferir que o `web` está `healthy` na `872e381`, parar o `scheduler` (`app-deploy ankyra-prod compose stop scheduler`) e deixá-lo parado até o deploy da correção. Os jobs perdidos são disparados à mão depois.
9. Testes: o healthcheck instalado, a tag da imagem, o `version` e o `previous`. O `previous` fica `872e381`, e **não serve para `rollback`**, pelo mesmo motivo do passo 5. O runbook avisa para não rodar `rollback` antes do segundo deploy.
10. Ensaio do `rollback`, de ida e volta, **no segundo deploy pelo `stoa`** (uma versão nova da `main`, para o `previous` ser uma versão com batimento), conferindo o `version` e a imagem no servidor a cada passo.
11. **Volta antes do passo 8:** o NPM de volta para `ankyra-web` e a pilha antiga de pé em `/opt/ankyra`, tirando antes a linha do `/etc/backup-bancos.conf` do passo 7. Aviso: o que foi escrito no banco novo depois do passo 5 se perde.
12. **Limpeza:** logo depois, `docker logout ghcr.io`, revogar o token e apagar os `.env.bak-*` e o `.bak-manual`. A partir de 2027-01-14, com aprovação do usuário: a pilha antiga, `/opt/ankyra`, o volume `ankyra_db-data`, as imagens do GHCR no servidor e no GitHub e o bucket do restic.

## Riscos e dúvidas
- O banco tem dados financeiros reais. O runbook precisa de contagens comparadas antes de abrir o tráfego e de uma volta que não toque no banco 18.
- Memória: o servidor tem cerca de 2,1 GiB livres, e durante a troca as duas pilhas ficam de pé. O uso medido hoje (web ~140 MB, db ~70 MB, scheduler ~15 MB) cabe nisso, mas o runbook manda conferir `free -m` antes do passo 4.
- O `.fabrica/producao.txt` lista literais de produção, e as etapas de agente não podem rodar comando que os cite. O teste da pilha escreve o `.env` de teste a partir do próprio script, como o `test-restore.sh` de hoje. Já a edição do `.fabrica/producao.txt` é feita com a ferramenta de edição de arquivos, não com comandos de shell que citem os literais.
- No CI, a parte de pé leva alguns minutos (até 90 s em cada espera do CA10). O teste usa esperas com prazo, nunca `sleep` fixo.
- O `make release-images` em `arm64` numa máquina `amd64` depende do QEMU e do buildx. O CA13 é manual por isso.

## Histórico
- 2026-12-15: criação.
- 2026-12-15: ajustes pedidos pelo usuário na issue.
  - O `scheduler` não sobe na `872e381`: no passo 5 sobe só o `web`, o `previous=872e381` não serve para `rollback`, o ensaio do `rollback` passa para o segundo deploy, e o runbook explica a volta se a troca do primeiro deploy falhar.
  - O batimento ganha um caminho fixo, sem variável.
  - O backup do banco novo passa para logo depois do fim da parada.
  - O CA8 deixa explícito que o `web` sobe sem `--wait` sobre o banco vazio.
