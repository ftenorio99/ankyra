# SPEC-115: feat: mostra os cartões de crédito e as faturas como obrigações

**Issue:** #115 · **PRD:** RF-71 (RN-28; RN-27 e RN-30 como consumidoras; RNF-04, RNF-05) · **Fonte do escopo:** `docs/stories/9.3.cartoes-de-credito-e-faturas.story.md` · **Classe:** implementacao-complexa · **Tamanho:** M
**Status:** pronta · **Atualizada em:** 2026-12-13 · **Depende de:** #113 (contas, `loadFinances`, `/api/financas` e falha parcial por recurso); usa também #114 (aporte sugerido), que entra antes no merge

## Contexto

A SPEC-113 já traz, na mesma sincronização dos investimentos, todas as contas de cada conexão, inclusive as de cartão. Cada cartão fica gravado em `accounts` com `kind = 'credit_card'`, `balance_cents` (o `balance` da Pluggy, com sinal), `credit_limit_cents` (`creditData.creditLimit`), `balance_due_date` (`creditData.balanceDueDate`, data `AAAA-MM-DD` ou nulo) e `observed_at` (data da origem). Nenhum cartão aparece ainda em lugar nenhum, e nada no app trata a fatura como obrigação.

A SPEC-114 calcula o aporte sugerido com `suggestedContribution({ availableCashCents, reserveCents, dueObligationsCents | null })` (RN-27). Enquanto não existem obrigações, ela passa `null`, e a tela Plano diz que as obrigações não foram consideradas (`obligationsConsidered = false`).

Esta spec segue o contrato comum do épico 9 (`specs/epico-9-contrato.md`) e as decisões finais da SPEC-113, que prevalecem sobre o contrato: serviço `loadFinances(db, userId, { environment, now })` em `apps/web/src/server/finances/service.ts`, tipos em `apps/web/src/server/contracts/finances.ts`, blocos do DTO com nome em português e chaves internas em inglês, falha parcial por colunas `<recurso>_status`/`<recurso>_synced_at` em `connections`, e migração `0019` (o contrato reservava 0021; a ordem de merge 113 → 114 → 115 pede 0019).

Pelo contrato, a página `/financas` nasce na SPEC-118. Esta spec entrega o núcleo, os dados e os blocos `cartoes` e `obrigacoes` em `/api/financas`, sem tela nova.

### O que a documentação da Pluggy diz (consultada em 13/12/2026, `docs.pluggy.ai/docs/accounts`)

- **`balance` de conta `CREDIT`:** "o valor do saldo atual da fatura aberta ainda não paga". O valor devido é **positivo** ("o saldo do cartão é o valor devido à instituição"). Fica **negativo** quando a fatura anterior foi paga a mais. Nos conectores de Open Finance, o `balance` do cartão é o "limite usado" do cartão.
- **`creditData.balanceDueDate`:** vencimento da fatura, `yyyy-mm-dd`, "normalmente só devolvido enquanto há fatura aberta". `minimumPayment` segue a mesma ressalva. Nenhum dos dois é obrigatório.
- **Relação documentada:** `creditLimit = availableCreditLimit + balance + dívida da fatura anterior`.
- **Produto:** os cartões vêm do mesmo `GET /accounts` (filtro `type=CREDIT`), mas o produto da Pluggy é `CREDIT_CARDS`, separado de `ACCOUNTS`, com chave própria `creditCards` no `statusDetail` (já citados na SPEC-113). O Connect Token da SPEC-113 já pede `CREDIT_CARDS` em `REQUESTED_PRODUCTS`.
- **Unidade:** a mesma dúvida da SPEC-113 (o exemplo do cartão traz `"balance": 142.41` e `"creditLimit": 51800`). Vale a leitura em reais com casas decimais da SPEC-113 e a confirmação no sandbox registrada lá.

### Sistema anterior (só a ideia)

`financial-overview-rules.ts` (`summarizeCard`, `obligationStatus`) usava `abs(balance)` como fatura (um crédito de pagamento a mais virava dívida), comparava instantes `Date` em UTC (vencimento de hoje às 00:00 UTC virava "vencida" à tarde em São Paulo), arredondava em ponto flutuante e marcava como vencida uma fatura de valor zero com data passada. Esta spec corrige os quatro pontos.

## Objetivo

Para cada cartão das conexões do ambiente configurado, calcular a fatura aberta, o limite, o uso do limite e o estado do vencimento (RN-28). Reunir as faturas num bloco de obrigações que a SPEC-116 vai ampliar com as parcelas de empréstimo, e fazer o aporte sugerido (RN-27, SPEC-114) descontar as faturas vencidas e próximas. Tratar o produto `CREDIT_CARDS` não autorizado ou não coletado pelo mesmo mecanismo de falha parcial da SPEC-113.

## Comportamento esperado

1. **Núcleo: obrigações (`packages/core/src/obligations.ts`, novo; RN-28).** É o arquivo que a SPEC-116 estende com as parcelas.
   - `type ObligationSource = "credit_card"`. A SPEC-116 acrescenta `"loan"`.
   - `type Obligation = { source: ObligationSource; amountCents: Cents | null; dueDate: CivilDate | null }`. `amountCents` é o valor devido, nunca negativo. `null` quer dizer "valor não informado" (por exemplo, um cartão em moeda estrangeira, ou uma parcela sem valor na SPEC-116).
   - `type ObligationState = "overdue" | "upcoming" | "future" | "no_date" | "settled"`.
   - `const OBLIGATION_HORIZON_DAYS = 30`: valor inicial de RN-28 (ADR 0011). Fica no código, fora de `config/metodologia-v1.json`, porque não entra no plano.
   - `classifyObligation(obligation, today) → ObligationState`. `today` é a data civil `AAAA-MM-DD` em `America/Sao_Paulo`, passada por parâmetro. A comparação é de datas civis, nunca de instantes. A ordem das regras é esta:
     1. Sem `dueDate`: `no_date`.
     2. `dueDate < today` e `amountCents === 0`: `settled` (fatura zerada vencida, que não conta como vencida).
     3. `dueDate < today`, com valor maior que zero ou não informado: `overdue`. O valor não informado conta como possivelmente devido, e por isso a obrigação aparece como vencida, com o total marcado como incompleto (item seguinte).
     4. `today <= dueDate <= today + 30 dias`: `upcoming`. Vencimento hoje é `upcoming`, e em exatamente 30 dias também.
     5. `dueDate > today + 30 dias`: `future`. Em 31 dias é `future`.
   - `dueObligationsTotal(obligations, today) → Cents`: a soma de `amountCents` das obrigações `overdue` e `upcoming` (as "obrigações próximas" de RN-27). Valores `null` não entram na soma. Lista vazia dá 0. A soma usa `sumCents`.
   - `dueObligationsIncomplete(obligations, today) → boolean`: `true` quando alguma obrigação `overdue` ou `upcoming` tem `amountCents === null`. É o "falta valor de alguma obrigação próxima" de RN-30, que a SPEC-118 usa.
   - **Validação:** `today` ou `dueDate` que não passa em `isCivilDate` lança `RangeError`. `amountCents` negativo ou que não é inteiro seguro também lança `RangeError` (`assertCents`).
2. **Núcleo: cartões (`packages/core/src/credit-cards.ts`, novo; RF-71).**
   - `type CreditCard = { balanceCents: Cents | null; creditLimitCents: Cents | null; dueDate: CivilDate | null }`. São os campos da linha de `accounts`.
   - `summarizeCreditCard(card, today) → CreditCardSummary`, com `CreditCardSummary = { openBillCents: Cents | null; creditLimitCents: Cents | null; usageBasisPoints: number | null; dueDate: CivilDate | null; state: ObligationState }`:
     - **`openBillCents` (fatura aberta):** `max(0, balanceCents)`. Saldo negativo (pago a mais) dá 0. `balanceCents` nulo dá `null`.
     - **`creditLimitCents`:** o limite como vem. Limite negativo lança `RangeError`, mas a SPEC-113 já rejeita esse caso na coleta.
     - **`usageBasisPoints` (uso do limite):** `floor(openBillCents × 10000 ÷ creditLimitCents)`, em pontos-base inteiros (`8000` = 80,00%), calculado com `BigInt` para não perder precisão. É `null` ("não informado") quando o limite é nulo ou zero, ou quando a fatura é nula. Pode passar de `10000`, porque a fatura pode ser maior que o limite.
     - **`state`:** `classifyObligation(creditCardObligation(card) ?? { source: "credit_card", amountCents: 0, dueDate }, today)`. Uma fatura zerada recebe o estado pela mesma regra.
   - `creditCardObligation(card) → Obligation | null`: `{ source: "credit_card", amountCents: openBillCents, dueDate }`. Devolve `null` quando a fatura aberta é 0, porque fatura zerada não é obrigação (RN-28: "a fatura aberta de um cartão"). Fatura `null` (valor não informado) é obrigação, com `amountCents: null`.
3. **Núcleo: data civil (`competence.ts`).** `addDays(date: CivilDate, days: number) → CivilDate`, aritmética de calendário sem `Date`, como o resto do arquivo. Dias não inteiros ou data inválida lançam `RangeError`. O `classifyObligation` a usa para `today + 30`.
4. **Exportação.** Todos os nomes dos itens 1 a 3 saem por `packages/core/src/index.ts`.
5. **Coleta: produto `CREDIT_CARDS` com o mecanismo da SPEC-113.** Cartões e contas de depósito vêm da mesma chamada `GET /accounts`, mas de produtos diferentes na Pluggy. Esta spec separa os dois na gravação, sem chamada nova:
   - Em `resource-sync.ts`, `SyncedResource` ganha `"credit_cards"`, com `RESOURCE_PRODUCT.credit_cards = "CREDIT_CARDS"` e `RESOURCE_DETAIL_KEY.credit_cards = "creditCards"`. `productAuthorization`, `productCollected` e `productSyncedAt` valem para ele sem mudança.
   - A etapa das contas em `syncConnection` passa a decidir **os dois sub-recursos** com uma única busca:
     1. **Item pendente ou em erro:** `skipped` para os dois, como na SPEC-113.
     2. **Os dois produtos `not_authorized`:** `/accounts` não é chamado, e os dois status vão para `not_authorized`.
     3. **Pelo menos um autorizado ou desconhecido:** busca todas as páginas uma vez (`fetchAllPages`). Um `403` dá `not_authorized` para os dois. Outro erro da API, página incompleta ou conta rejeitada dá `failed` para os que não estavam `not_authorized`. Um `429` marca `rateLimited: true`.
     4. **Para cada sub-recurso, com a busca bem-sucedida:**
        - Produto `not_authorized`: o status vai para `not_authorized`, e as linhas daquele `kind` não mudam. As contas daquele `kind` que vierem na resposta são ignoradas.
        - Senão, se `productCollected` é falso (por exemplo, `PARTIAL_SUCCESS` com `statusDetail.creditCards.isUpdated = false`) ou `productSyncedAt` é nulo: `failed`, e as linhas daquele `kind` não mudam.
        - Senão, as linhas daquele `kind` são trocadas pelo conjunto novo, com a data `productSyncedAt` daquele produto e a monotonicidade da coluna daquele `kind`.
   - `deposit` usa `accounts_status`/`accounts_synced_at` (SPEC-113) e o produto `ACCOUNTS`. `credit_card` usa as colunas novas `credit_cards_status`/`credit_cards_synced_at` e o produto `CREDIT_CARDS`.
   - **Mudança na SPEC-113:**
     - `replaceAccounts` passa a receber o `kind` e só apaga e regrava as linhas daquele `kind`. A monotonicidade (`stale` / `unchanged` / troca) passa a ser pela coluna `*_synced_at` daquele `kind`, sob a mesma trava por `itemId`.
     - O `observed_at` dos cartões passa a ser `statusDetail.creditCards.lastUpdatedAt ?? item.lastUpdatedAt`.
     - Item com `ACCOUNTS` não autorizado e `CREDIT_CARDS` autorizado passa a buscar `/accounts` e gravar só os cartões. Antes, não buscava nada.
     - O comportamento das contas de depósito não muda em nenhum outro caso.
   - `SyncResult` ganha `creditCards: ResourceOutcome`. O job periódico trata `creditCards.rateLimited` como trata `accounts.rateLimited`.
   - `ConnectionDto` ganha `creditCardsStatus: "ok" | "not_authorized" | "failed" | null` e `creditCardsSyncedAt: string | null`.
6. **Leitura (`accounts-repository.ts`).** `listCreditCards(db, userId, environment)` devolve as linhas `kind = 'credit_card'` do usuário em conexões do ambiente configurado (o mesmo filtro de `listCashAccounts`): `id`, `name`, `balanceCents`, `creditLimitCents`, `dueDate` (`AAAA-MM-DD` ou nulo) e `observedAt`. A ordem é `name` e depois `id`. Também devolve se existe alguma conexão do ambiente com `credit_cards_synced_at` preenchido (`cardsKnown`).
7. **Serviço (`loadFinances`).** `today = civilDateInSaoPaulo(now)` (`apps/web/src/lib/civil-date.ts`, já existente). O `FinancesDto` ganha dois blocos (tipos em `contracts/finances.ts`):
   - **`cartoes: CardsDto = { items: CardDto[] }`**, com `CardDto = { id; name; openBillCents: number | null; creditLimitCents: number | null; usageBasisPoints: number | null; dueDate: string | null; state: ObligationState; observedAt: string }`.
     - `id` é o `uuid` interno de `accounts`, nunca o id da Pluggy.
     - Os valores vêm de `summarizeCreditCard`, e `observedAt` vai em ISO.
     - Sem cartão, a lista vem vazia.
   - **`obrigacoes: ObligationsDto = { considered: boolean; dueTotalCents: number | null; incomplete: boolean; items: ObligationItemDto[] }`**, com `ObligationItemDto = { source: ObligationSource; name: string; amountCents: number | null; dueDate: string | null; state: ObligationState }`:
     - **`items`:** as obrigações de todas as fontes (nesta spec, `creditCardObligation` de cada cartão que não é `null`), todos os estados exceto `settled`. A ordem é por `dueDate` crescente, com as sem data no fim, e depois por `name`.
     - **`considered`:** `true` quando alguma fonte de obrigações é conhecida. Nesta spec, é `cardsKnown`: ao menos uma conexão do ambiente já teve um conjunto válido de cartões (`credit_cards_synced_at` preenchido), **mesmo que vazio**. Uma conexão sem cartão nenhum já informa que não há fatura.
     - **`dueTotalCents`:** `dueObligationsTotal` de todas as obrigações quando `considered`. É `null` quando não.
     - **`incomplete`:** `dueObligationsIncomplete`.
     - **Extensão (SPEC-116):** o serviço monta a lista com uma função `collectObligations(sources)` que recebe uma lista de fontes `{ known: boolean; obligations: Array<Obligation & { name }> }`. A SPEC-116 acrescenta a fonte dos empréstimos, e então `considered` é o "ou" de `known` das fontes.
   - A rota `GET /api/financas` não muda: devolve o DTO ampliado, `200 { caixa, cartoes, obrigacoes, ... }`, com `no-store`.
8. **Efeito no aporte sugerido (SPEC-114, RN-27).** No ponto em que a SPEC-114 chama `suggestedContribution` (o serviço da tela Plano, que lê `loadFinances`), o argumento `dueObligationsCents` passa a ser `finances.obrigacoes.dueTotalCents` em vez do `null` fixo.
   - **Com cartões conhecidos:** `obligationsConsidered = true`, e o aporte sugerido desconta as faturas vencidas e próximas.
   - **Sem nenhuma conexão com cartões conhecidos:** continua `null`, e a tela Plano continua dizendo que as obrigações não foram consideradas, como na SPEC-114.
   - A SPEC-114 não muda de outro modo: o arredondamento, a reserva e o texto da tela continuam os dela.
9. **Carteira (`/carteira`), lista de conexões.** Este é o único efeito visível desta spec. Na lista de conexões (`ConnectInstitution`), o rótulo de cada conexão acrescenta o estado dos cartões, ao lado do estado das contas da SPEC-113:
   - **`creditCardsStatus = not_authorized`:** "precisa autorizar cartões", com o mesmo botão "Reautorizar" da SPEC-113. Aparece um só botão, mesmo que contas e cartões precisem de autorização.
   - **`failed`:** "cartões não atualizados na última tentativa".
   - **`ok` ou nulo:** nada.
   - Os dois estados se juntam com " · " quando os dois aparecem.
10. **Sigilo.** Nenhum valor de fatura, limite, vencimento ou nome de cartão vai para log, mensagem de erro ou serviço externo. A rota devolve só o nome do produto do cartão (já filtrado pela SPEC-113), nunca o número.
11. **Documentação.**
    - `docs/arquitetura/api.md`: os blocos `cartoes` e `obrigacoes` de `GET /api/financas` e os campos novos do `ConnectionDto`.
    - `docs/arquitetura/modelo-de-dados.md`: as colunas `credit_cards_status`/`credit_cards_synced_at` e a troca por `kind`.
    - `docs/arquitetura/fontes-de-dados.md`: o sinal do `balance` do cartão, o `balanceDueDate` e o produto `CREDIT_CARDS` separado de `ACCOUNTS`.
    - `docs/dominio/glossario.md`: `Obligation`, `ObligationState` com os estados em português (vencida, próxima, futura, sem data, quitada), `classifyObligation`, `dueObligationsTotal`, `dueObligationsIncomplete`, `OBLIGATION_HORIZON_DAYS`, `CreditCard`, `summarizeCreditCard`, `creditCardObligation`, "fatura aberta" (`openBillCents`), "uso do limite" (`usageBasisPoints`), `credit_cards_status` e "precisa autorizar cartões".
    - `docs/dominio/regras-de-negocio.md`: nenhuma mudança. O estado `settled` é a leitura da condição "valor maior que zero" de RN-28, registrada no glossário.
    - Story 9.3: o checklist, as tarefas, os arquivos alterados e as evidências. O critério "cada cartão aparece..." fica marcado como "dados entregues; tela na #118".

## Telas

Nenhuma tela nova. A seção "Cartões" da tela Finanças (`docs/ux/telas-e-navegacao.md`) nasce na SPEC-118 e lê o bloco `cartoes` desta spec. A única mudança visível é o texto do estado dos cartões na lista de conexões de `/carteira` (item 9), que reusa o botão "Reautorizar" da SPEC-113. É uma variação de texto, coberta por teste unitário, sem captura nova.

## Critérios de aceite

| ID | Critério | Verificação |
|---|---|---|
| CA1 | RN-28: com `today = 2026-12-13`, as obrigações recebem estes estados: vencimento `2026-12-13` é `upcoming`; `2026-12-12` com valor 100 é `overdue`; `2027-01-12` (hoje + 30) é `upcoming`; `2027-01-13` (hoje + 31) é `future`; sem data é `no_date` | unitário (`packages/core/test/obligations.test.ts`, nomes citando RN-28) |
| CA2 | RN-28: fatura zerada vencida (`amountCents: 0`, `2026-12-12`) é `settled` e não entra em `dueObligationsTotal`. Valor não informado com data passada é `overdue`, fica fora da soma e faz `dueObligationsIncomplete` dar `true` | unitário (`obligations.test.ts`) |
| CA3 | RN-28: `dueObligationsTotal` soma só `overdue` e `upcoming` (ex.: vencida 100, próxima 250, futura 900, sem data 400 dão 350). Lista vazia dá 0. `today` ou `dueDate` inválidos e valor negativo ou não inteiro lançam `RangeError`. A virada de mês e de ano (ex.: `2026-12-31` + 30 = `2027-01-30`) e os anos bissextos estão certos | unitário (`obligations.test.ts`, `competence.test.ts`) |
| CA4 | RF-71: `summarizeCreditCard` dá fatura `max(0, saldo)` (saldo −50,00 dá 0), uso `floor(fatura × 10000 ÷ limite)` em pontos-base (800,00 de 1.000,00 dá 8000; 1.050,00 dá 10500), uso `null` sem limite ou com limite 0, e tudo `null` com saldo nulo. `creditCardObligation` dá `null` para fatura 0 e `amountCents: null` para fatura não informada | unitário (`packages/core/test/credit-cards.test.ts`, nomes citando RN-28 onde há estado) |
| CA5 | Um item com `CREDIT_CARDS` no `products` e `ACCOUNTS` fora grava só os cartões: `credit_cards_status = 'ok'`, `accounts_status = 'not_authorized'`, e as contas de depósito anteriores ficam intactas | integração (`connection.test.ts`, Pluggy falsa, banco de teste) |
| CA6 | Precisa autorizar cartões: com `ACCOUNTS` no `products` e `CREDIT_CARDS` fora, as contas de depósito são trocadas normalmente, `credit_cards_status = 'not_authorized'`, e os cartões anteriores e o `credit_cards_synced_at` não mudam, mesmo que a resposta não traga cartão nenhum | integração (`connection.test.ts`) |
| CA7 | Falha parcial: `PARTIAL_SUCCESS` com `statusDetail.creditCards.isUpdated = false` dá `credit_cards_status = 'failed'`, sem apagar os cartões, enquanto as contas de depósito são trocadas. `/accounts` com 500 dá `failed` para os dois. Em nenhum caso os investimentos são afetados ou `syncConnection` lança | integração (`connection.test.ts`) |
| CA8 | Monotonicidade por `kind`: um conjunto de cartões com data anterior a `credit_cards_synced_at` dá `stale` sem mudar os cartões, mesmo quando as contas de depósito do mesmo item são trocadas. O `observed_at` dos cartões vem de `statusDetail.creditCards.lastUpdatedAt ?? item.lastUpdatedAt` | integração (`accounts-repository.test.ts`, `connection.test.ts`) |
| CA9 | Um `429` em `/accounts` marca `creditCards.rateLimited` e interrompe o lote do job, como na SPEC-113 | integração (`sync-job.test.ts`) |
| CA10 | `GET /api/financas` devolve `cartoes.items` com fatura, limite, uso, vencimento, estado e `observedAt` de cada cartão do ambiente configurado (sandbox e produção não se misturam), sem id da Pluggy nem número do cartão | integração (`finances/service.test.ts`) + unitário (`finances/handlers.test.ts`) |
| CA11 | `obrigacoes`: com dois cartões (fatura vencida de 300,00 e próxima de 200,00) e um terceiro com fatura zerada, dá `considered: true`, `dueTotalCents: 50000` e dois itens ordenados por vencimento. Com uma conexão com `credit_cards_synced_at` preenchido e nenhum cartão, dá `considered: true`, `dueTotalCents: 0` e `items: []`. Sem nenhuma conexão com cartões conhecidos, dá `considered: false` e `dueTotalCents: null` | integração (`finances/service.test.ts`) |
| CA12 | RN-27 com RN-28: com caixa de 2.000,00, reserva de 500,00 e as faturas do CA11, o aporte sugerido da tela Plano é 1.000,00 com `obligationsConsidered: true`. Sem cartões conhecidos, continua `obligationsConsidered: false`, como na SPEC-114 | integração (teste do serviço do Plano da SPEC-114) |
| CA13 | `today` é a data civil de São Paulo: com `now = 2026-12-14T01:30:00Z` (22:30 de 13/12 em São Paulo), uma fatura que vence em `2026-12-13` é `upcoming`, não `overdue` | integração (`finances/service.test.ts`) |
| CA14 | A lista de conexões mostra "precisa autorizar cartões" (com um só "Reautorizar") e "cartões não atualizados na última tentativa", conforme `creditCardsStatus` | unitário (`connect-institution.test.tsx`) |
| CA15 | Nenhum log, mensagem ou resposta de erro contém valor de fatura, limite, vencimento ou nome de cartão | unitário (busca nos logs e erros gerados com cartões de valores marcados) |
| CA16 | Migração `0019` acrescenta `credit_cards_status` (`CHECK IN ('ok','not_authorized','failed')`, nulo) e `credit_cards_synced_at` (`timestamptz`, nulo) em `connections` | integração (`schema.test.ts`) |
| CA17 | `make lint`, `make test` e `make e2e` verdes | comando |

**Casos adversariais:**
- **Fatura paga a mais** (saldo negativo): vira fatura 0, sem obrigação (CA4). O sistema anterior a transformava em dívida com `abs`.
- **Fatura zerada com data passada:** não conta como vencida (CA2).
- **Virada de dia em UTC:** o vencimento de hoje não vira vencido à noite (CA13).
- **Consentimento sem `CREDIT_CARDS`:** não apaga os cartões e mostra "precisa autorizar cartões" (CA6, CA14).
- **Coleta parcial em que a Pluggy não atualiza os cartões:** mantém o último conjunto válido (CA7, CA8).
- **Cartão em moeda estrangeira:** os valores são nulos, a obrigação fica com valor não informado e o total fica marcado como incompleto (CA2, CA4).
- **Sandbox misturado com produção:** CA10.
- **Vazamento:** CA15.
- **Abuso de limite:** não se aplica, porque não há chamada nova à Pluggy nem rota nova.

## Fora de escopo

- A tela Finanças (`/financas`) e a seção "Cartões" com formato brasileiro: ficam na SPEC-118, que lê o bloco `cartoes`.
- Alertas de RN-30 ("Cartão com uso alto", "Fatura a vencer", "Liquidez não calculada"): ficam na SPEC-118. Esta spec só entrega os dados (`usageBasisPoints`, `state`, `incomplete`).
- Aviso de dado de cartão antigo: o `observedAt` de cada cartão já vai no DTO, e a regra de frescor é da SPEC-118.
- Lançamentos do cartão, categorias, parcelamento de compras, pagamento mínimo (`minimumPayment`) e limite disponível (`availableCreditLimit`): não são gravados.
- Parcelas de empréstimo como obrigação: SPEC-116.

## Desenho técnico

**Arquivos:**
- `packages/core/src/obligations.ts`, `credit-cards.ts`, `competence.ts` (`addDays`) e `index.ts`. Os testes em `packages/core/test/obligations.test.ts`, `credit-cards.test.ts` e `competence.test.ts`.
- `apps/web/src/db/schema.ts`, a migração `apps/web/drizzle/0019_credit_cards_status.sql` e o `drizzle/meta`, mais `apps/web/src/db/schema.test.ts`.
- Em `apps/web/src/server/open-finance/`:
  - `resource-sync.ts`: `credit_cards` em `SyncedResource` e nas tabelas.
  - `connection.ts`: a etapa de contas com os dois sub-recursos e `SyncResult.creditCards`.
  - `accounts-repository.ts`: `replaceAccounts` por `kind` e `listCreditCards`.
  - `repository.ts` e `handlers.ts`: as colunas novas e o `ConnectionDto`.
  - `sync-job.ts`.
  - Os testes de cada um.
- `apps/web/src/server/contracts/open-finance.ts` e `contracts/finances.ts` (`CardsDto`, `CardDto`, `ObligationsDto`, `ObligationItemDto`).
- `apps/web/src/server/finances/service.ts` (`collectObligations`), `service.test.ts` e `handlers.test.ts`.
- O serviço da tela Plano da SPEC-114 (a chamada de `suggestedContribution`) e o teste dele.
- `apps/web/src/app/(app)/carteira/connect-institution.tsx` e o teste.
- `docs/arquitetura/api.md`, `modelo-de-dados.md` e `fontes-de-dados.md`; `docs/dominio/glossario.md`; a story 9.3.

**Decisões:**
- **Quinto estado `settled` ("quitada").** RN-28 só chama de "vencida" a obrigação com valor maior que zero, e a story pede que a fatura zerada vencida não conte. Nenhum dos quatro estados do contrato serve para "data passada e nada devido". Um estado explícito evita devolver `null` ou forçar um estado errado. Isso **amplia o tipo do contrato**, e as SPEC-116 e 118 precisam tratar `settled` (ver dúvidas). As alternativas descartadas foram estas: classificar como `future` ou `no_date`, que seria falso; ou mudar a assinatura para `ObligationState | null`.
- **Valor não informado conta como possivelmente devido.** Uma obrigação sem valor e com data passada ou próxima recebe o estado pela data, fica fora da soma e marca `incomplete`. É mais seguro que ignorá-la, e alimenta o alerta "Liquidez não calculada" de RN-30.
- **Fatura zerada não é obrigação.** `creditCardObligation` devolve `null`, e a lista `obrigacoes.items` não a mostra. O cartão continua em `cartoes`, com o seu estado.
- **Fatura aberta = `max(0, balance)`.** Segue o sinal documentado pela Pluggy (positivo é devido; negativo é crédito de pagamento a mais).
- **Uso em pontos-base inteiros, arredondado para baixo.** Não há ponto flutuante no cálculo, e o uso nunca aparece como 80% quando é 79,99%. A SPEC-118 compara "≥ 80%" com `usageBasisPoints >= 8000`.
- **Datas civis por parâmetro.** `today` vem de `civilDateInSaoPaulo(now)` no servidor. O núcleo compara textos `AAAA-MM-DD` e soma dias sem `Date`, como `competence.ts`. Isso corrige o vencimento "vencido à tarde" do sistema anterior.
- **Migração `0019` com `credit_cards_status`/`credit_cards_synced_at`.** O contrato esperava que esta spec não precisasse de migração. Mas `CREDIT_CARDS` é um produto separado de `ACCOUNTS` na Pluggy, com chave própria no `statusDetail`. Sem um estado próprio, um consentimento sem cartões ou uma coleta parcial **apagaria os cartões** na troca do conjunto da SPEC-113, e o usuário não teria como saber que precisa reautorizar. As colunas seguem o padrão `<recurso>_status`/`<recurso>_synced_at` da SPEC-113. A alternativa de uma busca separada com `type=CREDIT` gastaria uma chamada a mais por sincronização sem ganho.
- **`considered` = cartões conhecidos, mesmo zero cartões.** Uma conexão que já teve um conjunto válido de cartões, ainda que vazio, informa que não há fatura. Com isso, o aporte sugerido passa a dizer "obrigações consideradas" para quem não tem cartão. A alternativa de exigir ao menos um cartão deixaria esse usuário para sempre com "não consideradas".
- **Sem tela nova.** O contrato do épico põe a página `/financas` na SPEC-118, e a própria story diz "a tela Finanças completa (9.6); aqui basta a seção de cartões e o cálculo". A seção de cartões fica para a SPEC-118, que já prevê "Cartões" em `telas-e-navegacao.md`, para não criar uma seção provisória na Carteira que depois mudaria de lugar. O critério de formato brasileiro da story passa para a #118 (ver dúvidas). Só o estado "precisa autorizar cartões" aparece já, porque sem ele o usuário não teria como reautorizar.

**Fontes da documentação:** `docs.pluggy.ai/docs/accounts`, consultada em 13/12/2026 (sinal do `balance` de `CREDIT`, `balanceDueDate`, relação entre limite, disponível e saldo). As demais fontes são as da SPEC-113.

**ADR:** `docs/adr/0011-saude-financeira-pelo-open-finance.md` (sem ADR nova).

## Testes

- **Unitários do núcleo (`make test`):**
  - `obligations.test.ts`: CA1–CA3, com nomes como "RN-28: vencimento hoje é próxima", "RN-28: vencimento ontem com valor é vencida", "RN-28: vencimento em 31 dias é futura", "RN-28: sem data é sem data" e "RN-28: fatura zerada vencida não conta como vencida".
  - `credit-cards.test.ts`: CA4.
  - `competence.test.ts`: `addDays`.
- **Integração (banco de teste, Pluggy sempre falsa):**
  - `connection.test.ts`, `accounts-repository.test.ts` e `sync-job.test.ts`: CA5–CA9.
  - `finances/service.test.ts`: CA10, CA11 e CA13, com `now` fixo.
  - O teste do serviço do Plano: CA12.
  - `schema.test.ts`: CA16.
- **Unitários da web:** `finances/handlers.test.ts` (CA10, CA15) e `connect-institution.test.tsx` (CA14).
- **Ponta a ponta:** o `make e2e` existente continua verde, e não há cenário novo, porque não há tela nova.
- Nenhum teste altera `config/metodologia-v1.json` nem `docs/dominio/vetores-de-teste.md`.

## Passos de produção

- A migração `0019_credit_cards_status.sql` roda pelo deploy normal. As conexões ficam com `credit_cards_status` nulo até a próxima sincronização. Até lá, `considered` dá `false`, e o aporte sugerido segue como na SPEC-114.
- Na Pluggy, conferir que a assinatura inclui `CREDIT_CARDS` (já listado nos passos da SPEC-113).

## Riscos e dúvidas

- **`balance` em Open Finance é o "limite usado".** Pode incluir parcelas futuras de compras parceladas, e então ficar maior que a fatura do mês. Se o teste no sandbox ou numa conta real mostrar diferença, a fatura aberta precisará de outra fonte (por exemplo, `GET /bills`), numa spec nova. Por ora, a spec segue a documentação: `balance` é a fatura aberta.
- **Unidade dos valores:** a mesma dúvida da SPEC-113.
- **Vencimento só com fatura aberta:** um cartão com fatura fechada e não paga pode chegar sem `balanceDueDate`, e fica como "sem data", com valor. A SPEC-118 decide o alerta.
- **Ampliação do tipo do contrato (`settled`)** e **migração não prevista (`0019`):** são as duas mudanças no contrato do épico, e precisam do aval do dono.

## Histórico

- 2026-12-13: criação, seguindo o contrato comum do épico 9 e as decisões finais da SPEC-113.
