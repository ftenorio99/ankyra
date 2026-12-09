# SPEC-84: feat: adiciona a tela de revisão de mapeamento

**Issue:** #84 · **PRD:** F11 (RF-15) · **Fonte do escopo:** `docs/stories/7.3.tela-revisao-de-mapeamento.story.md` · **Classe:** implementacao-complexa · **Tamanho:** M
**Status:** rascunho · **Atualizada em:** 2026-12-09

## Contexto

A issue #82 (Story 7.1) trouxe a conexão com o agregador Open Finance (Pluggy) e a persistência de `connections` e `investments`. A issue #83 (Story 7.2) adicionou a classificação automática nos estados `mapped`, `suggested`, `pending` e `outside_strategy`, garantindo que apenas posições com classe confirmada entrem em `positions` e no cálculo da carteira (`atual`). Falta a interface humana prevista no `EPIC-7` e na Story 7.3 (`RF-15`) para que o usuário revise sugestões, classifique ativos pendentes e possa reclassificar qualquer posição sincronizada.

## Objetivo

O usuário passa a revisar os investimentos sincronizados via Open Finance em `/carteira/mapeamento` (com atalho e contador de pendências na Carteira), confirmando sugestões, atribuindo uma das seis classes da metodologia ou marcando como fora da estratégia com efetivação imediata e transacional em `investments` e `positions`.

## Comportamento esperado

1. **Acesso a partir da Carteira (`/carteira`):**
   - Quando houver investimentos sincronizados com estado `suggested` ou `pending` (`pendingCount > 0`), a seção de ações/Open Finance da Carteira exibe um link destacado para `/carteira/mapeamento` com o contador de pendências (ex.: `"Revisar mapeamento (2 pendentes)"` / `"1 pendente"`).
   - Quando não houver pendências (`pendingCount === 0`), mas houver ao menos um investimento sincronizado, a Carteira mantém o link discreto `"Revisar mapeamento"` para `/carteira/mapeamento`.
   - Sem investimentos sincronizados, o link não polui a tela inicial da Carteira (o acesso direto a `/carteira/mapeamento` continua disponível e mostra o estado vazio).
2. **Listagem e priorização (`/carteira/mapeamento` e `GET /api/open-finance/investimentos`):**
   - Os investimentos do usuário autenticado são retornados e exibidos ordenados por prioridade: `suggested` e `pending` primeiro ("Aguardando revisão"), seguidos de `mapped` e `outside_strategy` ("Já classificados"), ordenados alfabeticamente por nome dentro de cada grupo.
   - Cada item mostra: nome do ativo, código (quando houver), instituição (`connectorName`), valor em BRL (`balanceCents` formatado) ou moeda original (`amountOriginalCents` + `currencyCode`) com aviso de que ativos em moeda estrangeira não entram no cálculo da carteira, estado atual (`Sugerido`, `Pendente`, `Mapeado`, `Fora da estratégia`) e classe atual/sugerida.
3. **Ações de revisão por investimento:**
   - **Item `suggested`:** botão rápido `"Confirmar <classe sugerida>"` (1 clique) que envia `mappingStatus: "mapped"` com `assetClass: suggestedAssetClass`; além de seletor com as seis classes (`CDI`, `IMAB5`, `IBOV`, `IMAB5P`, `IRFM`, `GLOBAL`) e opção `"Fora da estratégia"` (`outside_strategy`) + botão `"Salvar"`.
   - **Itens `pending`, `mapped` e `outside_strategy`:** seletor com as seis classes e opção `"Fora da estratégia"` + botão `"Salvar"` para atribuir ou alterar a classificação.
   - Em caso de falha de rede ou erro da API, a tela exibe mensagem de erro clara sem perder o estado anterior.
4. **Persistência transacional (`PATCH /api/open-finance/investimentos/[id]`):**
   - Valida sessão (`401` se não autenticado), formato UUID do parâmetro `id` (`400` se inválido), corpo JSON via Zod (`mappingStatus: "mapped" | "outside_strategy"`, `assetClass` obrigatório em `ASSET_CLASSES` quando `mapped` e obrigatório `null` quando `outside_strategy`; qualquer payload vazio, classe desconhecida ou texto malicioso responde `400`), e posse do investimento (`investment.userId === userId`; se inexistente ou de outro usuário, responde `404` sem alterar dados).
   - Dentro da mesma transação: atualiza `investments` com `mappingStatus`, `mappingSource = "manual"`, `assetClass` e `suggestedAssetClass = null`, e sincroniza a linha vinculada em `positions` reutilizando `syncLinkedPosition` da `SPEC-83`:
     - `mapped` com `balanceCents !== null` → cria ou atualiza `positions` (`origin = "open_finance"`, `mapping = "manual"`, `assetClass`, `valueCents = balanceCents`), entrando imediatamente em `atual`;
     - `outside_strategy` com `balanceCents !== null` → cria ou atualiza `positions` (`origin = "open_finance"`, `mapping = "manual"`, `assetClass = null`, `valueCents = balanceCents`), aparecendo em "Fora da estratégia" e ficando fora de `atual`;
     - `balanceCents === null` (moeda estrangeira) → atualiza apenas `investments` e não cria nem mantém linha em `positions`.
   - Em duplo envio idêntico, a operação é idempotente: reutiliza o `positionId` existente e nunca duplica linha em `positions`.
   - Como grava `mappingSource = "manual"`, novas aquisições completas da `SPEC-83` preservam a escolha do usuário.

## Telas

### revisao-mapeamento

**Rota:** `/carteira/mapeamento`

**O que aparece:**
- Cabeçalho minimalista (`DESIGN.md`) com link de volta para `/carteira`, título `"Revisão de mapeamento"` e resumo de quantos itens aguardam revisão.
- Seção prioritária `"Aguardando revisão"` com os itens `suggested` e `pending`, destacando a sugestão quando houver, botão de confirmação rápida para sugeridos e seletor de classe / `"Fora da estratégia"`.
- Seção `"Já classificados"` com os itens `mapped` e `outside_strategy`, permitindo consulta e reclassificação.

**Ações:**
- Clicar em `"Confirmar <classe>"` em item sugerido → envia `PATCH /api/open-finance/investimentos/[id]`, atualiza o estado para `Mapeado` e move o item para `"Já classificados"`.
- Selecionar uma classe ou `"Fora da estratégia"` e clicar em `"Salvar"` → envia `PATCH /api/open-finance/investimentos/[id]` e atualiza o estado do item na tela.
- Clicar no link para `/carteira` → navega de volta para a Carteira com os novos totais refletidos.

**Estados:**

| Estado | Como chegar | Captura |
|---|---|---|
| padrao | Usuário autenticado com investimentos `suggested`, `pending`, `mapped` e `outside_strategy` no banco | sim |
| vazio | Usuário autenticado sem investimentos sincronizados em `investments` | sim |
| erro | Falha simulada na chamada `PATCH /api/open-finance/investimentos/[id]` | não — requer falha simulada na API |
| carregando | Requisição `PATCH` em andamento | não — estado transitório de envio |

**Referência:** nenhuma

## Critérios de aceite

| ID | Critério | Verificação |
|---|---|---|
| CA1 | `GET /api/open-finance/investimentos` retorna os investimentos do usuário com `mappingStatus`, `mappingSource`, `assetClass`, `suggestedAssetClass`, `balanceCents`, `currencyCode`, `connectorName` e `pendingCount` (`suggested` + `pending`), ordenados com `suggested`/`pending` primeiro | unitário (`apps/web/src/server/open-finance/mapping-handlers.test.ts`) |
| CA2 | `PATCH /api/open-finance/investimentos/[id]` confirma sugestão ou atribui uma das seis classes (`mappingStatus = "mapped"`, `mappingSource = "manual"`), criando/atualizando `positions` (`origin = "open_finance"`, `mapping = "manual"`) na mesma transação e refletindo em `atual` | unitário/integração (`apps/web/src/server/open-finance/mapping.test.ts`) |
| CA3 | `PATCH /api/open-finance/investimentos/[id]` marca investimento como `outside_strategy` (`assetClass = null`, `mappingSource = "manual"`), atualizando/criando `positions` com `assetClass = null` (fora de `atual`), e preserva essa escolha em re-sincronizações completas da `SPEC-83` | unitário/integração (`apps/web/src/server/open-finance/mapping.test.ts`) |
| CA4 | Reclassificar investimento em moeda estrangeira (`balanceCents = null`) atualiza `investments` (`mappingSource = "manual"`) sem criar linha em `positions` | unitário/integração (`apps/web/src/server/open-finance/mapping.test.ts`) |
| CA5 | Na tela `/carteira`, quando há investimentos `suggested` ou `pending`, aparece o link para `/carteira/mapeamento` com o contador de pendências; sem pendências mas com investimentos, aparece o link `"Revisar mapeamento"` | unitário (`apps/web/src/app/(app)/carteira/page.test.tsx`) + `e2e` (`tests/e2e/mapping-review.spec.ts`) |
| CA6 | Na tela `/carteira/mapeamento`, o usuário confirma uma sugestão com 1 clique, escolhe uma classe para um item pendente e marca um item como `"Fora da estratégia"`, vendo o estado atualizar e o novo saldo refletir na `/carteira` | unitário (`apps/web/src/app/(app)/carteira/mapeamento/mapping-review.test.tsx`) + `e2e` (`tests/e2e/mapping-review.spec.ts`) |
| CA7 | Na tela `/carteira/mapeamento`, sem investimentos sincronizados, exibe estado vazio claro com link para `/carteira` | unitário (`apps/web/src/app/(app)/carteira/mapeamento/mapping-review.test.tsx`) + `e2e` (`tests/e2e/mapping-review.spec.ts`) |
| CA8 | Sem sessão ativa, `/carteira/mapeamento` redireciona para `/entrar`, e `GET /api/open-finance/investimentos` / `PATCH /api/open-finance/investimentos/[id]` respondem `401` | `e2e` (`tests/e2e/mapping-review.spec.ts`) |
| CA9 | `PATCH /api/open-finance/investimentos/[id]` com ID de investimento de outro usuário responde `404` e não altera nenhum dado | `e2e` (`tests/e2e/mapping-review.spec.ts`) |
| CA10 | `PATCH /api/open-finance/investimentos/[id]` com corpo vazio, classe inválida (incluindo `"<script>alert(1)</script>"`), `mapped` sem `assetClass` ou `outside_strategy` com `assetClass` responde `400` e não altera nenhum dado | `e2e` (`tests/e2e/mapping-review.spec.ts`) |
| CA11 | Enviar dois `PATCH` idênticos consecutivos para o mesmo investimento mantém uma única linha em `positions` e o mesmo estado final sem erro | `e2e` (`tests/e2e/mapping-review.spec.ts`) |
| CA12 | `make lint`, `make test`, `make e2e` e `make screenshots` (gerando `revisao-mapeamento--padrao--{celular,computador}.png` e `revisao-mapeamento--vazio--{celular,computador}.png`) passam verdes | comando (`make lint`, `make test`, `make e2e`, `make screenshots`) |

**Casos adversariais não aplicáveis:** abuso de limite — a revisão apenas atualiza o mapeamento de investimentos já sincronizados por ID, sem criação ilimitada ou regra de limite de quantidade/frequência.

## Fora de escopo

- Sincronização periódica, webhook e indicador de frescor do Open Finance (Story 7.4 / #85).
- Preço médio e quantidade vindos da instituição para estimativa de imposto (Story 7.5 / #86).
- Alteração de cálculo financeiro em `packages/core` ou edição de `docs/design.md`.

## Desenho técnico

**Arquivos e módulos:**
- `apps/web/src/server/contracts/open-finance.ts` (esquema Zod `patchInvestmentMappingSchema`, `InvestmentReviewDto`, `InvestmentsReviewResponse`, `InvestmentMappingUpdatedResponse`, códigos de erro `investimento-nao-encontrado` / `mapeamento-invalido`)
- `apps/web/src/server/open-finance/repository.ts` (reutilizar `syncLinkedPosition`; exportar `listInvestmentsForReview`, `countPendingInvestments`, `updateInvestmentMapping`)
- `apps/web/src/server/open-finance/mapping-handlers.ts` e `mapping-handlers.test.ts` (handlers `handleGetInvestments`, `handlePatchInvestmentMapping`)
- `apps/web/src/server/open-finance/mapping.test.ts` (testes de integração no banco para CA2, CA3, CA4 e preservação em `syncConnection`)
- `apps/web/src/server/open-finance/session-investments.ts` (loader SSR para `/carteira/mapeamento` e `/carteira`)
- `apps/web/src/app/api/open-finance/investimentos/route.ts` (`GET`)
- `apps/web/src/app/api/open-finance/investimentos/[id]/route.ts` (`PATCH`)
- `apps/web/src/app/(app)/carteira/page.tsx` e `page.test.tsx` (atalho e contador de pendências para `/carteira/mapeamento`)
- `apps/web/src/app/(app)/carteira/mapeamento/page.tsx`, `mapping-review.tsx`, `mapping-review.module.css`, `mapping-review.test.tsx`
- `tests/e2e/mapping-review.spec.ts` e `tests/e2e/telas/mapping-review.spec.ts` (alimenta `make screenshots`)
- `docs/dominio/glossario.md` e `docs/stories/7.3.tela-revisao-de-mapeamento.story.md` (atualização ao concluir)

**Dados:**
- Nenhuma migração nova necessária: utiliza as colunas e constraints de `investments` e `positions` criadas nas migrações `0010_open_finance.sql` e `0013_open_finance_mapping.sql`.

**Interfaces:**
- `GET /api/open-finance/investimentos` → `200 { investments: InvestmentReviewDto[], pendingCount: number }` | `401`
- `PATCH /api/open-finance/investimentos/[id]` (body `{ mappingStatus: "mapped" | "outside_strategy", assetClass: AssetClass | null }`) → `200 { investment: InvestmentReviewDto }` | `400` | `401` | `404`

**Decisões:**
- **Sub-rota `/carteira/mapeamento` com atalho e contador na `/carteira`** — mantém o padrão de sub-telas da Carteira (`/carteira/posicoes`) sem poluir a navegação principal (recomendação da triagem). Alternativa descartada: embutir a revisão diretamente em `/carteira` ou `/carteira/posicoes`.
- **Efetivação imediata e transacional em `positions` reutilizando `syncLinkedPosition`** — evita duplicar lógica de sincronização e faz o resultado refletir na carteira sem nova coleta (recomendação da triagem). Alternativa descartada: gravar apenas em `investments` até a próxima sincronização.
- **Exibição prioritária de `suggested`/`pending` com consulta e reclassificação de `mapped`/`outside_strategy`** — atende à RN-13 que permite mapear manualmente qualquer posição (recomendação da triagem). Alternativa descartada: exibir apenas itens pendentes.

**Fontes da documentação:**
- `drizzle-orm` `0.45.4` (declarada `^0.45.4` em `apps/web/package.json`) — transações, `eq`, `and`, `asc`, `count`, `leftJoin`.
- `zod` `4.6.7` (declarada `^4.6.7` em `apps/web/package.json`) — `z.object`, `z.enum`, `z.uuid`, `superRefine`.
- `gh` `2.106.0` — `gh issue view`, `gh issue comment --body-file`, `gh issue edit`.

**ADR:** nenhum.

## Testes

- Unitários e integração (`make test`): `mapping-handlers.test.ts` (CA1), `mapping.test.ts` (CA2, CA3, CA4), `carteira/page.test.tsx` (CA5), `mapping-review.test.tsx` (CA6, CA7).
- Ponta a ponta (`make e2e`): `tests/e2e/mapping-review.spec.ts` cobrindo CA5, CA6, CA7 e os casos adversariais CA8, CA9, CA10, CA11.
- Screenshots (`make screenshots`): `tests/e2e/telas/mapping-review.spec.ts` gerando `revisao-mapeamento--padrao--{celular,computador}.png` e `revisao-mapeamento--vazio--{celular,computador}.png` (CA12).
- Lint e typecheck: `make lint`.

## Passos de produção

nenhum

## Riscos e dúvidas

- Nenhum relevante: escopo, rota, efetivação transacional e priorização de itens foram confirmados na triagem.

## Histórico

- 2026-12-09: criação.
