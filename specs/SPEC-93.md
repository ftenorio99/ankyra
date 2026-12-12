# SPEC-93: feat: adiciona o agendamento dos jobs no servidor

**Issue:** #93 · **PRD:** item 43 do M8 (base) · **Fonte do escopo:** `docs/stories/8.2.agendamento-dos-jobs-no-servidor.story.md` · **Classe:** implementacao-simples · **Tamanho:** P
**Status:** rascunho · **Atualizada em:** 2026-12-12 · **Depende de:** #92 (SPEC-92)

## Contexto

As rotas de job já existem e são autenticadas por `Authorization: Bearer <JOBS_SECRET>` (SPEC-21): `POST /api/jobs/selic` (#21), `POST /api/jobs/focus` (#22), `POST /api/jobs/series-mensais` (#24) e `POST /api/jobs/open-finance` (#85). As specs anteriores só documentaram exemplos de `crontab` e deixaram o agendamento real para este item. Hoje nada as dispara: o bloqueio "juros desatualizados" (RN-23) acaba aparecendo sempre que o Fernando não roda o `curl` à mão.

## Objetivo

Disparar os quatro jobs nos horários de `docs/operations/rotina-mensal.md`, no fuso `America/Sao_Paulo`, a partir do Compose de produção da SPEC-92, sem configuração manual no servidor além do `.env.production`.

## Comportamento esperado

1. **Serviço `scheduler` no Compose de produção.** `deploy/compose.prod.yml` ganha o serviço `scheduler`, com imagem própria pequena (`deploy/scheduler/Dockerfile`: `supercronic` + `curl`), `TZ=America/Sao_Paulo`, `JOBS_SECRET` lido do `.env.production`, `restart: unless-stopped` e dependência de `web` saudável. Ele chama o `web` pela rede interna (`http://web:3000`), sem passar pelo Nginx Proxy Manager nem pela internet. Só na rede interna, sem porta publicada, com limite de memória de 64 MB.
2. **Agenda versionada** em `deploy/scheduler/crontab`:

   | Job | Quando (America/Sao_Paulo) | Origem |
   |---|---|---|
   | `selic` | todo dia, 20:00 | `rotina-mensal.md`, SPEC-21 |
   | `focus` | segunda, 10:00 | `rotina-mensal.md`, SPEC-22 |
   | `series-mensais` | dias 3 e 6, 09:00 | `rotina-mensal.md`, SPEC-24 |
   | `open-finance` | todo dia, 07:00 | reconciliação diária da SPEC-85 (a Pluggy já sincroniza sozinha; o webhook cobre o resto) |

3. **Script de disparo** `deploy/scheduler/run-job.sh <nome>`: aceita só os quatro nomes acima (outro nome sai com erro sem chamar nada); faz `POST` com o cabeçalho Bearer, tempo limite de 5 minutos e até 3 tentativas com espera crescente (30 s, 2 min) somente para erro de rede, 502 e 503. Não repete em 401 (segredo errado). Registra na saída uma linha por execução: data e hora, job, status HTTP, duração e número de tentativas; nunca o segredo, o cabeçalho nem o corpo da resposta.
4. **Falhas visíveis.** O `scheduler` não esconde falha: o script sai com código diferente de zero, e o `supercronic` registra isso no log do contêiner. O frescor de cada fonte continua visível em `GET /api/saude` (SPEC-21, SPEC-85), que é o lugar de conferir se os jobs estão rodando. Aviso ativo de falha fica para depois (#94 cuida dos lembretes).
5. **Disparo manual.** O runbook (`docs/operations/runbook-producao.md`) ganha a seção "Jobs": tabela de horários, como disparar um job à mão (`docker compose exec scheduler run-job.sh selic`), como ler os logs e o que significam 401, 502 e 503. `docs/operations/rotina-mensal.md` passa a apontar para o `crontab` versionado como fonte dos horários, e `docs/arquitetura/visao-geral.md` troca "agendador do host" por "serviço `scheduler` no Compose".

## Telas

Nenhuma.

## Critérios de aceite

| ID | Critério | Verificação |
|---|---|---|
| CA1 | `deploy/scheduler/crontab` tem exatamente as quatro linhas da tabela, válidas para o `supercronic` (`supercronic -test`) | comando + teste que lê o arquivo |
| CA2 | O serviço `scheduler` roda com `TZ=America/Sao_Paulo`, sem porta publicada, e chama `http://web:3000` | `docker compose config` + teste do YAML |
| CA3 | `run-job.sh selic` contra um servidor falso responde com sucesso em 200 e faz um único `POST` com `Authorization: Bearer <segredo>` | teste do script (servidor HTTP falso) |
| CA4 | Em 503 ou erro de rede, tenta até 3 vezes e sai com erro; em 401, sai com erro na primeira tentativa | teste do script |
| CA5 | Nome de job fora da lista sai com erro sem fazer requisição | teste do script |
| CA6 | A saída do script não contém o valor de `JOBS_SECRET` nem o corpo da resposta | teste do script (busca do segredo na saída) |
| CA7 | No Compose de produção local do job `restauracao`/smoke, `docker compose exec scheduler run-job.sh selic` com a rede bloqueada para o BCB responde o status do app (502) e registra a linha de log | job de CI ou manual com evidência na story |
| CA8 | Runbook, `rotina-mensal.md` e `visao-geral.md` atualizados conforme o item 5; story 8.2 com checklist, arquivos e evidências | manual — leitura |
| CA9 | De fora, `POST https://<subdomínio>/api/jobs/selic` é negado pelo Nginx Proxy Manager; pela rede interna continua funcionando | manual — evidência na story depois da publicação |
| CA10 | `make lint` e `make test` verdes | comando |

## Fora de escopo

- Lembrete mensal e aviso de mudança da Selic (#94).
- Alerta ativo (Telegram, e-mail) quando um job falha.
- Mudar o comportamento das rotas de job.

## Desenho técnico

**Arquivos:** `deploy/scheduler/Dockerfile`, `deploy/scheduler/crontab`, `deploy/scheduler/run-job.sh`, teste do script (em `deploy/scheduler/run-job.test.sh` ou Vitest em `tests/deploy/`), `deploy/compose.prod.yml`, `docs/operations/runbook-producao.md`, `docs/operations/rotina-mensal.md`, `docs/arquitetura/visao-geral.md`, story 8.2.

**Decisões:**
- **Agendador como serviço do Compose, não `crontab` do host.** A agenda fica versionada no repositório, sobe junto com o app e não depende do fuso nem da configuração do servidor. Alternativa descartada: `crontab` do host, como a arquitetura previa, que exige passo manual em todo servidor novo e some numa troca de máquina.
- **`supercronic`** em vez do `cron` do sistema: feito para contêiner, loga na saída padrão e respeita `TZ`. É a mesma ferramenta do serviço `backup` da SPEC-92.
- **Chamada pela rede interna.** O segredo dos jobs nunca passa pela internet, e as rotas de job ficam bloqueadas de fora pela *custom location* do Nginx Proxy Manager descrita no runbook da SPEC-92.

## Ajustes na implementação

Registrados depois da aprovação, sem mudar horários, tentativas nem o que aparece no log:

- **Agendador em Node, na imagem do app**, em vez de imagem própria com `supercronic`, `crontab` e `run-job.sh`. O serviço `scheduler` roda `node apps/web/scripts/scheduler.mjs` com a mesma imagem do `web`: não ocupa disco extra no servidor, usa `fetch` com tempo limite e é testado com Vitest (`apps/web/scripts/scheduler.test.ts`). A agenda fica na constante `SCHEDULE` do script, com o fuso lido por `Intl` (dados de ICU do Node). Limite de memória de 96 MB.
- **Disparo manual:** `docker compose exec scheduler node apps/web/scripts/scheduler.mjs run <job>`.
- **CA1 a CA6** ficam nos testes do script; **CA2** e **CA7** em `deploy/test-restore.sh` (job `producao` do CI), que sobe o Compose e dispara a Selic pela rede interna (aceita 200 ou 502, conforme o BCB responda).
- **CA9:** o bloqueio de `/api/jobs/` é a *custom location* `deny all` do Nginx Proxy Manager (403), verificada no runbook depois da publicação.
