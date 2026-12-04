# SPEC-82: feat: porta o cliente, a conexão e a persistência do agregador para investimentos

**Issue:** #82 · **PRD:** F11 (RF-15) · **Fonte do escopo:** `docs/stories/7.1.portar-cliente-agregador.story.md` · **Classe:** implementacao-complexa · **Tamanho:** G
**Status:** rascunho · **Atualizada em:** 2026-12-04

## Contexto

O épico 7 (Open Finance, F11/RF-15) traz posições automáticas a partir das instituições do usuário, mantendo a revisão humana do mapeamento. O ADR 0005 posicionou a entrada manual no MVP e a sincronização por Open Finance no épico 7, atrás da mesma interface de posições. A `visao-geral.md` define: *"novo adaptador de posições atrás de `savePositions`; nada muda no núcleo"*. O código a portar vem do sistema anterior (`paridade-risco-mobile`, hoje em `blackboxinovacao-tech/paridade-risco-mobile`), conforme `docs/arquitetura/reaproveitamento.md` (ADR 0001: portar por cópia seletiva). Esta issue entrega a primeira fatia: o cliente do agregador, o fluxo mínimo de conexão e a persistência — **sem** mapeamento (7.2), tela de revisão (7.3) ou sincronização periódica/webhook (7.4).

## Objetivo

O app passa a permitir que o usuário conecte uma instituição financeira por Open Finance (Pluggy), com um fluxo mínimo funcional de conexão, e persiste a conexão e os itens de investimento — distinguindo coleta completa, parcial, falha e carteira vazia, sem indicar importação concluída antes da aquisição efetiva.

## Comportamento esperado

1. O usuário, autenticado, inicia a conexão a partir da Carteira (ações de posições).
2. O backend gera um Connect Token de escopo restrito, emitido com `clientUserId` (identificador opaco da sessão), e o entrega ao cliente — nunca `clientId`/`clientSecret`.
3. O cliente abre o widget nativo da Pluggy com o token; o usuário escolhe a instituição e consente.
4. Ao concluir, o `onSuccess` devolve o `itemId`; o cliente o envia ao backend.
5. O backend consulta `GET /items/{id}`, valida a **propriedade** (`item.clientUserId`) e a **origem** (`item.connector.isSandbox`), e persiste a conexão com `status`, `execution_status` e `investments_collected`.
6. Só quando a coleta do produto **investimentos** está confirmada (ver "Estados oficiais"), o backend busca os investimentos e os persiste na **mesma transação** da conexão. Caso contrário, persiste só a conexão com `imported = false`.
7. A interface distingue **conexão criada** de **aquisição concluída** e trata: carregando, conectando, sucesso, parcial, pendente, erro e cancelado; uma conexão pendente pode ser re-sincronizada.

### Estados oficiais do Item (Pluggy) e aquisição

| `status` | `executionStatus` | Resultado |
|---|---|---|
| `UPDATED` | `SUCCESS` | coleta completa → buscar investimentos, `imported = true` |
| `UPDATED` | `PARTIAL_SUCCESS` | `statusDetail.investments.isUpdated === true` → buscar investimentos, `imported = true`; `false` → não importar (`imported = false`, parcial) |
| `UPDATING` | — | pendente (processando) |
| `WAITING_USER_INPUT` / `WAITING_USER_ACTION` | — | pendente (aguarda usuário/MFA) |
| qualquer | `USER_AUTHORIZATION_PENDING` | pendente (autorização no dispositivo) |
| `LOGIN_ERROR` | — | **erro** (reconectar credenciais; não é pendente) |
| `OUTDATED` | — | **erro** (retentável; não é pendente) |

`imported` é **derivado** de `investments_collected` (coluna persistida): `true` quando o produto investimentos foi coletado, `false` quando falhou no parcial, `null` nos demais. `imported = investments_collected === true`.

### Casos-limite e de erro

| Situação | Comportamento |
|---|---|
| Credenciais do agregador ausentes | A rota de token responde "agregador não configurado"; nada registrado. |
| Token expirado (30 min) ou inválido | O widget não abre; erro, sem persistir. |
| Usuário fecha o widget (`onClose`) | Nada é persistido; a interface volta ao estado inicial. |
| `onError` (falha ou `USER_AUTHORIZATION_PENDING`) | Erro/autorização pendente; nunca "importado". |
| `itemId` inexistente, malformado ou de outro `clientUserId` | Erro; nada persistido. |
| Item com `connector.isSandbox` incompatível com `PLUGGY_ENVIRONMENT` | Erro (`422`); nada persistido. |
| `LOGIN_ERROR` / `OUTDATED` | Conexão persistida em estado de **erro**; a interface pede reconexão/retentativa, sem importar. |
| `UPDATING`/`WAITING_*`/`USER_AUTHORIZATION_PENDING` | Conexão persistida com `imported = false`; interface "aguardando dados". |
| `PARTIAL_SUCCESS` com `investments.isUpdated = false` | `imported = false`; interface "alguns dados indisponíveis". |
| Busca ou persistência dos investimentos falha (coleta confirmada) | Transação desfeita; nada persistido; estado anterior preservado; erro (sem falso sucesso). |
| Coleta confirmada, mas instituição sem investimentos | Sucesso com 0 investimentos (vazio legítimo), `imported = true`. |
| Reenvio do mesmo `itemId` | Upsert idempotente; re-substitui os investimentos da conexão, preservando consistência. |
| Investimento sem `id`, com valor negativo ou com overflow de centavos | Item **rejeitado** e contado em `rejected` (não omitido em silêncio). |

## Telas

### conectar-instituicao

**Rota:** `/carteira` (ação "Conectar instituição"/"Sincronizar", dentro das ações de posições)

**O que aparece:**
- Ação "Conectar instituição" junto às posições, com os tokens/componentes de `DESIGN.md`.
- O widget da Pluggy (`react-pluggy-connect`) em modal durante a conexão.
- Após concluir: nome da instituição (conector) e o estado — "dados importados", "aguardando dados" ou "erro".
- Em estado pendente ou de erro: a ação "Sincronizar novamente".

**Ações:**
- "Conectar instituição" → busca o Connect Token e abre o widget.
- Concluir o consentimento → envia o `itemId` e fecha o modal.
- "Sincronizar novamente" (pendente/erro) → reenvia o `itemId` e re-busca os investimentos.
- Fechar o modal sem concluir → volta ao estado inicial.

**Estados:**

| Estado | Como chegar | Captura |
|---|---|---|
| padrao | Sem conexão: ação "Conectar instituição" visível | sim |
| conectando | Widget aberto após obter o token | não — estado efêmero |
| sucesso | Aquisição concluída (`imported = true`) | sim |
| parcial | `PARTIAL_SUCCESS` com investimentos não coletados | sim |
| pendente | `UPDATING`/`WAITING_*`/`USER_AUTHORIZATION_PENDING` | sim |
| erro | `onError`, `LOGIN_ERROR` ou `OUTDATED` | sim |
| cancelado | `onClose` sem concluir | sim |

**Referência:** nenhuma

## Critérios de aceite

| ID | Critério | Verificação |
|---|---|---|
| CA1 | `POST /api/open-finance/token` autenticado devolve `{ connectToken }` (o `accessToken` da Pluggy), sem expor `clientId`/`clientSecret`. | unitário |
| CA2 | Sem `PLUGGY_CLIENT_ID`/`PLUGGY_CLIENT_SECRET`, a rota de token responde "agregador não configurado". | unitário |
| CA3 | O Connect Token é emitido com `options.clientUserId` = identificador opaco da sessão. | unitário |
| CA4 | `POST /api/open-finance/conexoes` recusa (`422`) item com `clientUserId` diferente da sessão ou nulo. | unitário |
| CA5 | A conexão persistida guarda `item_id`, `connector_id`, `connector_name`, `status`, `execution_status`, `consent_expires_at`, `environment` e `investments_collected`. | unitário |
| CA6 | `imported` é derivado: `true` com `status=UPDATED` e coleta do produto investimentos confirmada (`SUCCESS`, ou `PARTIAL_SUCCESS` com `statusDetail.investments.isUpdated=true`); `false` no parcial com investimentos não coletados; `null`/`false` nos demais. | unitário |
| CA7 | Com coleta confirmada, conexão e investimentos entram numa única transação; falha na busca/persistência desfaz tudo e preserva o estado anterior (reenvio). | unitário contra o banco de teste real |
| CA8 | Reenviar o mesmo `itemId` não duplica (upsert por `item_id` e `connection_id + source_investment_id`). | unitário |
| CA9 | `itemId` malformado ou inexistente é recusado, sem persistir. | unitário |
| CA10 | `UPDATING`/`WAITING_*`/`USER_AUTHORIZATION_PENDING` → conexão persistida com `imported=false`; `LOGIN_ERROR`/`OUTDATED` → estado de **erro** (não "pendente"), sem importar. | unitário |
| CA11 | Conversão monetária decimal-exata (meio para longe de zero, sem ponto flutuante): `1.005 → 101`, `10.005 → 1001`, `10.004 → 1000`; ausente → `null`; negativo/overflow → rejeitado e contado; não-BRL → `null` com `currency_code` preenchido. | unitário (com vetores) |
| CA12 | `quantity` preserva precisão fracionária (`numeric`), sem conversão a centavos. | unitário |
| CA13 | A busca de investimentos pagina por `page`/`pageSize`/`totalPages` (páginas 1..`totalPages`), não por cursor. | unitário |
| CA14 | O fluxo mostra `padrao`, `conectando`, `sucesso`, `parcial`, `pendente`, `erro` e `cancelado`; cancelamento (`onClose`) não persiste; estado pendente oferece "Sincronizar novamente" e sobrevive a reload. | e2e (widget controlado) |
| CA15 | `USER_AUTHORIZATION_PENDING` é apresentado como pendente, nunca como importação concluída. | e2e |
| CA16 | As rotas exigem sessão real; sem sessão respondem `401` (testado contra a rota real, sem mock de autenticação). | e2e |
| CA17 | Nenhum log ou mensagem de erro expõe valores financeiros, payload bruto ou credenciais. | unitário (e leitura) |
| CA18 | `connections.environment` é derivado de `item.connector.isSandbox`; item incompatível com `PLUGGY_ENVIRONMENT` é rejeitado (inclusive por acesso direto à API); reenvio com conflito de ambiente é rejeitado. | unitário |
| CA19 | As respostas HTTP não expõem a lista completa de investimentos (só contagem e resumo da conexão). | unitário (e leitura) |

**Casos adversariais não aplicáveis:** abuso de limite — não há regra de quantidade nesta fatia (usuário único; token de 30 min escopado; risco residual documentado em Riscos); os demais casos (item de outro usuário, entrada inválida, sessão ausente, duplo envio) são cobertos por CA4, CA9, CA16 e CA8.

## Fora de escopo

- Mapeamento automático dos investimentos para as seis classes (story 7.2, RN-13).
- Tela de revisão de mapeamento (story 7.3).
- Sincronização periódica automática, webhook e frescor (story 7.4). A re-sincronização manual ("Sincronizar novamente") **está** no escopo.
- Preço médio e quantidade vindos da instituição para o imposto (story 7.5).
- Tela completa de gerenciamento de instituições.
- Outros produtos financeiros (contas, cartões, empréstimos, transações).

## Desenho técnico

**Arquivos e módulos:**

- `apps/web/src/db/schema.ts`: novas tabelas `connections` e `investments`; nova migração.
- `apps/web/src/server/open-finance/config.ts`: credenciais e ambiente (novo).
- `apps/web/src/server/open-finance/client.ts`: cliente Pluggy (auth, connect token, `getItem`, `listInvestments`), com `fetch` injetável (novo).
- `apps/web/src/server/open-finance/money.ts`: conversão decimal-exata para centavos (novo; política "meio para longe de zero", sem reutilizar a função privada de `packages/core`).
- `apps/web/src/server/open-finance/repository.ts`: upsert de conexão e investimentos em transação (novo).
- `apps/web/src/server/open-finance/connection.ts`: caso de uso — `itemId` → valida propriedade e origem → classifica a aquisição → persiste conexão e, se coletado, investimentos (novo).
- `apps/web/src/server/open-finance/handlers.ts` + `deps.ts`: handlers (novo).
- `apps/web/src/server/contracts/open-finance.ts`: esquemas Zod (novo).
- `apps/web/src/app/api/open-finance/token/route.ts`, `.../conexoes/route.ts` (POST) e `.../conexoes/route.ts` (GET, leitura do estado) (novos).
- `apps/web/src/app/(app)/carteira/`: componente cliente `connect-institution.tsx` (widget dinâmico) e ações de posições.
- `docs/dominio/glossario.md`: registra os nomes novos em inglês.

**Dados:**

- `connections`: `id` (uuid, PK), `user_id` (text, FK), `item_id` (text, único), `environment` (text, `sandbox`|`production`, derivado), `connector_id` (text, nulo), `connector_name` (text, nulo), `status` (text), `execution_status` (text), `investments_collected` (boolean, nulo), `consent_expires_at` (timestamptz, nulo), `created_at`, `updated_at`. **Sem coluna `imported`** (derivado).
- `investments`: `id` (uuid, PK), `connection_id` (uuid, FK), `user_id` (text, FK), `source_investment_id` (text), `code` (text, nulo), `isin` (text, nulo), `name` (text), `type` (text, nulo), `subtype` (text, nulo), `quantity` (numeric, nulo), `balance_cents` (bigint, nulo), `amount_original_cents` (bigint, nulo), `currency_code` (text, nulo), `observed_at` (timestamptz), `created_at`, `updated_at`. Índice único em `(connection_id, source_investment_id)`. **Sem `raw_data`**.
- Migração nova, sem alterar `positions` nem `month_closes`.

**Interfaces:**

- `POST /api/open-finance/token` — autenticado. Resposta `200 { connectToken: string }`; `503 { erro: { codigo: "agregador-nao-configurado", mensagem } }`; `401` sem sessão.
- `POST /api/open-finance/conexoes` — autenticado, corpo `{ itemId: string }`. Resposta `201 { connection: { id, connectorName, status, executionStatus }, imported: boolean, investments: number, rejected: number }`; `422` para `itemId` malformado, item de outro usuário ou ambiente incompatível; `502` quando o agregador não reconhece o item; `503` quando a aquisição falha; `401` sem sessão. `imported` é derivado de `investments_collected`.
- `GET /api/open-finance/conexoes` — autenticado. Resposta `200 { connection: { id, connectorName, status, executionStatus, imported } | null }` (o estado atual, para a interface após reload). `401` sem sessão.

**Decisões:**

- Agregador = Pluggy — `reaproveitamento.md` nomeia a integração Pluggy como origem (recomendação da triagem). Alternativa: Belvo/Celcoin.
- Propriedade por `clientUserId` — token emitido com `options.clientUserId` e conferência server-side. Alternativa: confiar só no `itemId`.
- Origem por `connector.isSandbox` — `environment` é derivado do conector (não da config local); item incompatível com `PLUGGY_ENVIRONMENT` é rejeitado, e `includeSandbox` no widget vale só em sandbox. Alternativa: confiar na config local.
- Aquisição gated por `statusDetail` — `imported` depende da coleta do produto investimentos (não só de `status=UPDATED`); `LOGIN_ERROR`/`OUTDATED` são erro, não pendência. Alternativa: tratar todo `status != UPDATED` como pendente.
- Persistência atômica — conexão+investimentos na mesma transação quando a coleta é confirmada; falha desfaz tudo e preserva o anterior. Alternativa: transações separadas.
- Conversão decimal-exata — centavos por aritmética decimal (meio para longe de zero), não `value * 100` em ponto flutuante. Alternativa: `Math.round(value * 100)` (falha em `1.005`).
- Sem `raw_data` — dados normalizados bastam para o mapeamento (RN-13). Alternativa: guardar payload bruto.
- Paginação por `page`/`pageSize`/`totalPages` — o endpoint `GET /investments` é por página, não por cursor. Alternativa: cursor (`next`).
- Credenciais em variáveis de ambiente — usuário único (ADR 0009). Alternativa: tabela por usuário.
- Cliente HTTP próprio com Zod — RNF-03. Alternativa: `pluggy-sdk`.
- Re-sincronização manual no escopo — "Sincronizar novamente" para recuperar pendência; automático/polling fica na 7.4. Alternativa: adiar toda a recuperação para a 7.4.

**Fontes da documentação:**

- Pluggy — Item lifecycle (`docs.pluggy.ai/en/docs/connections/item-lifecycle`): status e `executionStatus`.
- Pluggy — Errors & validations (`docs.pluggy.ai/en/docs/connections/errors-validations`): `UPDATED` + `PARTIAL_SUCCESS` + `statusDetail`; `LOGIN_ERROR`/`OUTDATED` não importam.
- Pluggy — `pluggy-sdk` 0.90.0 (`item.d.ts`): `clientUserId`, `status`, `executionStatus`, `connector`, `statusDetail.investments.isUpdated`.
- Pluggy — List investments (`docs.pluggy.ai/en/reference/investment/investments-list`): `page`/`pageSize`/`total`/`totalPages`; campos do investimento (`balance`, `currencyCode`, `quantity`, `amountOriginal`).
- Pluggy — List connectors (`docs.pluggy.ai/en/reference/connector/connectors-list`): `connector.isSandbox`.
- Pluggy — Connect Widget (`docs.pluggy.ai/en/docs/connect-widget/environments`): ambiente único, `includeSandbox`.
- Pluggy — Create Connect Token (`docs.pluggy.ai/en/reference/auth/connect-token-create`): `options.clientUserId`, token de 30 min.
- `react-pluggy-connect` 2.12.0 (npm); `packages/core/src/money.ts` (`Cents`, `assertCents`, política de arredondamento); `blackboxinovacao-tech/paridade-risco-mobile` (`apps/api/src/lib/pluggy/*`, `apps/api/src/db/schema.ts`); gh 2.106.0.

**ADR:** `docs/adr/0010-agregador-open-finance-pluggy.md`

## Testes

- **Obrigatórios (sem credenciais Pluggy):**
  - Unitário (`make test`): cliente com `fetch` injetado; handlers com deps injetadas; repositório contra o banco de teste real (`getDb()`) — incluindo **falha no meio da transação e verificação de que o estado anterior é preservado** (CA7); conversão monetária pura com vetores (CA11/CA12); classificação da aquisição a partir de `status`/`executionStatus`/`statusDetail` (CA6/CA10); segregação por `isSandbox` (CA18).
  - Ponta a ponta (`make e2e`): fluxo com o widget substituído por duplo controlado e as rotas de token/conexões **reais** para os estados, mas com **autenticação real** testada por acesso sem sessão à rota real (CA16); `onSuccess`/`onError`/`onClose` simulados deterministicamente (CA14/CA15).
- **Complementar (condicionado ao sandbox real):** fluxo real contra conector sandbox, com credenciais, evidência própria; se não executado, marcado **"não executado"**, nunca "aprovado".
- **Vetores de conversão (novos, não normativos):** `1.005 → 101`; `10.005 → 1001`; `10.004 → 1000`; `0 → 0`; `null → null`; `-1.00 → rejeitado`; `"USD" → null (não convertido)`. Nenhum teste altera `config/metodologia-v1.json` nem `docs/dominio/vetores-de-teste.md`.

## Passos de produção

- Configurar em produção `PLUGGY_CLIENT_ID`, `PLUGGY_CLIENT_SECRET` e `PLUGGY_ENVIRONMENT=production` (runbook do usuário; nenhum CA depende dele).
- A migração nova roda pelo fluxo normal de deploy.

## Riscos e dúvidas

- O `onSuccess` do widget não garante integridade (o usuário pode fechar a página antes); a 7.4 mitiga com webhook.
- **Risco residual de emissão de tokens:** a rota de token exige sessão e emite token de 30 min escopado, mas não há limite de quantidade por endpoint (o `rate_limit` existente cobre login). Aceito nesta fatia (usuário único, token curto e de baixo valor); mitigação mínima, se desejada: reusar o mecanismo de `rate_limit` ou um intervalo mínimo entre emissões.
- `USER_AUTHORIZATION_PENDING` deixa o item pendente até a autorização no dispositivo.

## Histórico

- 2026-12-04: criação.
- 2026-12-04: ajuste após 1ª revisão (R01–R09) — propriedade por `clientUserId`; persistência atômica; conversão monetária; estados oficiais; testes independentes do provedor; segregação; sem `raw_data`; contrato `connectToken`; vínculo da story.
- 2026-12-04: ajuste após 2ª revisão (B01–B03, A01–A05) — aquisição gated por `statusDetail` e `investments_collected` (B01/A02); paginação por `page`/`totalPages` (B02); origem por `connector.isSandbox` (B03); conversão decimal-exata e tratamento explícito de rejeições (A01); testes contra banco real e rota real (A03); re-sincronização manual e leitura de estado (A04); risco residual de emissão de tokens (A05).
