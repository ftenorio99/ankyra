# SPEC-82: feat: porta o cliente, a conexão e a persistência do agregador para investimentos

**Issue:** #82 · **PRD:** F11 (RF-15) · **Fonte do escopo:** `docs/stories/7.1.portar-cliente-agregador.story.md` · **Classe:** implementacao-complexa · **Tamanho:** G
**Status:** rascunho · **Atualizada em:** 2026-12-04

## Contexto

O épico 7 (Open Finance, F11/RF-15) traz posições automáticas a partir das instituições do usuário, mantendo a revisão humana do mapeamento. O ADR 0005 posicionou a entrada manual no MVP e a sincronização por Open Finance no épico 7, atrás da mesma interface de posições. A `visao-geral.md` ("Evolução prevista") define: *"novo adaptador de posições atrás de `savePositions`; nada muda no núcleo"*. O código a portar vem do sistema anterior (`paridade-risco-mobile`, hoje em `blackboxinovacao-tech/paridade-risco-mobile`), conforme `docs/arquitetura/reaproveitamento.md` (ADR 0001: portar por cópia seletiva). Esta issue entrega a primeira fatia: o cliente do agregador, o fluxo mínimo de conexão e a persistência — **sem** mapeamento (7.2), tela de revisão (7.3) ou sincronização periódica/webhook (7.4).

## Objetivo

O app passa a permitir que o usuário conecte uma instituição financeira por Open Finance (Pluggy), com um fluxo mínimo funcional de conexão, e persiste a conexão e os itens de investimento sincronizados.

## Comportamento esperado

1. O usuário, autenticado, inicia a conexão a partir da Carteira (ações de posições).
2. O backend gera um Connect Token de escopo restrito e o entrega ao cliente (nunca `clientId`/`clientSecret`).
3. O cliente abre o widget nativo da Pluggy com o token; o usuário escolhe a instituição e consente.
4. Ao concluir, o `onSuccess` do widget devolve o `itemId`; o cliente o envia ao backend.
5. O backend valida o item (`GET /items/{id}`), persiste a conexão e busca e persiste os investimentos (`GET /investments`).
6. A interface reflete os estados: carregando, conectando, sucesso, cancelado e erro.

### Casos-limite e de erro

| Situação | Comportamento |
|---|---|
| Credenciais do agregador ausentes no ambiente | A rota de token responde com "agregador não configurado" (código próprio); nada é registrado como conexão. |
| Token expirado (30 min) ou inválido | O widget não abre; a interface mostra erro, sem persistir. |
| Usuário fecha o widget sem concluir (`onClose`) | Nenhuma conexão é persistida; a interface volta ao estado inicial. |
| `onError` (falha ou `USER_AUTHORIZATION_PENDING`) | A interface mostra a mensagem de erro; `USER_AUTHORIZATION_PENDING` é sinalizado como "autorização pendente na instituição", não como sucesso. |
| `itemId` inexistente, de outro item ou malformado | `POST /conexoes` responde com erro; nada é persistido. |
| Reenvio do mesmo `itemId` | Upsert idempotente: a conexão e os investimentos são atualizados, sem duplicar. |
| Investimento sem `id` na resposta do agregador | O item é ignorado (registro de erro em `raw_data` não ocorre; a linha não é gravada). |

## Telas

### conectar-instituicao

**Rota:** `/carteira` (ação "Sincronizar"/"Conectar instituição", dentro das ações de posições)

**O que aparece:**
- Ação "Conectar instituição" (ou "Sincronizar") junto às posições, usando os tokens e componentes de `DESIGN.md`.
- O widget da Pluggy (`react-pluggy-connect`) aberto em modal durante a conexão.
- Após o sucesso: indicação da instituição conectada (nome do conector e data).

**Ações:**
- "Conectar instituição" → busca o Connect Token no backend e abre o widget.
- Concluir o consentimento no widget → envia o `itemId` ao backend e fecha o modal.
- Fechar o modal sem concluir → volta ao estado inicial.

**Estados:**

| Estado | Como chegar | Captura |
|---|---|---|
| padrao | Sem conexão: a ação "Conectar instituição" visível | sim |
| conectando | Widget aberto após obter o token | não — estado efêmero |
| sucesso | `onSuccess` processado e conexão persistida | sim |
| erro | `onError` (falha ou token inválido) | sim |
| cancelado | `onClose` sem concluir | sim |

**Referência:** nenhuma

## Critérios de aceite

| ID | Critério | Verificação |
|---|---|---|
| CA1 | `POST /api/open-finance/token` autenticado devolve um Connect Token de escopo restrito (somente `accessToken`), sem expor `clientId`/`clientSecret`. | unitário |
| CA2 | Sem `PLUGGY_CLIENT_ID`/`PLUGGY_CLIENT_SECRET` no ambiente, a rota de token responde com erro de "agregador não configurado" e não registra conexão. | unitário |
| CA3 | `POST /api/open-finance/conexoes` com `itemId` válido consulta `GET /items/{id}`, persiste a conexão e busca e persiste os investimentos do item. | unitário (cliente com `fetch` injetado) |
| CA4 | A conexão persistida guarda `item_id`, `connector_id`, `connector_name`, `status` e `consent_expires_at` vindos do item. | unitário |
| CA5 | Cada investimento persistido guarda `code`, `isin`, `name`, `quantity`, `balance_cents` e `amount_original_cents`, com valores monetários em centavos inteiros (ADR 0007). | unitário |
| CA6 | Reenviar o mesmo `itemId` não duplica conexão nem investimentos (upsert por `item_id` e por `connection_id + source_investment_id`). | unitário |
| CA7 | `itemId` malformado ou que não existe no agregador é recusado com erro, sem persistir conexão ou investimentos. | unitário |
| CA8 | O fluxo de conexão mostra os estados `padrao`, `conectando`, `sucesso`, `erro` e `cancelado`, e o cancelamento (`onClose`) não persiste nada. | e2e |
| CA9 | `onError` (inclusive `USER_AUTHORIZATION_PENDING`) é apresentado como erro/autorização pendente, nunca como sucesso. | e2e |
| CA10 | A rota de token e a de conexões exigem sessão válida; sem sessão respondem 401 e nada é gravado. | e2e |
| CA11 | Nenhum log ou mensagem de erro expõe valores financeiros, `raw_data` ou credenciais. | unitário (e leitura) |

**Casos adversariais não aplicáveis:** ID de outro usuário na URL/API — o app é de usuário único (ADR 0009) e as rotas derivam o usuário da sessão, sem `id` de usuário na entrada; abuso de limite — a rota de token emite um token por chamada com validade de 30 min no provedor, sem limite próprio a proteger nesta fatia.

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
- `apps/web/src/server/open-finance/client.ts`: cliente Pluggy (auth, connect token, `getItem`, `listInvestments`), portado e adaptado (novo).
- `apps/web/src/server/open-finance/repository.ts`: upsert de conexão e de investimentos (novo).
- `apps/web/src/server/open-finance/connection.ts`: caso de uso — `itemId` → valida → persiste conexão → busca e persiste investimentos (novo).
- `apps/web/src/server/open-finance/handlers.ts` + `deps.ts`: handlers das rotas (novo).
- `apps/web/src/server/contracts/open-finance.ts`: esquemas Zod das rotas (novo).
- `apps/web/src/app/api/open-finance/token/route.ts` e `apps/web/src/app/api/open-finance/conexoes/route.ts` (novos).
- `apps/web/src/app/(app)/carteira/`: componente cliente `connect-institution.tsx` que abre o widget (novo) e ajuste das ações de posições.
- `docs/dominio/glossario.md`: registra os nomes novos em inglês (`connection`, `investment`, `connectToken`).

**Dados:**

- `connections`: `id` (uuid, PK), `user_id` (text, FK), `item_id` (text, único), `environment` (text, default `sandbox`), `connector_id` (text, nulo), `connector_name` (text, nulo), `status` (text, default `UNKNOWN`), `consent_expires_at` (timestamptz, nulo), `created_at`, `updated_at`.
- `investments`: `id` (uuid, PK), `connection_id` (uuid, FK → `connections`), `user_id` (text, FK), `source_investment_id` (text), `code` (text, nulo), `isin` (text, nulo), `name` (text), `type` (text, nulo), `subtype` (text, nulo), `quantity` (numeric, nulo), `balance_cents` (bigint, nulo), `amount_original_cents` (bigint, nulo), `currency_code` (text, nulo), `raw_data` (jsonb), `observed_at` (timestamptz), `created_at`, `updated_at`. Índice único em `(connection_id, source_investment_id)`.
- Migração nova, sem alterar `positions` nem `month_closes`.

**Interfaces:**

- `POST /api/open-finance/token` — autenticado, sem corpo. Resposta `200 { token: string }` (o `accessToken`); `503` com `{ erro: { codigo: "agregador-nao-configurado", mensagem } }` quando faltam credenciais; `401` sem sessão.
- `POST /api/open-finance/conexoes` — autenticado, corpo `{ itemId: string }` (uuid). Resposta `201 { connection: { id, connectorName, status }, investments: number }`; `422` para `itemId` malformado; `502` quando o agregador não reconhece o item; `401` sem sessão. O envelope de erro segue `docs/arquitetura/api.md` (`erro.codigo`, `erro.mensagem`).

**Decisões:**

- Agregador = Pluggy — `reaproveitamento.md` nomeia a integração Pluggy como origem do adaptador de posições, e o código a portar é dela (recomendação da triagem). Alternativa descartada: Belvo/Celcoin — sem referência no projeto.
- Fluxo de conexão pelo widget `react-pluggy-connect` com `onSuccess`/`onError`/`onClose` — é o caminho nativo da Pluggy para o resultado da conexão nesta fatia; o webhook (7.4) trará a notificação confiável, cobrindo o caso em que o usuário fecha a página antes do `onSuccess` (limite documentado da Pluggy). Alternativa descartada: webhook já nesta fatia — é escopo da 7.4.
- Credenciais em variáveis de ambiente (`PLUGGY_CLIENT_ID`, `PLUGGY_CLIENT_SECRET`, `PLUGGY_ENVIRONMENT`) — usuário único (ADR 0009); o `userPluggyCredentials` do sistema anterior não é portado. Alternativa descartada: tabela de credenciais por usuário.
- Cliente HTTP próprio com validação Zod das respostas (sem SDK do servidor) — alinhado a "fontes externas não são confiáveis" (RNF-03) e ao padrão já portado de validação de respostas externas; sem dependência nova de servidor. Alternativa descartada: `pluggy-sdk` do servidor.
- Valores monetários em centavos inteiros (`balance_cents`, `amount_original_cents`, `bigint`) — ADR 0007; o `numeric(20,4)` do sistema anterior **não** é adotado. O `raw_data` jsonb preserva o valor original para rastreabilidade. Alternativa descartada: manter `numeric(20,4)` — contraria o ADR 0007.
- Persistência limitada a `connections` + `investments` — a story limita a investimentos; contas, cartões, empréstimos e transações do sistema anterior não são portados.

**Fontes da documentação:**

- Pluggy — Create Connect Token (`docs.pluggy.ai/en/reference/auth/connect-token-create`): corpo `options` com `clientUserId`/`webhookUrl`/`oauthRedirectUri`/`avoidDuplicates`; token de 30 min.
- Pluggy — Connect Widget environments/callbacks (`docs.pluggy.ai/en/docs/connect-widget/environments`): `connect.pluggy.ai`; `onSuccess({ item })`, `onError`, `onClose`; callbacks são para UX, webhooks para integridade.
- Pluggy — Authentication/Connect Tokens (`docs.pluggy.ai/en/docs/security/connect-tokens`): emitir no backend para usuário autenticado; token alcança só o próprio Item.
- `react-pluggy-connect` 2.12.0 (npm) — componente React com `connectToken`, `includeSandbox`, `onSuccess`, `onError`, `onClose`, `onOpen`; uso em Next.js exige carregamento dinâmico em componente cliente.
- Repositório de origem `blackboxinovacao-tech/paridade-risco-mobile` — `apps/api/src/lib/pluggy/{client,config,repository,sync}.ts` e `apps/api/src/db/schema.ts` (`pluggy_connections`, `pluggy_investments`).
- gh 2.106.0 — `gh issue view --help`, `gh issue comment --help`, `gh issue edit --help`, `gh api --help`.

**ADR:** `docs/adr/0010-agregador-open-finance-pluggy.md`

## Testes

- Unitário (`make test`): o cliente (auth, connect token, `getItem`, `listInvestments`) com `fetch` injetado — sucesso, erro HTTP, resposta inválida; o repositório de conexão/investimentos (upsert idempotente); os handlers (token sem credencial, item inválido, idempotência, 401); e a conversão de valores monetários para centavos.
- Ponta a ponta (`make e2e`, Playwright): fluxo de conexão com o widget em modo sandbox — estados `padrao`, `conectando`, `sucesso`, `erro` e `cancelado` (CA8–CA10), usando um conector sandbox da Pluggy.
- Nenhum teste altera `config/metodologia-v1.json` nem os vetores de `docs/dominio/vetores-de-teste.md`.

## Passos de produção

- Configurar no ambiente de produção as variáveis `PLUGGY_CLIENT_ID`, `PLUGGY_CLIENT_SECRET` e `PLUGGY_ENVIRONMENT=production` (item de runbook executado pelo usuário; nenhum CA depende dele).
- A migração nova roda pelo fluxo normal de deploy; não há passo manual de dados.

## Riscos e dúvidas

- O `onSuccess` do widget não garante integridade (o usuário pode fechar a página antes); a 7.4 mitiga com webhook.
- A conexão real exige credenciais Pluggy válidas; em sandbox, o fluxo é testado com conector sandbox.
- O `raw_data` guarda a resposta bruta do agregador (dados financeiros do usuário): aceitável no banco do usuário único, mas nunca em logs.

## Histórico

- 2026-12-04: criação.
