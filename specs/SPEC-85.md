# SPEC-85: feat: adiciona a sincronização periódica, o webhook e o frescor

**Issue:** #85 · **PRD:** F11 (RF-15) · **Fonte do escopo:** `docs/stories/7.4.sincronizacao-periodica-webhook-e-frescor.story.md` · **Classe:** implementacao-complexa · **Tamanho:** G
**Status:** rascunho · **Atualizada em:** 2026-12-09

## Contexto

As issues #82, #83 e #84 entregaram a conexão com o agregador Open Finance (Pluggy), o mapeamento automático para as seis classes e a tela de revisão de mapeamento. Até aqui, porém, a atualização das posições depende de o usuário clicar manualmente em "Sincronizar novamente", e o sistema ainda não registra o frescor da fonte nem alerta quando os dados sincronizados passam do limite de 7 dias da RN-14. Esta issue implementa a Story 7.4 do `EPIC-7` (F11 / RF-15): a rotina periódica (`POST /api/jobs/open-finance`), o receptor de webhook autenticado por HMAC-SHA256 (`POST /api/open-finance/webhook`), o registro de frescor em `source_freshness` / `GET /api/saude` e a exibição na Carteira.

## Objetivo

O sistema passa a sincronizar automaticamente as conexões do Open Finance por rotina periódica e por webhook autenticado da Pluggy — respeitando o caráter assíncrono das coletas, preservando as garantias das `SPEC-82`, `SPEC-83` e `SPEC-84`, registrando o frescor da fonte `open_finance` em `/api/saude` e exibindo na Carteira a data da última aquisição bem-sucedida com alerta acima de 7 dias.

## Comportamento esperado

1. **Rotina periódica (`POST /api/jobs/open-finance`):**
   - Autenticada pelo mesmo `JOBS_SECRET` de `/api/jobs/selic`, `/api/jobs/focus` e `/api/jobs/series-mensais` (`rejectJobRequest` em `apps/web/src/app/api/jobs/job-auth.ts`: `503` se `JOBS_SECRET` ausente, `401` sem `Authorization: Bearer <JOBS_SECRET>`). Outros métodos respondem `405`.
   - Se as credenciais da Pluggy (`PLUGGY_CLIENT_ID` / `PLUGGY_CLIENT_SECRET`) estiverem ausentes, responde `503` (`agregador-nao-configurado`).
   - Lista as conexões persistidas no ambiente configurado (`config.environment`). Para cada conexão:
     - Dispara nova coleta assíncrona no provedor (`PATCH /items/{id}` via `PluggyClient.updateItem(itemId)`). Se `PATCH` falhar, registra a falha daquela conexão nos contadores e segue para as demais (não interrompe o lote).
     - Em seguida chama `syncConnection`: se a Pluggy já devolver `UPDATED`/`SUCCESS` (ou `PARTIAL_SUCCESS` com `investments.isUpdated = true`), adquire e atualiza `last_synced_at` imediatamente; se devolver `UPDATING` (comportamento assíncrono esperado), persiste o estado pendente preservando `imported`, `last_synced_at`, investimentos válidos e classificações manuais (a aquisição final ocorrerá pelo webhook `item/updated` ou na próxima rodada).
   - Atualiza `source_freshness` (`source = "open_finance"`): chama `recordSuccess` quando ao menos uma conexão concluir aquisição completa (`acquired = true`), ou `recordFailure` quando houver conexões tentadas e nenhuma adquirir com sucesso (mantendo o `last_success_at` anterior intacto). Quando não houver conexões cadastradas, responde `200` com contadores zerados sem gravar falha.
2. **Webhook da Pluggy (`POST /api/open-finance/webhook`):**
   - Liberado no `proxy.ts` como rota pública de integração (sem cookie de sessão); outros métodos respondem `405`.
   - Autenticação obrigatória via **HMAC-SHA256 nativo da Pluggy** (`https://docs.pluggy.ai/en/docs/developer-tools/webhook-security`):
     - Lê o corpo bruto da requisição (`request.text()`) antes de qualquer parse JSON.
     - Se `PLUGGY_WEBHOOK_SECRET` não estiver configurado, responde `503` (`webhook-nao-configurado`).
     - Lê o cabeçalho `X-Pluggy-Signature` no formato `t=<unix_seconds>,v1=<hex>`.
     - Rejeita com `401` (`assinatura-invalida`) se o cabeçalho estiver ausente/malformado, se `|nowSeconds - t| > 300` (janela anti-replay de 5 minutos; exatamente `300s` é aceito), ou se o HMAC-SHA256 de `<t>.<rawBody>` com `PLUGGY_WEBHOOK_SECRET` não coincidir em comparação de tempo constante (`crypto.timingSafeEqual`).
   - Valida o JSON (`400` `json-invalido` se malformado) e o payload via Zod (`event` não vazio e `itemId` UUID válido; `400` `payload-invalido` se inválido, inclusive entrada maliciosa ou corpo vazio).
   - Para eventos de item (`item/updated`, `item/created`, `item/error`, `item/waiting_user_input`, `item/login_succeeded`): busca a conexão por `itemId` e `environment = config.environment`. Se não existir conexão registrada para esse `itemId` nesse ambiente, responde `200` ignorado sem criar conexão nem alterar dados. Se existir, chama `syncConnection` com o `userId` da conexão persistida (reconsultando `GET /items/{id}` na Pluggy — nunca confiando em dados financeiros do payload do webhook). Se `acquired === true`, atualiza `source_freshness` (`recordSuccess` para `open_finance`). Reenvios duplicados do mesmo evento são idempotentes (`200`).
3. **Frescor (`last_synced_at`, `source_freshness` e `/carteira`):**
   - Nova coluna `last_synced_at` (`timestamp with timezone`, nullable) em `connections` (migração `0014_open_finance_freshness.sql`), gravada **somente** quando `acquired === true` (última aquisição completa e válida; nunca atualizada em tentativas falhas, parciais, rejeitadas ou `UPDATING`).
   - `"open_finance"` adicionada a `DATA_SOURCES` em `apps/web/src/server/market-data/freshness.ts`, expondo o frescor em `GET /api/saude` com `ultimoSucessoEm` refletindo apenas a última aquisição bem-sucedida.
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
| CA2 | `POST /api/open-finance/webhook` sem `PLUGGY_WEBHOOK_SECRET` responde `503`; sem assinatura válida responde `401`; com JSON/payload inválido responde `400`; nenhum dado é persistido em erro | unitário (`webhook.test.ts`) + `e2e` (`tests/e2e/zz-open-finance-sync.spec.ts`) |
| CA3 | `POST /api/open-finance/webhook` autenticado para `item/updated` de conexão existente dispara `syncConnection`, atualiza `last_synced_at` e `source_freshness.last_success_at` quando `acquired = true`, preserva classificações manuais da `SPEC-83`/`SPEC-84`, e em `itemId` desconhecido responde `200` sem criar registros | unitário/integração (`apps/web/src/server/open-finance/sync-job.test.ts`) |
| CA4 | `POST /api/jobs/open-finance` sem `JOBS_SECRET` responde `503`; sem Bearer válido responde `401`; autenticado chama `PATCH /items/{id}` (`updateItem`) e `syncConnection` para cada conexão do ambiente | unitário/integração (`sync-job.test.ts`) |
| CA5 | Quando a Pluggy responde `UPDATING` (assíncrono) ou falha numa tentativa após uma aquisição anterior válida, `last_synced_at`, `source_freshness.last_success_at`, `investments` e `positions` anteriores permanecem intactos | unitário/integração (`sync-job.test.ts`) |
| CA6 | `GET /api/saude` inclui a fonte `open_finance` com `ultimoSucessoEm` refletindo apenas a última aquisição bem-sucedida | unitário (`apps/web/src/app/api/saude/route.test.ts`) |
| CA7 | Regra de frescor de 7 dias: `<= 7 dias` (inclusive exatamente 7 dias) não exibe aviso; `> 7 dias` exibe aviso de desatualização na `/carteira` | unitário (`apps/web/src/app/(app)/carteira/connect-institution.test.tsx`) + `e2e` (`tests/e2e/zz-open-finance-sync.spec.ts`) |
| CA8 | `/api/open-finance/webhook` e `/api/jobs/open-finance` funcionam sem cookie de sessão (exigindo suas respectivas credenciais, respondendo `401` sem elas), enquanto `/carteira` sem sessão redireciona para `/entrar` | `e2e` (`tests/e2e/zz-open-finance-sync.spec.ts`) |
| CA9 | Webhook assinado com `itemId` inexistente ou de outro ambiente responde `200` ignorado sem criar nem alterar nenhuma conexão ou posição | `e2e` (`tests/e2e/zz-open-finance-sync.spec.ts`) |
| CA10 | `POST /api/open-finance/webhook` assinado com corpo vazio, JSON inválido ou `itemId: "<script>alert(1)</script>"` responde `400` sem alterar dados | `e2e` (`tests/e2e/zz-open-finance-sync.spec.ts`) |
| CA11 | Duplo envio do mesmo evento de webhook assinado mantém a mesma conexão e posições sem duplicar registros | `e2e` (`tests/e2e/zz-open-finance-sync.spec.ts`) |
| CA12 | Webhook com timestamp expirado (`> 5 min`) é rejeitado com `401` mesmo com assinatura HMAC matematicamente válida | `e2e` (`tests/e2e/zz-open-finance-sync.spec.ts`) |
| CA13 | `make lint`, `make test`, `make e2e` e `make screenshots` (gerando `frescor-open-finance--padrao--{celular,computador}.png` e `frescor-open-finance--desatualizado--{celular,computador}.png`) passam verdes | comando (`make lint`, `make test`, `make e2e`, `make screenshots`) |

**Casos adversariais não aplicáveis:** abuso de limite — a rotina periódica e o webhook operam sobre conexões já existentes por `itemId`, sem criação aberta de registros pelo usuário.

## Fora de escopo

- Preço médio e quantidade vindos da instituição para estimativa de imposto (Story 7.5 / #86).
- Agendamento cron dos jobs no servidor (Story 8.2 / #93).
- Edição de `docs/design.md`.

## Desenho técnico

**Arquivos e módulos:**
- `apps/web/src/db/schema.ts` + migração `apps/web/drizzle/0014_open_finance_freshness.sql` (coluna `last_synced_at` em `connections`)
- `apps/web/src/server/market-data/freshness.ts` (adicionar `"open_finance"` em `DATA_SOURCES`) e `apps/web/src/app/api/saude/route.test.ts`
- `apps/web/src/server/open-finance/config.ts` (leitura de `PLUGGY_WEBHOOK_SECRET`)
- `apps/web/src/server/open-finance/client.ts` (método `updateItem(itemId)` chamando `PATCH /items/{id}`)
- `apps/web/src/server/open-finance/repository.ts` (`lastSyncedAt` em `ConnectionRow`/`ConnectionValues`, `upsertConnection` atualizando `last_synced_at` apenas quando `lastAcquired = true`, `listConnectionsByEnvironment`, `findConnectionByItemAndEnvironment`)
- `apps/web/src/server/open-finance/connection.ts` (preencher `lastSyncedAt: acquired ? observedAt : null` em `saveAcquisition`)
- `apps/web/src/server/open-finance/webhook.ts` e `webhook.test.ts` (`verifyPluggyWebhookSignature`, `handlePluggyWebhook`)
- `apps/web/src/server/open-finance/sync-job.ts` e `sync-job.test.ts` (`runOpenFinanceSyncJob`, atualização de `source_freshness` para `open_finance`)
- `apps/web/src/server/open-finance/handlers.ts` (`toConnectionDto` expondo `lastSyncedAt: string | null`) e `apps/web/src/server/contracts/open-finance.ts`
- `apps/web/src/app/api/jobs/open-finance/route.ts` (`POST`)
- `apps/web/src/app/api/open-finance/webhook/route.ts` (`POST`)
- `apps/web/src/proxy.ts` (liberar `/api/open-finance/webhook` em `publicPrefixes`)
- `apps/web/src/app/(app)/carteira/connect-institution.tsx` e `connect-institution.test.tsx` (exibição de `lastSyncedAt` e alerta `> 7 dias`)
- `tests/e2e/zz-open-finance-sync.spec.ts` e `tests/e2e/telas/open-finance.spec.ts` (ou `telas/open-finance-freshness.spec.ts`)
- `.env.example` (documentar `PLUGGY_WEBHOOK_SECRET`), `docs/dominio/glossario.md` e `docs/stories/7.4.sincronizacao-periodica-webhook-e-frescor.story.md`

**Dados:**
- `connections.last_synced_at` (`timestamp with timezone`, nullable) via migração `0014_open_finance_freshness.sql`.
- `source_freshness` passa a aceitar/listar `source = "open_finance"` via `DATA_SOURCES`.

**Interfaces:**
- `POST /api/jobs/open-finance` (Bearer `JOBS_SECRET`) → `200 { processed, acquired, pending, failed }` | `401` | `405` | `503`
- `POST /api/open-finance/webhook` (header `X-Pluggy-Signature`) → `200 { ok: true, action: "synced" | "ignored" }` | `400` | `401` | `405` | `503`
- `ConnectionDto` inclui `lastSyncedAt: string | null`
- `GET /api/saude` inclui `{ fonte: "open_finance", ultimoSucessoEm, ultimaTentativaEm, cobreAte: null, comErro }`

**Decisões:**
- **HMAC-SHA256 nativo da Pluggy (`X-Pluggy-Signature`) com corpo bruto e anti-replay de 5 min** — segue a especificação oficial da Pluggy e decisão do mantenedor na triagem. Alternativa descartada: token estático em header simples.
- **Reconsulta via `syncConnection` no webhook em vez de aplicar payload direto** — garante validação de ambiente, atomicidade, normalização de centavos e preservação de classificações manuais das `SPEC-82`/`SPEC-83`/`SPEC-84`. Alternativa descartada: confiar diretamente nos dados financeiros do corpo do webhook.
- **`last_synced_at` dedicado em `connections` + `"open_finance"` em `source_freshness`** — separa claramente a última aquisição bem-sucedida (`acquired = true`) de tentativas falhas/assíncronas (`UPDATING`) tanto na Carteira quanto em `/api/saude`. Alternativa descartada: usar `connections.updated_at`.

**Fontes da documentação:**
- Pluggy Webhook Security (`https://docs.pluggy.ai/en/docs/developer-tools/webhook-security`) — `X-Pluggy-Signature: t=<unix>,v1=<hex>`, HMAC-SHA256 sobre `<t>.<rawBody>`, tolerância de 5 min.
- `drizzle-orm` `0.45.4`, `zod` `4.6.7`, `gh` `2.106.0`.

**ADR:** nenhum.

## Testes

- Unitários e integração (`make test`): `webhook.test.ts` (CA1, CA2), `sync-job.test.ts` (CA3, CA4, CA5), `api/saude/route.test.ts` (CA6), `connect-institution.test.tsx` (CA7).
- Ponta a ponta (`make e2e`): `tests/e2e/zz-open-finance-sync.spec.ts` cobrindo CA2, CA7, CA8, CA9, CA10, CA11, CA12.
- Screenshots (`make screenshots`): `frescor-open-finance--padrao--{celular,computador}.png` e `frescor-open-finance--desatualizado--{celular,computador}.png` (CA13).
- Lint e typecheck: `make lint`.

## Passos de produção

- Executar a migração Drizzle `0014_open_finance_freshness.sql` no banco de produção antes do deploy.
- Configurar `PLUGGY_WEBHOOK_SECRET` nas variáveis de ambiente de produção e cadastrar a URL `/api/open-finance/webhook` no painel da Pluggy.

## Riscos e dúvidas

- Nenhum relevante: mecanismo HMAC, regra de 7 dias e comportamento assíncrono confirmados na triagem.

## Histórico

- 2026-12-09: criação.
