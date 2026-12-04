# SPEC-82: feat: porta o cliente, a conexão e a persistência do agregador para investimentos

**Issue:** #82 · **PRD:** F11 (RF-15) · **Fonte do escopo:** `docs/stories/7.1.portar-cliente-agregador.story.md` · **Classe:** implementacao-complexa · **Tamanho:** G
**Status:** rascunho · **Atualizada em:** 2026-12-04

## Contexto

O épico 7 (Open Finance, F11/RF-15) traz posições automáticas a partir das instituições do usuário, mantendo a revisão humana do mapeamento. O ADR 0005 posicionou a entrada manual no MVP e a sincronização por Open Finance no épico 7, atrás da mesma interface de posições. A `visao-geral.md` define: *"novo adaptador de posições atrás de `savePositions`; nada muda no núcleo"*. O código a portar vem do sistema anterior (`paridade-risco-mobile`, hoje em `blackboxinovacao-tech/paridade-risco-mobile`), conforme `docs/arquitetura/reaproveitamento.md` (ADR 0001: portar por cópia seletiva). Esta issue entrega a primeira fatia: o cliente do agregador, o fluxo mínimo de conexão e a persistência — **sem** mapeamento (7.2), tela de revisão (7.3) ou sincronização periódica/webhook (7.4).

## Objetivo

O app passa a permitir que o usuário conecte uma ou mais instituições financeiras por Open Finance (Pluggy), com fluxo mínimo funcional, e persiste cada conexão e seus investimentos — distinguindo coleta completa, parcial, falha e carteira vazia, sem indicar importação concluída antes da aquisição efetiva e sem substituir dados válidos por uma importação incompleta.

## Comportamento esperado

1. O usuário, autenticado, inicia a conexão a partir da Carteira (ações de posições).
2. O backend gera um Connect Token de escopo restrito, emitido com `clientUserId` (identificador opaco da sessão), e o entrega ao cliente — nunca `clientId`/`clientSecret`.
3. O cliente abre o widget nativo da Pluggy; o usuário escolhe a instituição e consente.
4. Ao concluir, o `onSuccess` devolve o `itemId`; o cliente o envia ao backend.
5. O backend consulta `GET /items/{id}`, valida a **propriedade** (`item.clientUserId`) e a **origem** (`item.connector.isSandbox`), e persiste a conexão.
6. Só quando a coleta do produto **investimentos** está confirmada (ver "Estados oficiais"), o backend busca os investimentos e os persiste na **mesma transação** da conexão, marcando `imported`. Caso contrário, persiste só a conexão.
7. A interface lista as conexões (mínimo) e trata: carregando, conectando, sucesso, parcial, pendente, erro e cancelado; uma conexão pendente pode ser **re-sincronizada** e uma com credenciais inválidas, **reconectada**.

### Estados oficiais do Item (Pluggy) e aquisição

| `status` | `executionStatus` | Resultado |
|---|---|---|
| `UPDATED` | `SUCCESS` | coleta completa → buscar investimentos, `imported = true` |
| `UPDATED` | `PARTIAL_SUCCESS` | `statusDetail.investments.isUpdated === true` → buscar investimentos, `imported = true`; `false` → não importar (parcial) |
| `UPDATING` | — | pendente (processando) |
| `WAITING_USER_INPUT` / `WAITING_USER_ACTION` | — | pendente (aguarda usuário/MFA) |
| qualquer | `USER_AUTHORIZATION_PENDING` | pendente (autorização no dispositivo) |
| `LOGIN_ERROR` | — | **erro** (reconectar credenciais; não é pendente) |
| `OUTDATED` | — | **erro** (retentável; não é pendente) |

`imported` é um **booleano persistido** em `connections` que representa a **existência do último conjunto válido** de investimentos (ou carteira legitimamente vazia): fica `true` apenas numa aquisição completa (coleta confirmada e nenhum rejeitado) e **nunca volta a `false`** — uma tentativa posterior parcial, pendente ou malsucedida não o apaga. O **resultado da tentativa atual** também é **persistido** em `connections` como `last_acquired` (a última tentativa adquiriu por completo?) e `last_rejected` (quantos registros foram rejeitados), além de devolvido na resposta do POST como `acquired`/`rejected` — assim sobrevive ao reload e a interface distingue o último conjunto válido da tentativa atual. `imported`, `last_acquired` e `last_rejected` são a mesma fonte para banco, GET e interface (inclusive após reload).

### Operações manuais (delimitação)

| Operação | O que faz | Onde |
|---|---|---|
| Conectar | token novo + consentimento → nova conexão | 7.1 |
| Sincronizar novamente (reconsulta) | re-POST do `itemId` → relê o item e re-busca os investimentos já coletados | 7.1 |
| Reconectar (credenciais inválidas) | valida propriedade e ambiente do item **antes** de emitir token escopado ao `itemId` + consentimento | 7.1 |
| Solicitar nova coleta ao provedor (`PATCH /items/{id}`) | dispara nova sincronização no provedor | **7.4** |

### Casos-limite e de erro

| Situação | Comportamento |
|---|---|
| Credenciais do agregador ausentes | A rota de token responde "agregador não configurado"; nada registrado. |
| Token expirado (30 min) ou inválido | O widget não abre; erro, sem persistir. |
| Usuário fecha o widget (`onClose`) | Nada é persistido; a interface volta ao estado inicial. |
| `onError` (falha ou `USER_AUTHORIZATION_PENDING`) | Erro/autorização pendente; nunca "importado". |
| `itemId` inexistente, malformado ou de outro `clientUserId` | Erro; nada persistido. |
| Item com `connector.isSandbox` incompatível com `PLUGGY_ENVIRONMENT` | Erro (`422`); nada persistido. |
| Item com `connector.isSandbox` ausente, `null` ou de tipo inválido | Erro (`422`); a origem desconhecida não é assumida como produção (falha segura). |
| `LOGIN_ERROR` | Conexão em **erro**; a interface oferece "Reconectar". |
| `OUTDATED` | Conexão em **erro**; "Sincronizar novamente" (reconsulta). |
| `UPDATING`/`WAITING_*`/`USER_AUTHORIZATION_PENDING` | Conexão persistida com `imported = false`; "aguardando dados". |
| `PARTIAL_SUCCESS` com `investments.isUpdated = false` | `imported = false`; "alguns dados indisponíveis". |
| Busca ou persistência dos investimentos falha (coleta confirmada) | Conjunto anterior preservado; a tentativa é registrada (`last_acquired = false`, `last_rejected = 0`) antes do erro (`503`), sem falso sucesso. |
| Coleta confirmada, mas instituição sem investimentos | `imported = true` com 0 investimentos (vazio legítimo). |
| Aquisição com rejeições (registros inválidos) | **Não substitui** o último conjunto válido; `imported` permanece; a tentativa é registrada com `last_acquired = false` e `last_rejected > 0`; a resposta informa `acquired = false` e `rejected`. |
| Reenvio do mesmo `itemId` | Upsert idempotente; re-substitui os investimentos apenas em aquisição completa; `userId` e `environment` não são sobrescritos (conflito rejeitado). |
| Investimento sem `id`, com valor negativo ou com overflow | Rejeitado e contado em `rejected` (não omitido em silêncio). |

## Telas

### conectar-instituicao

**Rota:** `/carteira` (ações de posições)

**O que aparece:**
- Ação "Conectar instituição" e a lista mínima das conexões existentes (nome da instituição + estado), usando `DESIGN.md`.
- O widget da Pluggy em modal durante a conexão ou reconexão.
- Por conexão em pendência: ação "Sincronizar novamente"; em `LOGIN_ERROR`: ação "Reconectar".

**Ações:**
- "Conectar instituição" → busca o Connect Token e abre o widget.
- Concluir o consentimento → envia o `itemId` e fecha o modal.
- "Sincronizar novamente" → re-POST do `itemId` daquela conexão.
- "Reconectar" → POST `/token` com o `itemId` da conexão e reabre o widget.
- Fechar o modal sem concluir → volta ao estado inicial.

**Estados:**

| Estado | Como chegar | Captura |
|---|---|---|
| padrao | Sem conexões: ação "Conectar instituição" visível | sim |
| lista | Uma ou mais conexões listadas com estado | sim |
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
| CA3 | O token é emitido com `options.clientUserId`; com `itemId` no corpo (reconexão), o backend valida propriedade (`clientUserId`) e ambiente (`connector.isSandbox`) do item **antes** de emitir o token (não autorizado ou ambiente incompatível → `422`). | unitário |
| CA4 | `POST /api/open-finance/conexoes` recusa (`422`) item com `clientUserId` diferente da sessão ou nulo. | unitário |
| CA5 | A conexão persistida guarda `item_id`, `connector_id`, `connector_name`, `status`, `execution_status`, `imported`, `environment` e `consent_expires_at`. | unitário |
| CA6 | `imported` (persistido) representa a existência do **último conjunto válido**: fica `true` só na aquisição completa e nunca volta a `false`; o resultado da tentativa atual vem em `acquired`/`rejected` e é **persistido** como `last_acquired`/`last_rejected` (sobrevive ao reload), sem apagar o conjunto válido. | unitário |
| CA7 | Aquisição completa substitui os investimentos numa única transação (`acquired = true`); falha na busca ou na gravação, ou rejeições (`rejected > 0`), não substituem o último conjunto válido, deixam `imported` inalterado e registram `last_acquired = false`/`last_rejected` (`acquired = false`) — inclusive quando a gravação transacional falha, registrando o resultado malsucedido se o banco continuar operacional. | unitário contra o banco de teste real |
| CA8 | Reenviar o mesmo `itemId` é idempotente (upsert por `item_id` e `connection_id + source_investment_id`). | unitário |
| CA9 | `itemId` malformado ou inexistente é recusado, sem persistir. | unitário |
| CA10 | `UPDATING`/`WAITING_*`/`USER_AUTHORIZATION_PENDING` → pendente; `LOGIN_ERROR`/`OUTDATED` → **erro** (não pendente), sem importar. | unitário |
| CA11 | Conversão monetária decimal-exata ("meio para longe de zero"): `1.005 → 101`, `10.005 → 1001`, `10.004 → 1000`; valor ausente → `null`; negativo/overflow/malformado (`"-"`, `"."`, `"-."`) → rejeitado e contado; moeda `BRL` explícita → convertida; moeda estrangeira válida → preserva `currency_code` com valores `null`; moeda ausente ou inválida → rejeitada e contada (nunca assumida BRL). | unitário (com vetores) |
| CA12 | `quantity` preserva precisão fracionária (`numeric`), sem conversão a centavos. | unitário |
| CA13 | A busca de investimentos pagina por `page`/`pageSize`/`totalPages` (páginas 1..`totalPages`), não por cursor, e valida metadados, totais, consistência entre páginas e identidades dos registros antes de substituir o conjunto válido (incompletude é falha, preservando o conjunto anterior). | unitário |
| CA14 | O fluxo lista múltiplas conexões e mostra `padrao`, `lista`, `conectando`, `sucesso`, `parcial`, `pendente`, `erro` e `cancelado`; pendente oferece "Sincronizar novamente", `LOGIN_ERROR` oferece "Reconectar"; o estado sobrevive a reload. | e2e (widget controlado) |
| CA15 | `USER_AUTHORIZATION_PENDING` é apresentado como pendente, nunca como importação concluída. | e2e |
| CA16 | As rotas exigem sessão real; sem sessão respondem `401` (contra a rota real, sem mock de autenticação). | e2e |
| CA17 | Nenhum log ou mensagem de erro expõe valores financeiros, payload bruto ou credenciais. | unitário (e leitura) |
| CA18 | `connections.environment` é derivado de `item.connector.isSandbox`; item incompatível com `PLUGGY_ENVIRONMENT` é rejeitado (inclusive via API direta); origem ausente/`null`/tipo inválido é rejeitada (falha segura); `userId` e `environment` não são sobrescritos no reenvio (conflito rejeitado, inclusive sob concorrência). | unitário |
| CA19 | `GET /conexoes` lista apenas identificadores, estado e o resultado da última tentativa por conexão (sem investimentos); `POST /conexoes` devolve só contagens, nunca a lista completa. | unitário (e leitura) |

**Casos adversariais não aplicáveis:** abuso de limite — não há regra de quantidade nesta fatia (usuário único; token de 30 min escopado; risco residual em Riscos); os demais casos (item de outro usuário, entrada inválida, sessão ausente, duplo envio) são cobertos por CA4, CA9, CA16 e CA8.

## Fora de escopo

- Mapeamento automático dos investimentos para as seis classes (story 7.2, RN-13).
- Tela de revisão de mapeamento (story 7.3).
- Sincronização periódica automática, **nova coleta ao provedor (`PATCH /items`), polling e webhook** (story 7.4). A re-sincronização manual ("Sincronizar novamente") e a reconexão **estão** no escopo.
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
- `apps/web/src/server/open-finance/connection.ts`: caso de uso — `itemId` → valida propriedade/origem → classifica a aquisição → persiste conexão e, se completa, substitui investimentos (novo).
- `apps/web/src/server/open-finance/handlers.ts` + `deps.ts`: handlers (novo).
- `apps/web/src/server/contracts/open-finance.ts`: esquemas Zod (novo).
- `apps/web/src/app/api/open-finance/token/route.ts` (POST), `.../conexoes/route.ts` (POST e GET) (novos).
- `apps/web/src/app/(app)/carteira/`: componente cliente `connect-institution.tsx` (widget dinâmico) e ações de posições.
- `docs/dominio/glossario.md`: registra os nomes novos em inglês.

**Dados:**

- `connections`: `id` (uuid, PK), `user_id` (text, FK), `item_id` (text, único), `environment` (text, derivado de `isSandbox`), `connector_id` (text, nulo), `connector_name` (text, nulo), `status` (text), `execution_status` (text), `imported` (boolean, default `false`), `last_acquired` (boolean, default `false`), `last_rejected` (integer, default `0`), `consent_expires_at` (timestamptz, nulo), `created_at`, `updated_at`.
- `investments`: `id` (uuid, PK), `connection_id` (uuid, FK), `user_id` (text, FK), `source_investment_id` (text), `code` (text, nulo), `isin` (text, nulo), `name` (text), `type` (text, nulo), `subtype` (text, nulo), `quantity` (numeric, nulo), `balance_cents` (bigint, nulo), `amount_original_cents` (bigint, nulo), `currency_code` (text, nulo), `observed_at` (timestamptz), `created_at`, `updated_at`. Índice único em `(connection_id, source_investment_id)`. **Sem `raw_data`**.
- Migração nova, sem alterar `positions` nem `month_closes`.

**Interfaces:**

- `POST /api/open-finance/token` — autenticado, corpo opcional `{ itemId?: string }`. Com `itemId`, o backend valida propriedade (`clientUserId`) e ambiente (`connector.isSandbox`) do item **antes** de emitir o token (`422` se não autorizado ou incompatível). Resposta `200 { connectToken: string }`; `422`/`503`/`401` conforme o caso.
- `POST /api/open-finance/conexoes` — autenticado, corpo `{ itemId: string }`. Resposta `201 { connection: { id, connectorName, status, executionStatus }, imported: boolean, acquired: boolean, investments: number, rejected: number }`; `422` (item malformado, de outro usuário ou ambiente incompatível); `502` (agregador não reconhece); `503` (aquisição falhou); `401` sem sessão.
- `GET /api/open-finance/conexoes` — autenticado. Resposta `200 { connections: [{ id, itemId, connectorName, status, executionStatus, imported, lastAcquired, lastRejected }] }` (lista mínima, possivelmente vazia). `401` sem sessão.

**Decisões:**

- Agregador = Pluggy — `reaproveitamento.md` (recomendação da triagem). Alternativa: Belvo/Celcoin.
- Propriedade por `clientUserId`; origem por `connector.isSandbox` — validações server-side; `environment` derivado do conector; **origem ausente/`null`/tipo inválido é rejeitada** (falha segura, nunca assumida como produção). Alternativas: confiar em `itemId` ou na config local.
- Aquisição gated por `statusDetail` — `imported` depende da coleta do produto investimentos; `LOGIN_ERROR`/`OUTDATED` são erro. Alternativa: tratar `status != UPDATED` como pendente.
- `imported` **persistido** (último conjunto válido, nunca volta a `false`) e `last_acquired`/`last_rejected` **persistidos** (resultado da tentativa atual, sobrevivem ao reload) — separa a existência do conjunto válido do resultado da tentativa, distinguíveis também após reload. `acquired`/`rejected` continuam na resposta do POST. Alternativa: um único flag que confunde os dois, ou resultado apenas transitório.
- **Preservação do último conjunto válido** — aquisição com rejeições não substitui os investimentos; direcionamento de negócio para evitar falso sucesso integral. Alternativa: substituir parcialmente.
- **Imutabilidade da identidade e do ambiente** — no upsert por `itemId`, `userId` e `environment` não são sobrescritos; conflito de propriedade ou ambiente é rejeitado (inclusive sob concorrência), preservando a conexão e os investimentos existentes. Alternativa: sobrescrever silenciosamente.
- Persistência atômica — conexão+investimentos na mesma transação. Alternativa: transações separadas.
- Conversão decimal-exata; sem `raw_data`; paginação por `page`/`totalPages` com **validação de completude** (metadados, totais, consistência entre páginas e identidades) antes de substituir o conjunto; credenciais em env; cliente HTTP próprio com Zod.
- Moeda **conservadora** (RNF-03): só `BRL` explícito é convertido; moeda estrangeira válida é preservada pelo `currency_code` sem conversão; moeda ausente ou inválida é rejeitada e contada — nunca assumida como BRL, porque uma instituição brasileira pode entregar ativos em moeda estrangeira.
- Widget: `includeSandbox` segue `PLUGGY_ENVIRONMENT` (conectores de teste aparecem em sandbox).
- Múltiplas conexões — `GET /conexoes` lista, `POST /token` aceita `itemId` para reconexão; re-sincronizar ≠ reconectar ≠ nova coleta (7.4).

**Fontes da documentação:**

- Pluggy — Item lifecycle (`docs.pluggy.ai/en/docs/connections/item-lifecycle`); Errors & validations (`docs.pluggy.ai/en/docs/connections/errors-validations`); `pluggy-sdk` 0.90.0 (`item.d.ts`: `clientUserId`, `statusDetail.investments.isUpdated`, `connector`); List investments (`docs.pluggy.ai/en/reference/investment/investments-list`: `page`/`pageSize`/`totalPages`); List connectors (`docs.pluggy.ai/en/reference/connector/connectors-list`: `isSandbox`); Connect Widget (`docs.pluggy.ai/en/docs/connect-widget/environments`: ambiente único, `includeSandbox`); Create Connect Token (`docs.pluggy.ai/en/reference/auth/connect-token-create`: `options.clientUserId`, `itemId` para atualização).
- `react-pluggy-connect` 2.12.0 (npm); `packages/core/src/money.ts` (`Cents`, `assertCents`); `blackboxinovacao-tech/paridade-risco-mobile`; gh 2.106.0.

**ADR:** `docs/adr/0010-agregador-open-finance-pluggy.md`

## Testes

- **Obrigatórios (sem credenciais Pluggy):**
  - Unitário (`make test`): cliente com `fetch` injetado; handlers com deps injetadas; repositório contra o banco de teste real (`getDb()`) — incluindo **falha no meio da transação e rejeições que não substituem o último válido** (CA7); conversão monetária com vetores (CA11/CA12); classificação da aquisição (CA6/CA10); segregação por `isSandbox` (CA18); **testes negativos da reconexão** (token com `itemId` de outro usuário ou ambiente incompatível → `422`, sem token) (CA3); **origem ausente/`null`/tipo inválido rejeitada** (CR01/CA18); **conflito de propriedade/ambiente no reenvio rejeitado e conexão/investimentos preservados** (CR02/CA18); **persistência de `last_acquired`/`last_rejected` após reload** (CR03/CA6); **paginação incompleta (página vazia, metadados divergentes, identidades duplicadas) como falha, preservando o conjunto anterior** (CR04/CA13).
  - Ponta a ponta (`make e2e`): fluxo com widget substituído por duplo controlado, múltiplas conexões listadas, "Sincronizar novamente" e "Reconectar"; **autenticação real** testada por acesso sem sessão à rota real (CA16).
- **Complementar (condicionado ao sandbox real):** fluxo real contra conector sandbox, com credenciais, evidência própria; se não executado, marcado **"não executado"**, nunca "aprovado".
- **Vetores de conversão (novos, não normativos):** `1.005 → 101`; `10.005 → 1001`; `10.004 → 1000`; `0 → 0`; `null → null`; `-1.00 → rejeitado`; `"USD" → null (não convertido)`; moeda ausente ou inválida → rejeitado. Nenhum teste altera `config/metodologia-v1.json` nem `docs/dominio/vetores-de-teste.md`.

## Passos de produção

- Configurar em produção `PLUGGY_CLIENT_ID`, `PLUGGY_CLIENT_SECRET` e `PLUGGY_ENVIRONMENT=production` (runbook do usuário; nenhum CA depende dele).
- A migração nova roda pelo fluxo normal de deploy.

## Riscos e dúvidas

- O `onSuccess` do widget não garante integridade (o usuário pode fechar a página antes); a 7.4 mitiga com webhook.
- **Risco residual de emissão de tokens:** a rota de token exige sessão e emite token de 30 min escopado, mas não há limite de quantidade por endpoint (o `rate_limit` existente cobre login). Documentado para decisão humana; sem infraestrutura adicional nesta issue.
- `USER_AUTHORIZATION_PENDING` deixa o item pendente até a autorização no dispositivo.

## Histórico

- 2026-12-04: criação.
- 2026-12-04: ajuste após 1ª revisão (R01–R09).
- 2026-12-04: ajuste após 2ª revisão (B01–B03, A01–A05).
- 2026-12-04: ajuste após 3ª revisão (P01–P03) — múltiplas conexões com listagem mínima (P01); `imported` persistido e preservação do último conjunto válido diante de rejeições (P02); delimitação reconsulta×reconexão×nova coleta (P03).
- 2026-12-04: aprovação humana (commit 8eae24d) com duas ressalvas incorporadas — validação de propriedade/ambiente antes da emissão do token de reconexão; separação entre `imported` (último conjunto válido) e `acquired`/`rejected` (tentativa atual).
- 2026-12-04: ajuste após revisão independente do PR #100 (CR01–CR09) — origem desconhecida rejeitada (falha segura, CR01); imutabilidade de `userId`/`environment` no reenvio sob concorrência (CR02); `last_acquired`/`last_rejected` persistidos, sobrevivendo ao reload (CR03); validação de completude da paginação (CR04); `includeSandbox` pelo ambiente (CR05); sanitização do `onError` (CR06); `"-"`/`"."`/`"-."` rejeitados e decisão de assumir BRL documentada (CR07); falha ao listar conexões não vira ausência (CR08); `findConnectionByItemId` removido (CR09).
- 2026-12-04: fechamento da revisão independente (F01–F02) — F01: a falha na gravação transacional também registra `last_acquired = false` (melhor esforço, sem tocar no conjunto válido; banco indisponível é limitação documentada), rejeições visíveis na primeira aquisição e `acquired`/`rejected` usados na conexão inicial e na reconexão; F02: política conservadora de moeda — só `BRL` explícito converte, moeda estrangeira válida preserva o código, moeda ausente/inválida é rejeitada (nunca assumida BRL).
