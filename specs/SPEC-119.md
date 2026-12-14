# SPEC-119: feat: lista os eventos do webhook e permite reprocessar os que falharam

**Issue:** #119 · **PRD:** F11 (RF-75; RNF-04) · **Fonte do escopo:** `docs/stories/9.7.eventos-do-webhook-com-reprocessamento.story.md` · **Classe:** implementacao-complexa · **Tamanho:** G
**Status:** pronta · **Atualizada em:** 2026-12-13 · **Depende de:** #85 (webhook, já entregue)

## Contexto

A SPEC-85 criou o receptor `POST /api/open-finance/webhook` e a tabela `open_finance_webhook_events`, que deduplica os eventos por `event_id` com *fencing* por `claim_token`. Hoje a tabela só conhece dois estados, `processing` e `processed`. Quando `syncConnection` lança erro, o webhook chama `releaseWebhookEvent`, que **apaga** a linha, e responde 503 para a Pluggy tentar de novo. Por isso uma falha não deixa rastro: o Fernando não vê que um evento falhou, nem por quê, e não tem como pedir uma nova tentativa. Um evento cujo executor morreu no meio fica em `processing` sem prazo visível; o código só o libera para uma nova entrega da Pluggy depois de 300 s (`claimWebhookEvent`, `leaseSeconds`).

O épico 9 pede que "um evento do webhook que falhou apareça com o motivo e possa ser reprocessado sem duplicar dados". O mapa de telas já reserva `/perfil/eventos` para isso.

## Objetivo

1. Guardar a falha do processamento no próprio evento: estado `failed`, número de tentativas e o último erro como código curto, sem dado pessoal.
2. Listar os 50 eventos mais recentes do usuário numa tela nova, `/perfil/eventos`, aberta a partir de Perfil.
3. Permitir reprocessar um evento que falhou, pelo mesmo processamento do webhook e com o mesmo *fencing*, sem duplicar dados.

## Comportamento esperado

1. **Estados e colunas novas.** `open_finance_webhook_events` passa a aceitar `status` em `('processing', 'processed', 'failed')` e ganha:
   - `attempts` (`integer`, não nulo, padrão `1`, `CHECK attempts >= 1`): quantas vezes o evento foi reivindicado para processamento.
   - `last_error` (`text`, nulo): código curto da última falha, com `CHECK` na lista fechada `('rate-limited', 'provider-error', 'item-not-found', 'item-rejected', 'sync-failed')`.
   - `CHECK ((status = 'failed') = (last_error IS NOT NULL))`: todo evento `failed` tem motivo, e nenhum outro estado tem.
   - Índice `open_finance_webhook_events_received_at_idx` em `received_at`, para a listagem.

   A migração é a **próxima migração livre** de `apps/web/drizzle/` (gerada pelo `drizzle-kit`, com o *snapshot*), com o nome `<nnnn>_webhook_event_failures.sql`. Os eventos já gravados ficam com `attempts = 1` e `last_error = null`, sem mudar de estado.

2. **Classificação do erro.** Uma função pura, `toWebhookErrorCode(error: unknown)`, traduz a exceção do processamento em código:

   | Exceção | Código |
   |---|---|
   | `PluggyApiError` com `status` 429 | `rate-limited` |
   | outro `PluggyApiError`, ou `PluggyResponseError` | `provider-error` |
   | `ItemNotFoundError` | `item-not-found` |
   | `ItemNotAuthorizedError` ou `EnvironmentIncompatibleError` | `item-rejected` |
   | qualquer outra (inclusive erro de rede, de banco e `AcquisitionFailedError`) | `sync-failed` |

   A mensagem da exceção nunca é gravada, devolvida nem registrada em log: ela pode conter o `itemId` ou a URL da Pluggy.

3. **Processamento comum.** A parte de `handlePluggyWebhook` que vem depois do *claim* (buscar a conexão por `itemId` e ambiente, chamar `syncConnection`, registrar `source_freshness`, concluir o evento) sai para uma função `processWebhookEvent(deps, { event, eventId, itemId, claimToken })`. O webhook e o reprocessamento chamam a mesma função. Ela devolve `{ outcome: "synced" | "ignored" }` ou `{ outcome: "failed", errorCode }`.
   - Evento fora de `HANDLED_ITEM_EVENTS` ou sem conexão no ambiente: conclui como `processed` (`ignored`), como hoje.
   - `syncConnection` concluído sem exceção: registra `source_freshness` como hoje e conclui como `processed` (`synced`). Isso vale também quando a coleta volta com `LOGIN_ERROR` ou `OUTDATED`: o processamento funcionou e o estado da conexão aparece na Carteira.
   - `syncConnection` lança exceção: chama `failWebhookEvent(eventId, claimToken, errorCode)` (`UPDATE ... SET status = 'failed', last_error = $3 WHERE event_id = $1 AND status = 'processing' AND claim_token = $2`), registra `recordFailure` em `source_freshness` como hoje e devolve `failed`. `releaseWebhookEvent` deixa de existir: a linha não é mais apagada.

4. **Webhook depois da mudança.** As respostas do `POST /api/open-finance/webhook` não mudam (`synced`, `ignored`, `duplicate`, 503 `aquisicao-falhou`). O que muda é o *claim*:
   - Um `eventId` novo entra com `attempts = 1`.
   - Uma nova entrega da Pluggy reivindica o evento quando ele está `failed` **ou** está `processing` com o *claim* vencido (`claimed_at <= now − 300 s`, como hoje). Nesse caso o `UPDATE` grava `status = 'processing'`, novo `claim_token`, `claimed_at = now`, `attempts = attempts + 1` e `last_error = null`.
   - `processed` e `processing` dentro dos 300 s continuam respondendo `duplicate`.

   Assim a retentativa automática da Pluggy, que hoje depende de a linha ser apagada, continua funcionando.

5. **Evento preso.** Um evento em `processing` com `claimed_at <= now − 15 min` conta como falha, com o motivo `processing-timeout`. A regra é aplicada na leitura, sem varredura e sem escrita em `GET`:
   - A listagem mostra esse evento como `failed` com `lastError: "processing-timeout"`.
   - O reprocessamento aceita esse evento (passo 6).

   `processing-timeout` é só um código de leitura: não entra na coluna `last_error`. Quando o evento é reprocessado e falha de novo, grava o código real da falha.

   Os 15 min (constante `WEBHOOK_STUCK_AFTER_SECONDS = 900`) ficam acima do *lease* de 300 s do *claim*: quando um evento passa a contar como falha, nenhum executor ainda detém o *claim* de forma legítima.

6. **Reprocessamento: `POST /api/open-finance/eventos/[eventId]/reprocessar`.** Rota protegida pelo `proxy.ts` (não entra em `publicPrefixes`). Corpo vazio. Na ordem:
   1. Sem sessão: 401 `nao-autenticado`, sem tocar no banco.
   2. `eventId` que não é UUID: 400 `evento-invalido`.
   3. Sem credenciais da Pluggy (`readPluggyConfig()` nulo): 503 `agregador-nao-configurado`.
   4. O evento precisa existir e o seu `item_id` precisa pertencer a uma conexão do usuário da sessão no ambiente configurado (`connections.user_id = sessão` e `connections.environment = config.environment`). Senão: 404 `evento-nao-encontrado`. Evento de outro usuário, de outro ambiente ou inexistente recebem a mesma resposta, para não revelar o que existe.
   5. *Claim* atômico para reprocessar, `claimWebhookEventForReprocess`: `UPDATE ... SET status = 'processing', claim_token = <novo>, claimed_at = now, attempts = attempts + 1, last_error = null WHERE event_id = $1 AND (status = 'failed' OR (status = 'processing' AND claimed_at <= now − 900 s)) RETURNING ...`. Sem linha devolvida: 409 `evento-nao-reprocessavel`, sem chamar a Pluggy.
   6. Chama `processWebhookEvent` com o novo `claim_token`.
   7. Responde 200 `{ event: WebhookEventDto }` com o evento relido depois do processamento, tenha ele terminado `processed` ou `failed`. A tentativa em si foi atendida; o resultado está no estado do evento.

   Idempotência: um segundo pedido depois de um reprocessamento bem-sucedido recebe 409, porque o evento já está `processed`. Dois pedidos simultâneos disputam o mesmo `UPDATE`: um reivindica e o outro recebe 409. Mesmo que o executor antigo de um evento preso termine depois, o *fencing* por `claim_token` impede que ele conclua ou marque como falho o evento reivindicado de novo. E `syncConnection` substitui os investimentos sob a trava por `itemId` com a regra de monotonicidade da SPEC-85, então rodar o processamento duas vezes não duplica investimentos nem posições.

7. **Listagem: `GET /api/open-finance/eventos`.** Protegida pela sessão (401 `nao-autenticado`). Devolve `{ events: WebhookEventDto[] }` com os 50 eventos mais recentes (`received_at` decrescente, desempate por `event_id`) cujo `item_id` pertence a uma conexão do usuário no ambiente configurado. Sem credenciais da Pluggy, devolve `{ events: [] }`. Cada item:

   ```json
   {
     "eventId": "…",
     "event": "item/updated",
     "connectorName": "Banco Exemplo",
     "receivedAt": "2026-12-13T17:05:00.000Z",
     "status": "failed",
     "attempts": 2,
     "lastError": "provider-error"
   }
   ```

   `status` é o estado efetivo (com a regra do passo 5) e `lastError` é `null` fora de `failed`. O DTO não traz `itemId`, `claimToken`, `connectionId` nem nada do payload.

8. **Tela `/perfil/eventos`.** Página de servidor que carrega os eventos por `loadSessionWebhookEvents()` (mesmo padrão de `loadSessionInvestmentsReview`: sem sessão, `redirect("/entrar")`) e entrega a lista a um componente de cliente, `WebhookEventList`. Detalhes em "Telas".

9. **Link a partir de Perfil.** A tela Perfil ganha a seção "Open Finance", logo antes de "Avisos", com o link de ação "Eventos do Open Finance →" para `/perfil/eventos`.

10. **Logs.** Nenhum `console.*` novo. Nenhum log, mensagem de erro ou resposta traz payload do webhook, `itemId`, nome da instituição, saldo, identificador de conta ou a mensagem da exceção (RNF-04).

11. **Documentação.**
    - `docs/arquitetura/api.md`: as duas rotas novas na tabela, com os códigos de erro, e o contrato do `WebhookEventDto`.
    - `docs/arquitetura/modelo-de-dados.md`: seção nova `open_finance_webhook_events`, com as colunas, os estados, os `CHECK`s e o índice.
    - `docs/dominio/glossario.md`: seção "Open Finance: eventos do webhook e reprocessamento (SPEC-119)" com os nomes em inglês listados em "Decisões".
    - `docs/ux/telas-e-navegacao.md`: a linha de Perfil passa a citar o link para os eventos.
    - A story 9.7 recebe a atualização de sempre: critérios marcados, tarefas, arquivos alterados e evidências.

## Telas

### eventos-open-finance

**Rota:** `/perfil/eventos`

**O que aparece:**
- Abertura: link "← Voltar para o Perfil", título "Eventos do Open Finance" e a frase "Os 50 avisos mais recentes das suas instituições."
- Uma linha de lista por evento (`DESIGN.md`: texto à esquerda, estado à direita, divisor `--line2`, sem cartões nem selos coloridos):
  - à esquerda, o tipo do evento em português e o nome da instituição (`connectorName`, ou "Instituição sem nome");
  - à direita, o estado: "Processado", "Em processamento" ou "Falhou";
  - abaixo, em texto de apoio: "Recebido em 13/12/2026 às 14:05 · 2 tentativas" (data e hora em `America/Sao_Paulo`; "1 tentativa" no singular);
  - em evento `failed`, a frase do motivo e o botão secundário "Reprocessar".
- Tipos: `item/updated` "Atualização da conexão"; `item/created` "Conexão criada"; `item/error` "Erro na conexão"; `item/waiting_user_input` "Conexão aguardando você"; `item/login_succeeded` "Login confirmado"; qualquer outro, "Outro aviso". O texto bruto do evento não é exibido.
- Motivos: `rate-limited` "O Open Finance limitou as consultas. Tente mais tarde."; `provider-error` "O Open Finance respondeu com erro."; `item-not-found` "A conexão não existe mais na instituição."; `item-rejected` "A conexão não pertence a este ambiente."; `sync-failed` "Não foi possível concluir a sincronização."; `processing-timeout` "O processamento não terminou em 15 minutos."

**Ações:**
- "Reprocessar": desabilita o botão e mostra "Reprocessando…" enquanto espera. Com 200, troca a linha pelo evento devolvido (novo estado e tentativas). Com 409, mostra "Este evento não pode mais ser reprocessado." e recarrega a lista (`router.refresh()`). Com outro erro, mostra "Não foi possível reprocessar agora. Tente de novo." e mantém a linha.
- As mensagens ficam numa região `aria-live="polite"`, junto da linha.

**Estados:**

| Estado | Como chegar | Captura |
|---|---|---|
| padrao | Um evento `processed` e um `failed` (`provider-error`, 2 tentativas) de uma conexão do usuário | sim |
| vazio | Nenhum evento do usuário: "Nenhum evento recebido." e o link "Conectar uma instituição →" para `/carteira` | sim |

**Referência:** nenhuma

## Critérios de aceite

| ID | Critério | Verificação |
|---|---|---|
| CA1 | A migração nova aceita `failed`, cria `attempts` (padrão 1) e `last_error` com a lista fechada de códigos e o `CHECK` de coerência com `failed`, e cria o índice em `received_at`; eventos já gravados ficam com `attempts = 1` e `last_error = null` | integração (`apps/web/src/db/schema.test.ts`) |
| CA2 | `toWebhookErrorCode` devolve o código da tabela do passo 2 para cada exceção, e `sync-failed` para qualquer outra | unitário (`apps/web/src/server/open-finance/webhook-events.test.ts`) |
| CA3 | Webhook com `syncConnection` lançando erro grava `failed` com o código e as tentativas, não apaga a linha, registra `recordFailure` e continua respondendo 503 `aquisicao-falhou` | integração (`sync-job.test.ts`, banco de teste, Pluggy falsa) |
| CA4 | Nova entrega da Pluggy de um evento `failed`, ou `processing` com *claim* vencido (300 s), reivindica e processa o evento, somando uma tentativa; `processed` e `processing` dentro dos 300 s continuam `duplicate` | integração |
| CA5 | Evento em `processing` há 15 min ou mais aparece como `failed` / `processing-timeout` na listagem e aceita reprocessamento; com 14 min 59 s, aparece como `processing` e o reprocessamento responde 409 | integração (relógio por parâmetro) |
| CA6 | Reprocessar um evento `failed` roda o mesmo processamento do webhook: com a Pluggy falsa respondendo bem, responde 200 com `status: "processed"`, `attempts` somado e `lastError: null`, e `source_freshness` é atualizado como no webhook | integração |
| CA7 | Reprocessar um evento `processed` ou `processing` recente responde 409 `evento-nao-reprocessavel` sem chamar a Pluggy nem mudar a linha | integração |
| CA8 | Dois reprocessamentos simultâneos do mesmo evento: um responde 200 e o outro 409. Reprocessar de novo depois do sucesso responde 409. Em todos os casos, a contagem de investimentos e de posições da conexão é a mesma de antes. O executor antigo de um evento preso, ao terminar depois do novo *claim*, não muda o estado gravado pelo novo | integração (chamadas concorrentes) |
| CA9 | Sem sessão, as duas rotas respondem 401 sem tocar no banco; `eventId` inválido responde 400; evento inexistente, de outro usuário ou de conexão de outro ambiente responde 404 `evento-nao-encontrado`; sem credenciais da Pluggy, o reprocessamento responde 503 | unitário (`webhook-events.test.ts`, dependências falsas) + integração (dono e ambiente) + e2e (401 sem cookie) |
| CA10 | `GET /api/open-finance/eventos` devolve no máximo 50 eventos do usuário no ambiente configurado, do mais novo para o mais antigo, com os campos do passo 7 e sem `itemId`, `claimToken` nem payload | integração |
| CA11 | A tela lista tipo, instituição, recebido em, estado, tentativas e motivo; "Reprocessar" só aparece em evento que falhou; ao tocar, a linha mostra o novo estado e as tentativas; o 409 mostra a frase e recarrega; a lista vazia mostra a frase e o link | unitário (`apps/web/src/app/(app)/perfil/eventos/webhook-event-list.test.tsx`) |
| CA12 | Perfil mostra o link "Eventos do Open Finance →"; a tela abre logada, mostra um evento `failed` semeado e, ao tocar em "Reprocessar", a linha passa a mostrar 2 tentativas; sem sessão, `/perfil/eventos` redireciona para `/entrar` | e2e (`tests/e2e/zz-webhook-events.spec.ts`) |
| CA13 | Nenhum log, resposta ou coluna gravada contém payload, `itemId`, nome da instituição, saldo, identificador de conta ou a mensagem da exceção; `last_error` só guarda códigos da lista | unitário (espião em `console`, busca nas respostas) + integração (conteúdo da linha) |
| CA14 | `make lint`, `make test`, `make e2e` e `make screenshots` verdes, com `eventos-open-finance--padrao--{celular,computador}.png` e `eventos-open-finance--vazio--{celular,computador}.png` | comando |

**Casos adversariais:** chamada sem sessão (CA9), evento de outro usuário ou de outro ambiente (CA9), corrida entre reprocessamentos e com o executor antigo (CA8), reprocessar evento que não falhou (CA7), vazamento de dado da conta ou da exceção (CA13).

## Fora de escopo

- Reprocessamento automático com espera crescente: a sincronização periódica da 7.4 e as novas entregas da Pluggy já cobrem a recuperação.
- Varredura que grava `failed` nos eventos presos (a regra é de leitura).
- Mudar o tratamento de `LOGIN_ERROR` e `OUTDATED`: continuam `processed`, com o estado mostrado na Carteira.
- Tempo limite nas chamadas do `PluggyClient`.
- Paginação além dos 50 eventos, filtros e limpeza de eventos antigos.
- Eventos de `itemId` sem conexão do usuário: são ignorados pelo webhook e não aparecem na lista.

## Desenho técnico

**Arquivos:**
- `apps/web/src/db/schema.ts`, a migração `apps/web/drizzle/<próxima>_webhook_event_failures.sql` com o *snapshot* e o `_journal.json`, e `apps/web/src/db/schema.test.ts`
- `apps/web/src/server/open-finance/repository.ts`: `claimWebhookEvent` (reivindica também `failed` e soma `attempts`), `claimWebhookEventForReprocess`, `failWebhookEvent`, `findWebhookEventForUser`, `listWebhookEventsForUser`; remove `releaseWebhookEvent`
- `apps/web/src/server/open-finance/webhook.ts`: `processWebhookEvent` extraída de `handlePluggyWebhook`, que passa a usá-la
- `apps/web/src/server/open-finance/webhook-events.ts` (novo): `toWebhookErrorCode`, `effectiveWebhookEventStatus`, `toWebhookEventDto`, `handleListWebhookEvents`, `handleReprocessWebhookEvent`, `WEBHOOK_STUCK_AFTER_SECONDS`; e `webhook-events.test.ts`
- `apps/web/src/server/open-finance/session-webhook-events.ts` (novo): `loadSessionWebhookEvents`
- `apps/web/src/server/contracts/open-finance.ts`: `WebhookEventDto`, `WebhookEventsResponse`, `WebhookEventReprocessedResponse`, `webhookEventIdParamSchema` e o tipo dos códigos de erro novos
- `apps/web/src/app/api/open-finance/eventos/route.ts` (`GET`) e `apps/web/src/app/api/open-finance/eventos/[eventId]/reprocessar/route.ts` (`POST`), usando `openFinanceDeps(request)`
- `apps/web/src/app/(app)/perfil/eventos/page.tsx`, `webhook-event-list.tsx`, `webhook-event-list.test.tsx`, `webhook-events-text.ts` e o CSS do módulo, se preciso
- `apps/web/src/app/(app)/perfil/page.tsx` e `perfil-text.ts` (seção "Open Finance")
- `apps/web/src/server/open-finance/webhook.test.ts` e `sync-job.test.ts` (os testes do `releaseWebhookEvent` passam a verificar `failed`)
- `tests/e2e/helpers/open-finance.ts` (semear conexão e evento), `tests/e2e/zz-webhook-events.spec.ts` e `tests/e2e/telas/webhook-events.spec.ts`
- `tests/e2e/run.mjs`: `PLUGGY_API_BASE_URL` apontando para um endereço local que recusa conexão, para o reprocessamento do e2e falhar rápido e sem rede externa
- `docs/arquitetura/api.md`, `docs/arquitetura/modelo-de-dados.md`, `docs/dominio/glossario.md`, `docs/ux/telas-e-navegacao.md` e a story 9.7

**Decisões:**
- **Falha grava `failed` em vez de apagar a linha.** O motivo e as tentativas ficam visíveis. Para não perder a retentativa automática da Pluggy, o *claim* do webhook passa a aceitar `failed`. Isso muda o comportamento do CA15 da SPEC-85 ("falha transitória libera o claim"): a liberação passa a ser a reivindicação de um evento `failed`, com o mesmo efeito para a Pluggy.
- **Evento preso: 15 min, aplicados na leitura.** A story pede 15 min. O código atual já considera abandonado um *claim* com 300 s ou mais, mas só para uma nova entrega da Pluggy. Os dois prazos convivem: 300 s para a Pluggy reivindicar, 15 min para o evento aparecer como falha e aceitar o reprocessamento manual. Como a regra é de leitura, o `GET` não escreve, e o *claim* do reprocessamento já inclui a condição de forma atômica.
- **Códigos curtos em inglês, numa lista fechada com `CHECK`.** Seguem o padrão dos valores do banco (`processing`, `plan-available`). A tela traduz cada código para uma frase. A mensagem da exceção nunca é guardada: o sistema anterior gravava o texto bruto do erro, o que pode vazar identificadores.
- **`LOGIN_ERROR` e `OUTDATED` continuam `processed`.** O processamento funcionou; reprocessar não resolve uma conexão que pede novo login. O caminho para isso é o "Reconectar" da Carteira.
- **Dono e ambiente pela conexão.** A tabela de eventos não tem `user_id`. O dono é o da conexão com o mesmo `item_id` no ambiente configurado, como o webhook já faz para despachar. Por isso eventos de `itemId` desconhecido não aparecem na lista. Não há coluna nova de usuário.
- **404 igual para inexistente, de outro usuário e de outro ambiente.** Não revela a existência do evento.
- **200 com o evento relido, mesmo quando o reprocessamento falha.** A tela só precisa trocar a linha. 409 fica reservado para "não reprocessável", como pede a story.
- **Caminhos em português, sob `/api/open-finance/`.** Seguem `conexoes`, `investimentos` e `POST /api/plano/fechamentos/:competence/reabrir`.
- **Nomes em inglês (glossário):** evento do webhook → `webhookEvent`; falhou → `"failed"`; tentativas → `attempts`; último erro → `lastError` (`last_error`); evento preso → `processing-timeout` (`WEBHOOK_STUCK_AFTER_SECONDS`); processamento comum → `processWebhookEvent`; marcar falha → `failWebhookEvent`; reprocessar → `claimWebhookEventForReprocess` e `handleReprocessWebhookEvent`; lista de eventos → `listWebhookEventsForUser`, `handleListWebhookEvents` e `WebhookEventList`; códigos `rate-limited`, `provider-error`, `item-not-found`, `item-rejected` e `sync-failed`.
