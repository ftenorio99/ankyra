# Contrato comum das specs do épico 9

Todas as specs do épico 9 (SPEC-113 a SPEC-118) usam estes nomes e fronteiras, para que possam ser escritas em paralelo e implementadas em sequência sem conflito.

## Dados (apps/web/src/db/schema.ts)
- **SPEC-113** cria a tabela `accounts` (contas do Open Finance; nome em inglês). Colunas: `id uuid`, `connection_id` (FK connections, cascade), `user_id` (FK user, cascade), `source_account_id text`, `kind text CHECK IN ('deposit','credit_card')` (derivado de `type`/`subtype` da Pluggy: BANK → deposit, CREDIT → credit_card), `subtype text null`, `name text` (nome do produto, ex. "Conta corrente"; NUNCA número de conta/agência), `balance_cents bigint null`, `available_balance_cents bigint null`, `credit_limit_cents bigint null` (só cartão), `balance_due_date date null` (só cartão: vencimento da fatura), `currency_code text null` (moeda não-BRL → valores nulos, como em `investments`), `observed_at timestamptz`, `created_at`, `updated_at`. Índice único `(connection_id, source_account_id)`. A SPEC-113 já grava as contas de cartão (kind credit_card) com limite e vencimento, mesmo sem tela; a SPEC-115 só lê e mostra.
- **SPEC-116** cria `loans`: `id`, `connection_id`, `user_id`, `source_loan_id`, `product_name text`, `outstanding_balance_cents bigint null`, `installment_cents bigint null`, `interest_rate numeric null`, `next_due_date date null`, `maturity_date date null`, `currency_code`, `observed_at`, timestamps; único `(connection_id, source_loan_id)`.
- **SPEC-117** cria `cash_flow_totals`: `account_id` (FK accounts, cascade), `user_id`, `competence text` (AAAA-MM), `inflow_cents bigint`, `outflow_cents bigint`, `observed_at`; PK/único `(account_id, competence)`. Transações individuais NÃO são gravadas.
- **SPEC-114** acrescenta `reserve_cents bigint not null default 0` em `preferences`.
- Cada spec cria sua própria migração, nomeada "próxima migração livre" (`<nnnn>_<nome>.sql`); a última existente é 0016. Ordem prevista de merge: 113, 114, 115, 116, 117, 119, 118.

## Coleta (apps/web/src/server/open-finance/)
- O `PluggyClient` (`client.ts`) ganha um método por recurso: `listAccounts(itemId)` (SPEC-113), `listLoans(itemId)` (SPEC-116), `listTransactions(accountId, from, to, page)` (SPEC-117). Respostas validadas com Zod, como `listInvestments`.
- A coleta de contas/empréstimos/totais acontece dentro de `syncConnection` (`connection.ts`), na mesma sincronização dos investimentos, depois deles. Falha na coleta de um recurso novo NÃO derruba a dos investimentos: o recurso fica com o último conjunto válido e a conexão ganha um indicador por recurso. A SPEC-113 define esse mecanismo (por exemplo, coluna `accounts_synced_at` / `accounts_status` em `connections`, ou equivalente) e as SPEC-116 e 117 o reutilizam para `loans` e transações.
- Produtos do Connect Token / consentimento: a SPEC-113 verifica na documentação oficial da Pluggy (docs.pluggy.ai) como pedir contas, transações e empréstimos e se itens já existentes os recebem; define o estado "precisa autorizar" e a reautorização pelo fluxo existente (7.4). As SPEC-116 e 117 reutilizam.

## Núcleo puro (packages/core/src/), nomes em inglês, testes citam a RN no nome
- `cash.ts` (SPEC-113): `availableCash(accounts, now) → { totalCents, oldestObservedAt, stale }` — RN-26.
- `obligations.ts` (SPEC-115 cria; SPEC-116 estende para parcelas): tipo `Obligation { source: 'credit_card' | 'loan', amountCents, dueDate | null }`, `classifyObligation(obligation, today) → 'overdue'|'upcoming'|'future'|'no_date'` e `dueObligationsTotal(obligations, today) → cents` (vencidas + próximas) — RN-28. `today` é data `AAAA-MM-DD` em America/Sao_Paulo, passada por parâmetro.
- `suggested-contribution.ts` (SPEC-114): `suggestedContribution({ availableCashCents, reserveCents, dueObligationsCents | null }) → { cents, obligationsConsidered: boolean }` — RN-27 (arredonda para baixo ao real inteiro).
- `cash-flow.ts` (SPEC-117): `monthCashFlow(totals) → { inflowCents, outflowCents, resultCents }` e a regra de quais transações contam (`countsInCashFlow(tx)`) — RN-29.
- `financial-health.ts` (SPEC-118): estado e alertas — RN-30.
- Exportar pelo `packages/core/src/index.ts`.

## API e telas
- SPEC-113: o caixa aparece na Carteira (`/carteira`), seção Posições ou nova linha "Caixa disponível". Expor por uma rota de leitura `GET /api/financas` que as SPEC-115/116/117/118 vão ampliando (cada uma acrescenta seu bloco ao mesmo DTO): `{ caixa, cartoes, emprestimos, mes, obrigacoes, estado }`. A SPEC-113 cria a rota com `caixa`.
- SPEC-114: tela Plano (`/plano`) e Perfil (`/perfil`, campo reserva). Lê o caixa e as obrigações pelo mesmo serviço do servidor que alimenta `/api/financas`.
- SPEC-115/116/117: cada uma acrescenta sua seção numa página `/financas` mínima? NÃO: a página `/financas` nasce na SPEC-118. Até lá, SPEC-115/116/117 entregam só dados, núcleo e o bloco em `/api/financas` (sem tela), salvo o que a story pedir explicitamente como visível — nesse caso registre a decisão.
- Nenhum dado de conta, cartão, transação ou empréstimo em log, erro ou serviço externo. Valores em centavos.

## Decisões finais da SPEC-113 (já escrita em specs/SPEC-113.md — leia-a; ela prevalece sobre o texto acima)
- Migrações, na ordem de merge: SPEC-113 → 0017, SPEC-114 → 0018, SPEC-115 → 0019 (estado de cartões), SPEC-116 → 0020, SPEC-117 → 0021, SPEC-119 → 0022. Se a ordem de merge mudar, a implementação renumera.
- Obrigações (SPEC-115): `Obligation.amountCents: Cents | null`; estados `overdue | upcoming | future | no_date | settled`; `dueObligationsTotal` soma as vencidas e próximas com valor e `dueObligationsIncomplete` sinaliza falta de valor; bloco `obrigacoes { considered, dueTotalCents, incomplete, items }`.
- Transações (SPEC-117): o endpoint paginado `/transactions` é descontinuado em 31/12/2026; usar `GET /v2/transactions` com cursor.
- Núcleo: `availableCash` e `CashAccount { kind, subtype, balanceCents, availableBalanceCents, observedAt: Date }`, `now: Date` por parâmetro.
- Serviço do servidor: `apps/web/src/server/finances/service.ts` → `loadFinances(db, userId, { environment, now }) → FinancesDto`; tipos em `apps/web/src/server/contracts/finances.ts`. Blocos com nome em português (`caixa`, `cartoes`, `emprestimos`, `mes`, `obrigacoes`, `estado`), chaves internas em inglês (`totalCents`).
- Falha parcial por recurso: colunas `<recurso>_status` (`text` nulo, CHECK IN ('ok','not_authorized','failed')) e `<recurso>_synced_at` em `connections`. SPEC-116 adiciona `loans_status/loans_synced_at`; SPEC-117 `transactions_status/transactions_synced_at`. Código comum em `apps/web/src/server/open-finance/resource-sync.ts` (`SyncedResource`, `RESOURCE_PRODUCT`, `RESOURCE_DETAIL_KEY`, `productAuthorization`, `productCollected`, `productSyncedAt`, `fetchAllPages`, `collectResource` que nunca lança e devolve skipped|not_authorized|failed|ok|unchanged|stale com `rateLimited`) e `resource-repository.ts` (`recordResourceStatus`, sob o mesmo lock por itemId). Data do conjunto vem da origem (`statusDetail.<chave>.lastUpdatedAt ?? item.lastUpdatedAt`). Registro rejeitado impede a troca do conjunto. `SyncResult` ganha um campo por recurso; 429 interrompe o lote do job.
- Consentimento: Connect Token manda sempre `products = [INVESTMENTS, ACCOUNTS, CREDIT_CARDS, TRANSACTIONS, LOANS]`. "Precisa autorizar" = `item.products` existe e não contém o produto, ou a Pluggy respondeu 403. Reautorizar = fluxo de reconexão existente (token com itemId + `updateItem`).
- Pluggy: `balance` de conta BANK é o saldo disponível; contábil é `bankData.closingBalance`. Poupança fica gravada mas fora do caixa. Valores assumidos em reais com casas decimais, convertidos para centavos por `money.ts`.
- Cartões: a tabela não grava `availableCreditLimit`; a fatura aberta é derivada do `balance` do cartão.
