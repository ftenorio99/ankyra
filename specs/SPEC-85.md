# SPEC-85: feat: adiciona a sincronização periódica, o webhook e o frescor

**Issue:** #85 · **PRD:** F11 (RF-15) · **Fonte do escopo:** `docs/stories/7.4.sincronizacao-periodica-webhook-e-frescor.story.md` · **Classe:** implementacao-complexa · **Tamanho:** G
**Status:** rascunho · **Atualizada em:** 2026-12-09

## Contexto

As issues #82, #83 e #84 entregaram a conexão com o agregador Open Finance (Pluggy), o mapeamento automático para as seis classes e a tela de revisão de mapeamento. Até aqui, porém, a atualização das posições depende de o usuário clicar manualmente em "Sincronizar novamente", e o sistema ainda não registra o frescor da fonte nem alerta quando os dados sincronizados passam do limite de 7 dias da RN-14. Esta issue implementa a Story 7.4 do `EPIC-7` (F11 / RF-15): a rotina periódica de reconciliação (`POST /api/jobs/open-finance`), o receptor de webhook autenticado por HMAC-SHA256 com deduplicação por `eventId` (`POST /api/open-finance/webhook`), o registro de frescor efetivo na origem em `source_freshness` / `GET /api/saude` (com monotonicidade sob concorrência) e a exibição na Carteira.

## Objetivo

O sistema passa a sincronizar e reconciliar automaticamente as conexões do Open Finance a partir do *auto-sync* nativo da Pluggy, por rotina periódica de reconciliação e por webhook autenticado com deduplicação por `eventId` — respeitando o caráter assíncrono das coletas, preservando as garantias das `SPEC-82`, `SPEC-83` e `SPEC-84`, garantindo monotonicidade temporal e frescor real da origem sem fabricação de timestamps, registrando `open_finance` em `/api/saude` e exibindo na Carteira a data da última aquisição bem-sucedida com alerta acima de 7 dias.

## Comportamento esperado

1. **Rotina periódica de reconciliação (`POST /api/jobs/open-finance`):**
   - Autenticada pelo mesmo `JOBS_SECRET` de `/api/jobs/selic`, `/api/jobs/focus` e `/api/jobs/series-mensais` (`rejectJobRequest` em `apps/web/src/app/api/jobs/job-auth.ts`: `503` se `JOBS_SECRET` ausente, `401` sem `Authorization: Bearer <JOBS_SECRET>`). Outros métodos respondem `405`.
   - Se as credenciais da Pluggy (`PLUGGY_CLIENT_ID` / `PLUGGY_CLIENT_SECRET`) estiverem ausentes, responde `503` (`agregador-nao-configurado`).
   - Adota o **auto-sync nativo da Pluggy** como responsável pelas coletas periódicas nas instituições: a rotina atua como mecanismo de **reconciliação** (`GET /items/{id}` e `GET /investments` via `syncConnection`) para as conexões persistidas no ambiente configurado (`config.environment`), **sem disparar `PATCH /items/{id}` em lote**.
   - Para cada conexão do ambiente:
     - Chama `syncConnection` e classifica o desfecho nos contadores da resposta `200 { processed, acquired, unchanged, pending, failed, skipped, rateLimited }`, onde `processed = acquired + unchanged + pending + failed` (conexões efetivamente tentadas) e `skipped = total - processed` (`0` em lotes sem `429`):
       - `acquired`: nova aquisição completa cujo timestamp efetivo da origem avançou em relação ao persistido (ou primeira aquisição válida com timestamp da origem).
       - `unchanged`: conexão já estava sincronizada com o mesmo timestamp efetivo da origem (dados já conhecidos), ou snapshot antigo descartado pela regra de monotonicidade.
       - `pending`: conexão em estado assíncrono/aguardando ação (`UPDATING`, `WAITING_USER_INPUT`, `WAITING_USER_ACTION` ou `executionStatus = "USER_AUTHORIZATION_PENDING"`), preservando `imported`, `last_synced_at`, investimentos válidos e classificações manuais.
       - `failed`: erro de API/coleta (inclusive a conexão que recebeu `429`), `LOGIN_ERROR`/`OUTDATED`, rejeição de investimento ou exceção inesperada.
     - Se a Pluggy responder `429 Too Many Requests` durante a reconciliação, registra a conexão atual em `failed`, define `rateLimited: true`, interrompe o restante do lote de forma segura (as conexões seguintes não tentadas entram em `skipped`, sem corromper conexões já reconciliadas) e aplica a regra de `source_freshness` abaixo.
   - Atualiza `source_freshness` (`source = "open_finance"`):
     - Quando não houver conexões cadastradas (`rows.length === 0`): responde `200` com contadores zerados e `rateLimited: false` sem gravar falha nem alterar `source_freshness`.
     - `acquired > 0 && failed === 0 && !rateLimited`: `lastSuccessAt = GREATEST(atual, maxProviderSyncedAt)`, `lastAttemptAt = now()` e `error = null` (`recordSuccess`).
     - `acquired > 0 && (failed > 0 || rateLimited)` (**sucesso parcial antes de `429` ou falha**): preserva o avanço do frescor real das conexões adquiridas (`lastSuccessAt = GREATEST(atual, maxProviderSyncedAt)`, `lastAttemptAt = now()`) **e** registra erro (`error = "rate-limited"` quando `rateLimited`, ou `"sync-failed"` caso contrário), fazendo `GET /api/saude` refletir simultaneamente o novo `ultimoSucessoEm` e `comErro: true`.
     - `acquired === 0 && (failed > 0 || rateLimited)`: mantém `lastSuccessAt` anterior inalterado, grava `lastAttemptAt = now()` e `error = "rate-limited"` (se `rateLimited`) ou `"sync-failed"` (`recordFailure`).
     - `acquired === 0 && failed === 0 && !rateLimited && unchanged > 0 && pending === 0`: mantém `lastSuccessAt` anterior inalterado, grava `lastAttemptAt = now()` e limpa `error = null` (`recordAttempt`).
     - `acquired === 0 && failed === 0 && !rateLimited && pending > 0`: mantém `lastSuccessAt` anterior inalterado, grava `lastAttemptAt = now()` e preserva eventual `error` anterior (`recordAttempt`).

2. **Webhook da Pluggy (`POST /api/open-finance/webhook`):**
   - Liberado no `proxy.ts` como rota pública de integração (sem cookie de sessão); outros métodos respondem `405`.
   - Autenticação obrigatória via **HMAC-SHA256 nativo da Pluggy** (`https://docs.pluggy.ai/en/docs/developer-tools/webhook-security`):
     - Lê o corpo bruto da requisição (`request.text()`) antes de qualquer parse JSON.
     - Se `PLUGGY_WEBHOOK_SECRET` não estiver configurado, responde `503` (`webhook-nao-configurado`).
     - Lê o cabeçalho `X-Pluggy-Signature` no formato `t=<unix_seconds>,v1=<hex>`.
     - Rejeita com `401` (`assinatura-invalida`) se o cabeçalho estiver ausente/malformado, se `|nowSeconds - t| > 300` (janela anti-replay de 5 minutos; exatamente `300s` é aceito), ou se o HMAC-SHA256 de `<t>.<rawBody>` com `PLUGGY_WEBHOOK_SECRET` não coincidir em comparação de tempo constante (`crypto.timingSafeEqual`).
   - Valida o JSON (`400` `json-invalido` se malformado) e o payload via Zod (`event` não vazio, `eventId` UUID válido e `itemId` UUID válido; `400` `payload-invalido` se inválido, inclusive entrada maliciosa ou corpo vazio).
   - **Deduplicação persistente por `eventId` com *fencing* (`claim_token`):** antes de processar o evento, realiza *claim* atômico na tabela `open_finance_webhook_events` (`event_id` PK, `claim_token` UUID gerado por tentativa, `claimed_at`, `status` em `'processing' | 'processed'`):
     - Executa `INSERT ... ON CONFLICT (event_id) DO UPDATE SET claim_token = excluded.claim_token, claimed_at = excluded.claimed_at WHERE status = 'processing' AND claimed_at <= (now - 300s) RETURNING event_id, claim_token` (limite inclusivo: `now - claimed_at >= 300s` permite *reclaim* com novo `claim_token`).
     - Se o `eventId` já estiver em `'processed'` ou em `'processing'` dentro da janela (`< 300s`, inclusive em entrega concorrente ou retentativa assinada com novo `t`), o `INSERT/UPDATE` não retorna linha e o endpoint responde imediatamente `200 { ok: true, action: "duplicate" }` sem reexecutar `syncConnection`.
     - Para eventos de item (`item/updated`, `item/created`, `item/error`, `item/waiting_user_input`, `item/login_succeeded`): busca a conexão por `itemId` e `environment = config.environment`. Se não existir conexão registrada para esse `itemId` nesse ambiente, executa `completeWebhookEvent(eventId, claimToken)` (`UPDATE ... WHERE event_id = $1 AND status = 'processing' AND claim_token = $2`) e responde `200 { ok: true, action: "ignored" }` sem criar conexão nem alterar dados.
     - Se existir conexão, chama `syncConnection` com o `userId` da conexão persistida (reconsultando `GET /items/{id}` na Pluggy — nunca confiando em dados financeiros do payload do webhook).
     - Ao concluir sem exceção, executa `completeWebhookEvent(eventId, claimToken)` (`UPDATE ... SET status = 'processed', processed_at = now() WHERE event_id = $1 AND status = 'processing' AND claim_token = $2` — *no-op* seguro caso o executor antigo tenha perdido o *claim* após expiração) e responde `200 { ok: true, action: "synced" }`.
     - Se ocorrer falha transitória durante a reconsulta (`syncConnection` lançar erro), executa `releaseWebhookEvent(eventId, claimToken)` (`DELETE ... WHERE event_id = $1 AND status = 'processing' AND claim_token = $2`), liberando imediatamente o `eventId` quando chamado pelo detentor atual sem jamais apagar o *claim* de outro executor (ou registro já `'processed'`), registra `recordFailure` em `source_freshness` e responde `503` (`aquisicao-falhou`).
   - Registro de `source_freshness` no webhook:
     - Nova aquisição válida (`acquired && !unchanged` com timestamp efetivo da origem): `recordSuccess` (`lastSuccessAt = syncedAt` da origem, monotônico, `lastAttemptAt = now()`, `error = null`).
     - Dados já conhecidos (`unchanged`) ou estado pendente (`UPDATING`/`WAITING_USER_*`): `recordAttempt` (`lastAttemptAt = now()`, preservando `lastSuccessAt`).
     - Estado de erro da coleta (`acquired === false` não pendente, como `LOGIN_ERROR`/`OUTDATED` ou rejeição de investimento) ou exceção: `recordFailure` (`lastAttemptAt = now()`, `error`, preservando `lastSuccessAt`).

3. **Frescor efetivo da origem, monotonicidade e Carteira:**
   - Nova coluna `last_synced_at` (`timestamp with timezone`, nullable) em `connections` (migração `0014_open_finance_freshness.sql`).
   - **Frescor efetivo dos investimentos na origem:** `last_synced_at` (e `source_freshness.last_success_at`) é derivado de `statusDetail.investments.lastUpdatedAt`, com *fallback* para `item.lastUpdatedAt` **somente quando** comprovada a coleta válida do produto investimentos (`status === "UPDATED"` e `executionStatus === "SUCCESS"`, ou `executionStatus === "PARTIAL_SUCCESS"` com `statusDetail.investments.isUpdated === true`, e `rejected === 0`). **Nunca** usar `now()` como substituto quando o timestamp da origem estiver ausente ou inválido (nesse caso `last_synced_at` permanece `null` ou preserva o valor anterior, sem renovar o frescor nem avançar `source_freshness.last_success_at`).
   - **Monotonicidade temporal sob concorrência (incluindo primeira aquisição):** dentro da transação de `saveAcquisition`, o repositório adquire trava transacional por `itemId` (`SELECT pg_advisory_xact_lock(hashtextextended('open_finance:' || $1, 0))`) antes de consultar a linha existente (`SELECT ... FROM connections WHERE item_id = $1 FOR UPDATE`), serializando inclusive aquisições iniciais concorrentes em que a linha em `connections` ainda não existe:
     - **Snapshot sem timestamp confiável (`incoming.lastSyncedAt === null`):**
       - Se **já existem dados válidos** (`existing.imported === true` ou `existing.lastSyncedAt !== null`), o snapshot sem timestamp confiável é descartado como não comprovado (`stale: true`, `acquired: false`), sem substituir `investments`/`positions`, sem alterar `last_synced_at` e sem chamar `recordSuccess`.
       - Se **ainda não existem dados válidos** (`existing === null` ou `existing.imported === false && existing.lastSyncedAt === null`), permite importar investimentos preservando `SPEC-82`/`SPEC-83`/`SPEC-84`, mas **nunca** fabrica `now()` (`last_synced_at` permanece `null`, e `source_freshness` registra apenas tentativa via `recordAttempt`, sem avançar `last_success_at`). Se um snapshot com timestamp confiável concorrer com um sem timestamp, o com timestamp sempre prevalece (avança sobre `last_synced_at = null` e rejeita o sem timestamp caso chegue depois).
     - **Snapshot com timestamp confiável (`incoming.lastSyncedAt !== null`):**
       - Se `existing?.lastSyncedAt !== null && incoming.lastSyncedAt < existing.lastSyncedAt`: descarta a gravação como snapshot antigo (`stale: true`), sem sobrescrever `connections`, `investments` ou `positions`.
       - Se `existing?.lastSyncedAt !== null && incoming.lastSyncedAt.getTime() === existing.lastSyncedAt.getTime() && existing.imported === true`: trata como dados já conhecidos (`unchanged: true`), atualizando apenas metadados não regressivos sem renovar `last_synced_at` nem sobrescrever investimentos/posições.
       - Se `existing === null`, `existing.lastSyncedAt === null` ou `incoming.lastSyncedAt > existing.lastSyncedAt`: atualiza `connections.last_synced_at` para `incoming.lastSyncedAt` e substitui investimentos preservando classificações manuais (`SPEC-83`/`SPEC-84`).
     - Tentativas não adquiridas (`UPDATING`/falha) nunca sobrescrevem `last_synced_at`, `imported`, `investments` ou `positions`, nem regridem uma aquisição mais recente concluída em paralelo.
   - `"open_finance"` adicionada a `DATA_SOURCES` em `apps/web/src/server/market-data/freshness.ts`, expondo o frescor em `GET /api/saude` com `ultimoSucessoEm` refletindo apenas a última aquisição bem-sucedida na origem (monotônica).
   - Regra de desatualização (RN-14): uma conexão com `lastSyncedAt !== null` é considerada **desatualizada** quando `now - lastSyncedAt > 7 dias` (limite inclusivo: exatamente 7 dias não é desatualizada; `> 7 dias` é desatualizada).
   - Na Carteira (`/carteira`, componente `ConnectInstitution`), cada conexão exibe a data da última sincronização bem-sucedida (`"Última sincronização: <data>"` ou `"Ainda não sincronizada"` quando `lastSyncedAt === null`) e, quando desatualizada (`> 7 dias`), exibe o aviso `"Sincronização desatualizada (há mais de 7 dias)"`.

## Telas

### frescor-open-finance

**Rota:** `/carteira` (seção de conexões Open Finance / `ConnectInstitution`)

**O que aparece:**
- Lista de instituições conectadas com o nome, estado da conexão, data da última aquisição bem-sucedida (`Última sincronização: ...`) e, quando passar de 7 dias, o alerta de desatualização (`Sincronização desatualizada (há mais de 7 dias)`).

**Ações:**
- Ações já existentes de conectar, sincronizar novamente e reconectar permanecem intactas.

**Estados:**

| Estado | Como chegar | Captura |
|---|---|---|
| padrao | Conexão com `lastSyncedAt` recente (há 1 dia) na listagem | sim |
| desatualizado | Conexão com `lastSyncedAt` anterior a 7 dias (ex.: há 10 dias) | sim |

**Referência:** nenhuma

## Critérios de aceite

| ID | Critério | Verificação |
|---|---|---|
| CA1 | `verifyPluggyWebhookSignature` valida `X-Pluggy-Signature` (`t=<ts>,v1=<hex>`) com HMAC-SHA256 sobre `<t>.<rawBody>`, aceitando exatamente `300s` de diferença e rejeitando diferença `> 300s`, assinatura inválida ou cabeçalho ausente/malformado | unitário (`apps/web/src/server/open-finance/webhook.test.ts`) |
| CA2 | `POST /api/open-finance/webhook` sem `PLUGGY_WEBHOOK_SECRET` responde `503`; sem assinatura válida responde `401`; com JSON inválido, ausência de `eventId`/`itemId` UUID válido ou payload inválido responde `400`; nenhum dado é persistido em erro | unitário (`webhook.test.ts`) + `e2e` (`tests/e2e/zz-open-finance-sync.spec.ts`) |
| CA3 | `POST /api/open-finance/webhook` autenticado para `item/updated` com `eventId` inédito de conexão existente dispara `syncConnection`, atualiza `last_synced_at` e `source_freshness.last_success_at` com o timestamp efetivo da origem quando há coleta nova válida, preserva classificações manuais da `SPEC-83`/`SPEC-84`, e em `itemId` desconhecido responde `200 { ok: true, action: "ignored" }` sem criar registros | unitário/integração (`apps/web/src/server/open-finance/sync-job.test.ts`) |
| CA4 | `POST /api/jobs/open-finance` sem `JOBS_SECRET` responde `503`; sem Bearer válido responde `401`; autenticado atua como reconciliação chamando `syncConnection` (`GET /items/{id}`) para cada conexão do ambiente **sem** disparar `PATCH /items/{id}` em lote, tratando `429` (colocando a conexão em `failed`, as seguintes em `skipped` e `rateLimited: true`) sem corromper conexões já reconciliadas e retornando `{ processed, acquired, unchanged, pending, failed, skipped, rateLimited }` | unitário/integração (`sync-job.test.ts`) |
| CA5 | Quando a Pluggy responde `UPDATING` (assíncrono) ou falha numa tentativa após uma aquisição anterior válida, `last_synced_at`, `source_freshness.last_success_at`, `investments` e `positions` anteriores permanecem intactos, e `source_freshness` diferencia sucesso (`acquired`), sucesso parcial antes de `429`/falha (avança `last_success_at` e registra `error`), dados já conhecidos (`unchanged`), pendência (`pending`) e falha (`failed`) | unitário/integração (`sync-job.test.ts`) |
| CA6 | `GET /api/saude` inclui a fonte `open_finance` com `ultimoSucessoEm` refletindo apenas a última aquisição bem-sucedida da origem e `ultimaTentativaEm`/`comErro` refletindo tentativas, pendências, falhas e sucesso parcial antes de `429` | unitário (`apps/web/src/app/api/saude/route.test.ts`) + integração (`sync-job.test.ts`) |
| CA7 | Regra de frescor de 7 dias: `<= 7 dias` (inclusive exatamente 7 dias) não exibe aviso; `> 7 dias` exibe aviso de desatualização na `/carteira` | unitário (`apps/web/src/app/(app)/carteira/connect-institution.test.tsx`) + `e2e` (`tests/e2e/zz-open-finance-sync.spec.ts`) |
| CA8 | `/api/open-finance/webhook` e `/api/jobs/open-finance` funcionam sem cookie de sessão (exigindo suas respectivas credenciais, respondendo `401` sem elas), enquanto `/carteira` sem sessão redireciona para `/entrar` | `e2e` (`tests/e2e/zz-open-finance-sync.spec.ts`) |
| CA9 | Webhook assinado com `itemId` inexistente ou de outro ambiente responde `200 { ok: true, action: "ignored" }` sem criar nem alterar nenhuma conexão ou posição | `e2e` (`tests/e2e/zz-open-finance-sync.spec.ts`) |
| CA10 | `POST /api/open-finance/webhook` assinado com corpo vazio, JSON inválido, sem `eventId` válido ou com `itemId: "<script>alert(1)</script>"` responde `400` sem alterar dados | `e2e` (`tests/e2e/zz-open-finance-sync.spec.ts`) |
| CA11 | Reenvio do mesmo `eventId` (mesmo com novo timestamp `t` assinado) ou entrega concorrente responde `200 { ok: true, action: "duplicate" }` sem reprocessar nem duplicar conexão ou posições | unitário/integração (`webhook.test.ts`, `sync-job.test.ts`) + `e2e` (`tests/e2e/zz-open-finance-sync.spec.ts`) |
| CA12 | Webhook com timestamp expirado (`> 5 min`) é rejeitado com `401` mesmo com assinatura HMAC matematicamente válida | `e2e` (`tests/e2e/zz-open-finance-sync.spec.ts`) |
| CA13 | `make lint`, `make test`, `make e2e` e `make screenshots` (gerando `frescor-open-finance--padrao--{celular,computador}.png` e `frescor-open-finance--desatualizado--{celular,computador}.png`) passam verdes | comando (`make lint`, `make test`, `make e2e`, `make screenshots`) |
| CA14 | Reconsultar um item com `statusDetail.investments.lastUpdatedAt` (ou fallback `item.lastUpdatedAt` em coleta comprovada) antigo mantém `last_synced_at` e `source_freshness.last_success_at` na data da origem (sem renovar para `now()`); ausência de timestamp na origem nunca fabrica `now()` (permite primeira importação com `last_synced_at = null` sem `recordSuccess`, e é descartada quando já existem dados válidos) | unitário/integração (`sync-job.test.ts`) |
| CA15 | Deduplicação persistente por `eventId` com *fencing* (`claim_token`): entrega concorrente (`< 300s`) responde `duplicate`; *claim* expirado (`>= 300s`) é recuperado com novo `claim_token` impedindo o executor antigo de concluir ou liberar o *claim* do novo executor; falha transitória (`503`) libera o *claim* pelo `claim_token` permitindo retentativa posterior | unitário/integração (`webhook.test.ts`, `sync-job.test.ts`) |
| CA16 | Monotonicidade sob concorrência (inclusive na primeira aquisição via *advisory lock* por `itemId`): quando job, webhook ou sincronização manual concorrem, uma gravação atrasada com timestamp efetivo anterior ao já persistido (ou sem timestamp após gravação válida) é descartada (`stale`) sem sobrescrever `connections`, `investments` ou `positions` | unitário/integração (`sync-job.test.ts`) |

**Casos adversariais não aplicáveis:** abuso de limite — a rotina periódica e o webhook operam sobre conexões já existentes por `itemId` e eventos autenticados por `eventId`, sem criação aberta de registros pelo usuário.

## Fora de escopo

- Preço médio e quantidade vindos da instituição para estimativa de imposto (Story 7.5 / #86).
- Agendamento cron dos jobs no servidor (Story 8.2 / #93).
- Edição de `docs/design.md`.

## Desenho técnico

**Arquivos e módulos:**
- `apps/web/src/db/schema.ts` + migração `apps/web/drizzle/0014_open_finance_freshness.sql` (coluna `last_synced_at` em `connections` e tabela `open_finance_webhook_events`)
- `apps/web/src/server/market-data/freshness.ts` (adicionar `"open_finance"` em `DATA_SOURCES`, `recordAttempt` e monotonicidade de `lastSuccessAt` em `recordSuccess`) e `apps/web/src/app/api/saude/route.test.ts`
- `apps/web/src/server/open-finance/config.ts` (leitura de `PLUGGY_WEBHOOK_SECRET`)
- `apps/web/src/server/open-finance/client.ts` (remover `updateItem`, mantendo apenas `getItem` e `listInvestments` para reconciliação sobre o *auto-sync*)
- `apps/web/src/server/open-finance/repository.ts` (`lastSyncedAt`, guarda monotônica com `SELECT ... FOR UPDATE` em `saveAcquisition` retornando `unchanged` / `stale`, `claimWebhookEvent`, `completeWebhookEvent`, `releaseWebhookEvent`, `listConnectionsByEnvironment`, `findConnectionByItemAndEnvironment`)
- `apps/web/src/server/open-finance/connection.ts` (extração do frescor efetivo `statusDetail.investments.lastUpdatedAt ?? item.lastUpdatedAt` somente em coleta válida, sem fallback para `now()`, propagando `unchanged` / `stale` em `SyncResult`)
- `apps/web/src/server/open-finance/webhook.ts` e `webhook.test.ts` (`verifyPluggyWebhookSignature`, `handlePluggyWebhook` com claim/dedup por `eventId`, liberação em `503` e registro granular em `source_freshness`)
- `apps/web/src/server/open-finance/sync-job.ts` e `sync-job.test.ts` (`runOpenFinanceSyncJob` como reconciliação sem `PATCH`, tratamento de `429`, contadores `{ processed, acquired, unchanged, pending, failed }` e atualização de `source_freshness`)
- `apps/web/src/server/open-finance/handlers.ts` (`toConnectionDto` expondo `lastSyncedAt: string | null`) e `apps/web/src/server/contracts/open-finance.ts` (`eventId: z.uuid()`, novos tipos de resposta)
- `apps/web/src/app/api/jobs/open-finance/route.ts` (`POST`)
- `apps/web/src/app/api/open-finance/webhook/route.ts` (`POST`)
- `apps/web/src/proxy.ts` (liberar `/api/open-finance/webhook` em `publicPrefixes`)
- `apps/web/src/app/(app)/carteira/connect-institution.tsx` e `connect-institution.test.tsx` (exibição de `lastSyncedAt` e alerta `> 7 dias`)
- `tests/e2e/zz-open-finance-sync.spec.ts` e `tests/e2e/telas/open-finance-freshness.spec.ts`
- `.env.example` (documentar `PLUGGY_WEBHOOK_SECRET`), `docs/dominio/glossario.md` e `docs/stories/7.4.sincronizacao-periodica-webhook-e-frescor.story.md`

**Dados:**
- `connections.last_synced_at` (`timestamp with timezone`, nullable) via migração `0014_open_finance_freshness.sql`.
- `open_finance_webhook_events` via migração `0014_open_finance_freshness.sql`: `event_id` (`uuid` PK), `event` (`text`), `item_id` (`uuid`), `status` (`'processing' | 'processed'`), `claim_token` (`uuid`, not null), `claimed_at` (`timestamp with timezone`, not null), `received_at` (`timestamp with timezone`), `processed_at` (`timestamp with timezone`, nullable).
- `source_freshness` passa a listar `source = "open_finance"` via `DATA_SOURCES`, com `recordAttempt` para tentativas sem nova aquisição e `recordSuccess` monotônico (permitindo sucesso parcial com `error` no lote quando houver `failed > 0` ou `rateLimited`).

**Interfaces:**
- `POST /api/jobs/open-finance` (Bearer `JOBS_SECRET`) → `200 { processed, acquired, unchanged, pending, failed, skipped, rateLimited }` | `401` | `405` | `503`
- `POST /api/open-finance/webhook` (header `X-Pluggy-Signature`, payload `{ event, eventId, itemId }`) → `200 { ok: true, action: "synced" | "ignored" | "duplicate" }` | `400` | `401` | `405` | `503`
- `ConnectionDto` inclui `lastSyncedAt: string | null`
- `GET /api/saude` inclui `{ fonte: "open_finance", ultimoSucessoEm, ultimaTentativaEm, cobreAte: null, comErro }`

**Decisões:**
- **HMAC-SHA256 nativo da Pluggy (`X-Pluggy-Signature`) com corpo bruto e anti-replay de 5 min** — segue a especificação oficial da Pluggy e decisão do mantenedor na triagem. Alternativa descartada: token estático em header simples.
- **Reconsulta via `syncConnection` no webhook em vez de aplicar payload direto** — garante validação de ambiente, atomicidade, normalização de centavos e preservação de classificações manuais das `SPEC-82`/`SPEC-83`/`SPEC-84`. Alternativa descartada: confiar diretamente nos dados financeiros do corpo do webhook.
- **Frescor efetivo da origem (`statusDetail.investments.lastUpdatedAt` com fallback `item.lastUpdatedAt` apenas em coleta comprovada, sem `now()`)** — evita mascarar dados antigos quando um item já `UPDATED` é reconsultado (R01). Alternativa descartada: gravar `now()` em toda execução de `syncConnection`.
- **Deduplicação persistente por `eventId` em `open_finance_webhook_events` com liberação em `503`** — impede reprocessamento em entregas concorrentes ou retentativas com novo `t`, mantendo recuperabilidade após falha transitória (R02). Alternativa descartada: depender apenas da janela `t` do header HMAC.
- **Monotonicidade temporal em `saveAcquisition` com `SELECT ... FOR UPDATE`** — impede que uma leitura concorrente atrasada sobrescreva dados mais recentes entre job, webhook e sincronização manual (R03). Alternativa descartada: último a gravar vence (*last-write-wins*).
- **Auto-sync nativo da Pluggy + job periódico como reconciliação sem `PATCH /items/{id}` em lote e diferenciação granular em `source_freshness`** — respeita o limite de 20 req/min e os erros `409`/`429` da Pluggy e distingue sucesso, dados já conhecidos, pendência e falha em `/api/saude` (R04). Alternativa descartada: disparar `PATCH /items/{id}` em loop no job.

**Fontes da documentação:**
- Pluggy Webhook Security (`https://docs.pluggy.ai/en/docs/developer-tools/webhook-security`) — `X-Pluggy-Signature: t=<unix>,v1=<hex>`, HMAC-SHA256 sobre `<t>.<rawBody>`, tolerância de 5 min, retentativas assinadas com novo `t`.
- Pluggy Webhooks (`eventId` e retries) — payload inclui `eventId` UUID único preservado entre retentativas automáticas e manuais.
- Pluggy Items API (`GET /items/:id` e `PATCH /items/:id`) — `lastUpdatedAt` e `statusDetail.investments` (`lastUpdatedAt`, `isUpdated`, `warnings`); `PATCH /items/{id}` tem limite de 20 req/min por IP (`429 Retry-After: 60`), retorna `409 Conflict` (`ITEM_IS_ALREADY_UPDATING` / `CLIENT_IS_UPDATING_BEFORE_ALLOWED_FREQUENCY`) e é destinado a disparos manuais do usuário, recomendando-se *auto-sync* para coletas periódicas.
- `drizzle-orm` `0.45.4`, `zod` `4.6.7`, `gh` `2.106.0`.

**ADR:** nenhum.

## Testes

- Unitários e integração (`make test`): `webhook.test.ts` (CA1, CA2, CA11, CA15), `sync-job.test.ts` (CA3, CA4, CA5, CA6, CA11, CA14, CA15, CA16), `api/saude/route.test.ts` (CA6), `connect-institution.test.tsx` (CA7).
- Ponta a ponta (`make e2e`): `tests/e2e/zz-open-finance-sync.spec.ts` cobrindo CA2, CA7, CA8, CA9, CA10, CA11, CA12.
- Screenshots (`make screenshots`): `frescor-open-finance--padrao--{celular,computador}.png` e `frescor-open-finance--desatualizado--{celular,computador}.png` (CA13).
- Lint e typecheck: `make lint`.

## Passos de produção

- Executar a migração Drizzle `0014_open_finance_freshness.sql` no banco de produção antes do deploy.
- Configurar `PLUGGY_WEBHOOK_SECRET` nas variáveis de ambiente de produção e cadastrar a URL `/api/open-finance/webhook` no painel da Pluggy.

## Riscos e dúvidas

- Nenhum relevante: os requisitos de R01–R04 foram alinhados com os contratos oficiais da Pluggy e aprovados para especificação.

## Histórico

- 2026-12-09: criação.
- 2026-12-09: mudança (incluir/alterar) — incorporação dos achados R01–R04 da revisão do PR #103 (frescor efetivo da origem sem fallback para `now()`, deduplicação persistente por `eventId`, monotonicidade sob concorrência, job como reconciliação sobre *auto-sync* da Pluggy sem `PATCH` em lote e diferenciação de sucesso/pendência/falha/dados já conhecidos em `source_freshness`). CAs: incluídos CA14, CA15, CA16; removidos nenhum; alterados CA2, CA3, CA4, CA5, CA6, CA10, CA11.
- 2026-12-09: mudança (alterar) — esclarecimento de S01–S03 (*fencing* por `claim_token` na recuperação de *claims* expirados `>= 300s`, *advisory lock* por `itemId` na primeira aquisição concorrente e descarte de snapshot sem timestamp quando já existem dados válidos, e contadores `{ skipped, rateLimited }` com registro de sucesso parcial antes de `429` em `source_freshness`). CAs: incluídos nenhum; removidos nenhum; alterados CA4, CA5, CA6, CA14, CA15, CA16.
