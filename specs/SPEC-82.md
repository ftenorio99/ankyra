# SPEC-82: feat: porta o cliente, a conexão e a persistência do agregador para investimentos

**Issue:** #82 · **PRD:** F11 (RF-15) · **Fonte do escopo:** `docs/stories/7.1.portar-cliente-agregador.story.md` · **Classe:** implementacao-complexa · **Tamanho:** G
**Status:** rascunho · **Atualizada em:** 2026-12-04

## Contexto

O épico 7 (Open Finance, F11/RF-15) traz posições automáticas a partir das instituições do usuário, mantendo a revisão humana do mapeamento. O ADR 0005 posicionou a entrada manual no MVP e a sincronização por Open Finance no épico 7, atrás da mesma interface de posições. A `visao-geral.md` define: *"novo adaptador de posições atrás de `savePositions`; nada muda no núcleo"*. O código a portar vem do sistema anterior (`paridade-risco-mobile`, hoje em `blackboxinovacao-tech/paridade-risco-mobile`), conforme `docs/arquitetura/reaproveitamento.md` (ADR 0001: portar por cópia seletiva). Esta issue entrega a primeira fatia: o cliente do agregador, o fluxo mínimo de conexão e a persistência — **sem** mapeamento (7.2), tela de revisão (7.3) ou sincronização periódica/webhook (7.4).

## Objetivo

O app passa a permitir que o usuário conecte uma instituição financeira por Open Finance (Pluggy), com um fluxo mínimo funcional de conexão, e persiste a conexão e os itens de investimento — sem indicar importação concluída antes de a aquisição estar efetivamente concluída.

## Comportamento esperado

1. O usuário, autenticado, inicia a conexão a partir da Carteira (ações de posições).
2. O backend gera um Connect Token de escopo restrito, emitido com `clientUserId` (identificador opaco do usuário da sessão), e o entrega ao cliente — nunca `clientId`/`clientSecret`.
3. O cliente abre o widget nativo da Pluggy com o token; o usuário escolhe a instituição e consente.
4. Ao concluir, o `onSuccess` do widget devolve o `itemId`; o cliente o envia ao backend.
5. O backend consulta `GET /items/{id}`, **valida a propriedade** (o `clientUserId` do item bate com o usuário da sessão) e persiste a conexão.
6. Só quando o item está em estado final de sucesso (`UPDATED`), o backend busca os investimentos (todas as páginas) e os persiste na **mesma transação** da conexão. Caso contrário, persiste só a conexão, marcando a aquisição como pendente.
7. A interface distingue **conexão criada** de **aquisição concluída** e trata os estados: carregando, conectando, sucesso, pendente, cancelado e erro.

### Estados oficiais do Item (Pluggy) usados

`UPDATED` (coleta concluída), `UPDATING` (em processamento), `WAITING_USER_INPUT` (aguarda MFA), `WAITING_USER_ACTION` (aguarda ação no dispositivo), `LOGIN_ERROR` (credenciais inválidas) e `OUTDATED` (erro na última execução, retentável). O `executionStatus` acompanha (`SUCCESS`, `PARTIAL_SUCCESS`, `ERROR`, `USER_AUTHORIZATION_PENDING`, …). Aquisição concluída = `status` `UPDATED`.

### Casos-limite e de erro

| Situação | Comportamento |
|---|---|
| Credenciais do agregador ausentes no ambiente | A rota de token responde "agregador não configurado"; nada é registrado como conexão. |
| Token expirado (30 min) ou inválido | O widget não abre; a interface mostra erro, sem persistir. |
| Usuário fecha o widget sem concluir (`onClose`) | Nenhuma conexão é persistida; a interface volta ao estado inicial. |
| `onError` (falha ou `USER_AUTHORIZATION_PENDING`) | A interface mostra erro/autorização pendente; nunca "importado". |
| `itemId` inexistente, malformado ou de outro `clientUserId` | `POST /conexoes` responde erro; nada é persistido. |
| Item em `UPDATING`/`WAITING_*`/`LOGIN_ERROR`/`OUTDATED` | Conexão persistida com `imported = false` e 0 investimentos; a interface indica "aguardando dados". |
| Busca ou persistência dos investimentos falha (com item `UPDATED`) | Nada é persistido (transação); a rota responde erro — sem falso sucesso. |
| Item `UPDATED` sem investimentos na instituição | Sucesso com 0 investimentos (vazio legítimo), `imported = true`. |
| Reenvio do mesmo `itemId` | Upsert idempotente; a conexão e os investimentos são atualizados, sem duplicar. |
| Investimento sem `id` na resposta | O item é ignorado; a linha não é gravada. |

## Telas

### conectar-instituicao

**Rota:** `/carteira` (ação "Sincronizar"/"Conectar instituição", dentro das ações de posições)

**O que aparece:**
- Ação "Conectar instituição" junto às posições, usando os tokens e componentes de `DESIGN.md`.
- O widget da Pluggy (`react-pluggy-connect`) aberto em modal durante a conexão.
- Após concluir: o nome da instituição (conector) e o estado — "dados importados" ou "aguardando dados do provedor".

**Ações:**
- "Conectar instituição" → busca o Connect Token no backend e abre o widget.
- Concluir o consentimento → envia o `itemId` ao backend e fecha o modal.
- Fechar o modal sem concluir → volta ao estado inicial.

**Estados:**

| Estado | Como chegar | Captura |
|---|---|---|
| padrao | Sem conexão: a ação "Conectar instituição" visível | sim |
| conectando | Widget aberto após obter o token | não — estado efêmero |
| sucesso | `onSuccess` processado e aquisição concluída (`imported = true`) | sim |
| pendente | Conexão criada mas item ainda processando (`imported = false`) | sim |
| erro | `onError` (falha ou token inválido) | sim |
| cancelado | `onClose` sem concluir | sim |

**Referência:** nenhuma

## Critérios de aceite

| ID | Critério | Verificação |
|---|---|---|
| CA1 | `POST /api/open-finance/token` autenticado devolve `{ connectToken }` de escopo restrito (o `accessToken` da Pluggy), sem expor `clientId`/`clientSecret`. | unitário |
| CA2 | Sem `PLUGGY_CLIENT_ID`/`PLUGGY_CLIENT_SECRET` no ambiente, a rota de token responde "agregador não configurado" e não registra conexão. | unitário |
| CA3 | O Connect Token é emitido com `options.clientUserId` = identificador opaco do usuário da sessão. | unitário |
| CA4 | `POST /api/open-finance/conexoes` consulta o item e recusa (`422`, nada persistido) quando `item.clientUserId` difere do usuário da sessão ou é nulo. | unitário |
| CA5 | A conexão persistida guarda `item_id`, `connector_id`, `connector_name`, `status`, `execution_status`, `consent_expires_at` e `environment`. | unitário |
| CA6 | Com `status = UPDATED`, a conexão e os investimentos são persistidos numa única transação, e a resposta devolve `imported = true`. | unitário |
| CA7 | Com `status = UPDATED`, se a busca ou a persistência dos investimentos falhar, nada é persistido e a rota responde erro (sem falso sucesso). | unitário |
| CA8 | Reenviar o mesmo `itemId` não duplica conexão nem investimentos (upsert por `item_id` e por `connection_id + source_investment_id`). | unitário |
| CA9 | `itemId` malformado ou inexistente no agregador é recusado com erro, sem persistir. | unitário |
| CA10 | Com `status` diferente de `UPDATED`, a conexão é persistida com `imported = false` e 0 investimentos; a resposta não indica importação concluída. | unitário |
| CA11 | Conversão monetária: valor em reais → centavos inteiros com arredondamento "meio para longe de zero"; ausente → `null` (não 0); negativo → item rejeitado; overflow de centavos → item rejeitado; moeda não-BRL → `null` e item marcado. | unitário (com vetores) |
| CA12 | `quantity` preserva a precisão fracionária (`numeric`), sem conversão a centavos. | unitário |
| CA13 | A busca de investimentos percorre todas as páginas (até `next` nulo). | unitário |
| CA14 | O fluxo mostra `padrao`, `conectando`, `sucesso`, `pendente`, `erro` e `cancelado`; o cancelamento (`onClose`) não persiste nada. | e2e (widget controlado) |
| CA15 | `onError` (inclusive `USER_AUTHORIZATION_PENDING`) é apresentado como erro/autorização pendente, nunca como importação concluída. | e2e |
| CA16 | As rotas de token e de conexões exigem sessão; sem sessão respondem `401` e nada é gravado. | e2e |
| CA17 | Nenhum log ou mensagem de erro expõe valores financeiros, payload bruto ou credenciais. | unitário (e leitura) |
| CA18 | `connections.environment` distingue sandbox de produção e é gravado no ato da conexão; o mapeamento (7.2) filtra por ambiente. | unitário |
| CA19 | As respostas HTTP não expõem a lista completa de investimentos (apenas contagem e resumo da conexão). | unitário (e leitura) |

**Casos adversariais não aplicáveis:** abuso de limite — não há regra de quantidade nesta fatia (usuário único; o token é de 30 min e escopado pelo provedor); os demais casos (item de outro usuário, entrada inválida, sessão ausente, duplo envio) são cobertos por CA4, CA9, CA16 e CA8.

## Fora de escopo

- Mapeamento automático dos investimentos para as seis classes (story 7.2, RN-13).
- Tela de revisão de mapeamento (story 7.3).
- Sincronização periódica, webhook e frescor (story 7.4).
- Preço médio e quantidade vindos da instituição para o imposto (story 7.5).
- Tela completa de gerenciamento de instituições.
- Outros produtos financeiros (contas, cartões, empréstimos, transações).

## Desenho técnico

**Arquivos e módulos:**

- `apps/web/src/db/schema.ts`: novas tabelas `connections` e `investments`; nova migração.
- `apps/web/src/server/open-finance/config.ts`: lê as credenciais do ambiente (novo).
- `apps/web/src/server/open-finance/client.ts`: cliente Pluggy (auth, connect token, `getItem`, `listInvestments`), portado e adaptado, com `fetch` injetável (novo).
- `apps/web/src/server/open-finance/money.ts`: conversão dos valores do provedor para centavos (novo, reusa as convenções de `packages/core/src/money.ts`).
- `apps/web/src/server/open-finance/repository.ts`: upsert de conexão e de investimentos, numa transação (novo).
- `apps/web/src/server/open-finance/connection.ts`: caso de uso — `itemId` → valida propriedade → persiste conexão → se `UPDATED`, busca e persiste investimentos (novo).
- `apps/web/src/server/open-finance/handlers.ts` + `deps.ts`: handlers das rotas (novo).
- `apps/web/src/server/contracts/open-finance.ts`: esquemas Zod das rotas (novo).
- `apps/web/src/app/api/open-finance/token/route.ts` e `apps/web/src/app/api/open-finance/conexoes/route.ts` (novos).
- `apps/web/src/app/(app)/carteira/`: componente cliente `connect-institution.tsx` (carrega o widget dinamicamente) e ajuste das ações de posições.
- `docs/dominio/glossario.md`: registra os nomes novos em inglês (`connection`, `investment`, `connectToken`).

**Dados:**

- `connections`: `id` (uuid, PK), `user_id` (text, FK), `item_id` (text, único), `environment` (text, `sandbox`|`production`), `connector_id` (text, nulo), `connector_name` (text, nulo), `status` (text), `execution_status` (text, nulo), `consent_expires_at` (timestamptz, nulo), `created_at`, `updated_at`.
- `investments`: `id` (uuid, PK), `connection_id` (uuid, FK → `connections`), `user_id` (text, FK), `source_investment_id` (text), `code` (text, nulo), `isin` (text, nulo), `name` (text), `type` (text, nulo), `subtype` (text, nulo), `quantity` (numeric, nulo), `balance_cents` (bigint, nulo), `amount_original_cents` (bigint, nulo), `currency_code` (text, nulo), `observed_at` (timestamptz), `created_at`, `updated_at`. Índice único em `(connection_id, source_investment_id)`. **Sem `raw_data`** (ver decisões).
- Migração nova, sem alterar `positions` nem `month_closes`.

**Interfaces:**

- `POST /api/open-finance/token` — autenticado, sem corpo. Resposta `200 { connectToken: string }` (o `accessToken` da Pluggy); `503 { erro: { codigo: "agregador-nao-configurado", mensagem } }` sem credenciais; `401` sem sessão.
- `POST /api/open-finance/conexoes` — autenticado, corpo `{ itemId: string }` (uuid). Resposta `201 { connection: { id, connectorName, status, executionStatus }, imported: boolean, investments: number }`; `422` para `itemId` malformado ou item de outro usuário; `502` quando o agregador não reconhece o item; `503` quando a aquisição falha; `401` sem sessão. O envelope de erro segue `docs/arquitetura/api.md`.

**Decisões:**

- Agregador = Pluggy — `reaproveitamento.md` nomeia a integração Pluggy como origem do adaptador (recomendação da triagem). Alternativa: Belvo/Celcoin.
- Fluxo de conexão pelo widget `react-pluggy-connect` com `onSuccess`/`onError`/`onClose` — caminho nativo da Pluggy; o webhook (7.4) trará a notificação confiável. Alternativa: webhook nesta fatia (escopo da 7.4).
- Propriedade do item por `clientUserId` — o Connect Token é emitido com `options.clientUserId` (identificador opaco da sessão) e o backend confere `item.clientUserId` antes de persistir; existência do `itemId` não basta (a chave de API alcança qualquer item da aplicação). Alternativa: confiar só no `itemId`.
- Persistência atômica quando há aquisição — com `status = UPDATED`, conexão e investimentos entram na mesma transação; falha na busca/persistência não persiste nada (sem falso sucesso). Estado parcial **explícito e recuperável** apenas quando o item ainda não está `UPDATED` (conexão com status, `imported = false`), recuperado por reenvio idempotente do `itemId`. Alternativa: gravar a conexão e depois os investimentos em transações separadas — admite estado parcial sem sinal.
- Conversão monetária por `roundHalfAwayFromZero` — centavos inteiros (ADR 0007 e `packages/core/src/money.ts`), rejeitando negativos e overflow, `null` para ausente e para moeda não-BRL. Alternativa: `numeric(20,4)` do sistema anterior (contraria o ADR 0007).
- Sem `raw_data` — os dados normalizados (`code`, `isin`, `name`, `quantity`, `balance_cents`, `amount_original_cents`) bastam para o mapeamento (RN-13) e a persistência fica mínima. Alternativa: guardar o payload bruto (mais dado sensível sem necessidade nesta fatia).
- Credenciais em variáveis de ambiente — usuário único (ADR 0009). Alternativa: tabela de credenciais por usuário.
- Cliente HTTP próprio com validação Zod — "fontes externas não são confiáveis" (RNF-03). Alternativa: `pluggy-sdk` de servidor.
- Aquisição restrita a investimentos — só `GET /investments` é chamado; o Connect Token **não** solicita `products` (SCR). Alternativa: coletar todos os produtos.
- Segregação por `environment` — uma instância usa um ambiente (`PLUGGY_ENVIRONMENT`), e `connections.environment` é a chave de segregação para o mapeamento futuro.

**Fontes da documentação:**

- Pluggy — Item lifecycle (`docs.pluggy.ai/en/docs/connections/item-lifecycle`): status `UPDATED`/`UPDATING`/`WAITING_USER_INPUT`/`WAITING_USER_ACTION`/`LOGIN_ERROR`/`OUTDATED`; `executionStatus` (`SUCCESS`, `PARTIAL_SUCCESS`, `ERROR`, `USER_AUTHORIZATION_PENDING`).
- Pluggy — `pluggy-sdk` 0.90.0 (`item.d.ts`): o objeto Item tem `clientUserId`, `status`, `executionStatus`, `connector`, `consentExpiresAt`.
- Pluggy — Create Connect Token (`docs.pluggy.ai/en/reference/auth/connect-token-create`): `options.clientUserId`, token de 30 min.
- Pluggy — Connect Widget (`docs.pluggy.ai/en/docs/connect-widget/environments`): `onSuccess({ item })`, `onError`, `onClose`; callbacks para UX, webhooks para integridade.
- `react-pluggy-connect` 2.12.0 (npm) — componente React; uso em Next.js exige carregamento dinâmico em componente cliente.
- `packages/core/src/money.ts` — `Cents`, `assertCents`, `roundHalfAwayFromZero`.
- Repositório de origem `blackboxinovacao-tech/paridade-risco-mobile` — `apps/api/src/lib/pluggy/{client,config,repository,sync}.ts` e `apps/api/src/db/schema.ts`.
- gh 2.106.0 — `gh issue view --help`, `gh issue comment --help`, `gh issue edit --help`, `gh api --help`.

**ADR:** `docs/adr/0010-agregador-open-finance-pluggy.md`

## Testes

- **Obrigatórios (sem credenciais Pluggy):**
  - Unitário (`make test`): cliente com `fetch` injetado (sucesso, erro HTTP, resposta inválida); handlers com deps injetadas (mock do cliente e do repositório); repositório contra o banco de teste (`getDb()`, como `repository.test.ts` de posições); conversão monetária pura com vetores.
  - Ponta a ponta (`make e2e`): fluxo de conexão com o widget **substituído por um duplo controlado** (test seam) e as rotas de token/conexões mockadas, para exercitar deterministicamente `onSuccess`/`onError`/`onClose` e os estados `padrao`/`conectando`/`sucesso`/`pendente`/`erro`/`cancelado` (CA14–CA16), sem depender do provedor.
- **Complementar (condicionado ao sandbox real):** fluxo real contra conector sandbox da Pluggy, com credenciais de sandbox, registrado com evidência própria; se não executado, marcado **"não executado"**, nunca "aprovado".
- **Vetores de conversão (novos, não normativos):** `10.00 → 1000`; `10.005 → 1001`; `10.004 → 1000`; `null → null`; `-1.00 → rejeitado`; `0 → 0`; `"USD" → null (não convertido)`. Nenhum teste altera `config/metodologia-v1.json` nem `docs/dominio/vetores-de-teste.md`.

## Passos de produção

- Configurar em produção `PLUGGY_CLIENT_ID`, `PLUGGY_CLIENT_SECRET` e `PLUGGY_ENVIRONMENT=production` (item de runbook executado pelo usuário; nenhum CA depende dele).
- A migração nova roda pelo fluxo normal de deploy; não há passo manual de dados.

## Riscos e dúvidas

- O `onSuccess` do widget não garante integridade (o usuário pode fechar a página antes); a 7.4 mitiga com webhook.
- A conexão real exige credenciais Pluggy; o e2e obrigatório usa o duplo controlado, e o sandbox real é complementar.
- `USER_AUTHORIZATION_PENDING` deixa o item "conectado, pendente" até a autorização no dispositivo; a aquisição fica para reenvio ou para a 7.4.

## Histórico

- 2026-12-04: criação.
- 2026-12-04: ajuste após revisão humana (R01–R09) — propriedade do item por `clientUserId`; persistência atômica; política de conversão monetária; estados oficiais do Item e sinalização de aquisição; testes independentes do provedor; segregação de ambientes; sem `raw_data`; contrato `connectToken`; vínculo da story à issue.
