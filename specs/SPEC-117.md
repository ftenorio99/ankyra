# SPEC-117: feat: calcula o fluxo de caixa do mês a partir das transações

**Issue:** #117 · **PRD:** RF-73 (RN-29; RNF-04, RNF-05) · **Fonte do escopo:** `docs/stories/9.5.fluxo-de-caixa-do-mes.story.md` · **Classe:** implementacao-complexa · **Tamanho:** G
**Status:** pronta · **Atualizada em:** 2026-12-13 · **Depende de:** #113 (contas de depósito, `resource-sync.ts`, `loadFinances` e `/api/financas`)

## Contexto

O épico 9 (ADR 0011) amplia a conexão com a Pluggy para ler contas, cartões, transações e empréstimos, só para leitura. A SPEC-113 cria a tabela `accounts`, o mecanismo de falha parcial por recurso (`resource-sync.ts`, `collectResource`, colunas `<recurso>_status`/`<recurso>_synced_at` em `connections`), o serviço `loadFinances` e a rota `GET /api/financas`. Esta spec segue o contrato comum do épico (`specs/epico-9-contrato.md`) e as "Decisões finais da SPEC-113", que prevalecem sobre o resto do contrato.

RN-29 diz: entradas e saídas da competência corrente somam só as transações **lançadas** das contas de depósito; pendentes, canceladas e recusadas ficam de fora; compras no cartão não entram (o pagamento da fatura já é a saída); transferências entre contas do próprio usuário, quando a instituição as identifica, também não; resultado = entradas − saídas. O ADR 0011 manda guardar **só os totais** de entradas e saídas por conta e competência, nunca cada transação.

O sistema anterior (`paridade-risco-mobile/apps/api/src/lib/pluggy/`) gravava cada transação com `description`, `merchantName` e `rawData` (`repository.ts`, `upsertTransaction`) e calculava o mês em `financial-overview-rules.ts` (`isPostedTransaction`, `isCreditCardPayment`, `summarizeCashFlow`), com o mês em UTC (`getUTCMonth`). Esta spec reaproveita a ideia do filtro de status, mas não grava transações e calcula a competência no fuso de São Paulo.

### O que a documentação da Pluggy diz (consultada em 13/12/2026)

- **Endpoint por página está sendo removido.** `GET /transactions?accountId=&from=&to=&pageSize=&page=` (`docs.pluggy.ai/reference/transactions-list-1`) está marcado como **descontinuado e disponível só até 31/12/2026**. A substituta é `GET /v2/transactions` com paginação por cursor (`docs.pluggy.ai/en/reference/transaction/transactions-list-by-cursor`). Como o épico vai ao ar depois dessa data, **esta spec usa `/v2/transactions`** e não o endpoint por página que o contrato citava (ver Decisões).
- **`GET /v2/transactions`:**
  - `accountId` (uuid, obrigatório); `dateFrom` e `dateTo` (documentados como `yyyy-mm-dd`, inclusivos: "on or after" e "on or before"); `createdAtFrom` (não combina com `dateFrom`); `ids` (até 500); `after` (cursor).
  - Resposta: `{ results: Transaction[], next: string | null }`. `next` é uma query string **relativa** pronta (`?accountId=…&after=…`, sem host nem caminho); o cliente manda só o valor de `after`, já decodificado. `next = null` encerra. Não há `total` nem `totalPages`.
  - Página de 500 registros, decidida pelo servidor: `pageSize` não é parâmetro. O estudo do Cata-Centavo (`docs/research/2026-07-26-phase-0-5-recon.md`) mostra que a API recusa com `400` (`property … should not exist`) qualquer parâmetro fora da lista: `pageSize`, `limit`, `page`, `perPage`, `first`, `from`, `to`, `itemId`.
  - A Pluggy recomenda chamar uma vez por sincronização, não a cada tela.
- **Limite de requisições** (`docs.pluggy.ai/en/docs/developer-tools/rate-limits`): `GET /transactions` tem limite de **360 requisições por minuto por IP**. Acima disso, `429` com `Retry-After: 60` e `RateLimit-Reset`.
- **Campos da transação** (`docs.pluggy.ai/docs/transactions`):
  - `id`: estável; quando uma pendente vira lançada, a Pluggy mantém o mesmo `id` (evento `transactions/updated`). Só quando não consegue casar os dados é que apaga e cria outro.
  - `date`: data de lançamento em ISO 8601, **UTC**. A documentação diz: "para o horário do Brasil, subtraia 3 horas".
  - `amount`: o sinal é documentado só para cartão (positivo = despesa). Para conta, a documentação manda usar `type` para a direção.
  - `type`: `DEBIT` (saída) ou `CREDIT` (entrada).
  - `status`: `POSTED` (lançada) ou `PENDING` (pendente: compras em aberto, parcelas futuras, valores bloqueados e pagamentos agendados com data futura). A Pluggy não tem status de cancelada ou recusada.
  - `currencyCode` (ex.: `BRL`) e `amountInAccountCurrency` (valor na moeda da conta, em transação internacional).
  - `category` e `categoryId`: enriquecimento de categoria. **Recurso pago e opcional** depois do período de teste; sem ele, `category` e `categoryId` vêm `null` (`docs.pluggy.ai/docs/transaction-categories`). Árvore (de `GET /categories`, conferida no estudo do Cata-Centavo, 130 categorias): `04000000` "Same person transfer" (mesma titularidade) com as filhas `04010000` (dinheiro), `04020000` (PIX) e `04030000` (TED); `05000000` "Transfers" com `05060000` "Transfer - Internal" (mesma instituição), `05070000` PIX, `05090000` "Third party transfers" (e filhas `05090001`–`05090005`) e `05100000` "Credit card payment". O grupo `04` não inclui transferências para terceiros.
  - `operationType`: classificação da instituição (`TED`, `DOC`, `PIX`, `TRANSFERENCIA_MESMA_INSTITUICAO`, `BOLETO`; no cartão, `PAGAMENTO_FATURA`, `ESTORNO`, ...). `TRANSFERENCIA_MESMA_INSTITUICAO` quer dizer "mesma instituição", **não** "mesmo titular".
  - Campos que o app **não** lê: `description`, `descriptionRaw`, `paymentData` (pagador, recebedor, documentos), `merchant`, `creditCardMetadata`, `balance`, `providerCode`, `providerId`.
  - Histórico: até 12 meses, trazido na primeira sincronização do item. Um conector (Santander Business via operador) devolve só as primeiras 400 transações por dia.
- **Produto e frescor:** o produto é `TRANSACTIONS` e a chave do `statusDetail` é `transactions`, como já previsto na SPEC-113 (`REQUESTED_PRODUCTS` já pede o produto no Connect Token).
- **Sistema anterior:** `client.ts` já usava `/v2/transactions` com `after`, e `sync.ts` seguia o `next` até o fim, sem limite de páginas e gravando cada transação. Isso confirma o formato da resposta.

## Objetivo

Na mesma sincronização dos investimentos e das contas, ler as transações das contas de depósito da competência corrente e da anterior, calcular na memória as entradas e saídas de cada conta por competência (RN-29) e gravar **só esses totais**. Expor em `/api/financas` o bloco `mes`, com entradas, saídas e resultado do mês corrente e do anterior. Uma falha nas transações nunca derruba os investimentos nem as contas.

## Comportamento esperado

1. **Cliente (`client.ts`).**
   - Novo método `listTransactions(accountId, { dateFrom, dateTo, after? })`: chama `GET /v2/transactions?accountId=&dateFrom=&dateTo=[&after=]` com a API key. `dateFrom`/`dateTo` são datas civis `AAAA-MM-DD`.
   - Valida a resposta com Zod: `{ results: record[], next: string | null }`. Devolve `{ results, after: string | null }`, em que `after` é extraído de `next` com `URLSearchParams` (o cliente nunca concatena `next` cru na URL). `next` vem como query string relativa (`?accountId=…&after=…`); URL completa também é aceita. `next` não nulo sem `after` lança `PluggyResponseError("list transactions")`.
   - Só manda `accountId`, `dateFrom`, `dateTo` e `after`: nada de `pageSize`, `page` ou outro parâmetro não documentado, que a API recusa com `400`.
   - Erros seguem o padrão: `PluggyApiError(operation, status)` e `PluggyResponseError(operation)`, sem corpo da resposta, sem `accountId` na mensagem.
   - O contrato previa `listTransactions(accountId, from, to, page)`; a assinatura muda por causa da remoção do endpoint por página (Decisões).
2. **Paginação por cursor (`resource-sync.ts`).** Novo `fetchAllCursorPages(fetchPage, { maxPages })`, ao lado do `fetchAllPages` da SPEC-113:
   - Segue `after` até vir `null`.
   - Falha (lança `IncompleteCollectionError`, tratada por `collectResource` como `failed`) quando: um cursor se repete; passa de `maxPages`; ou um `id` de transação aparece duas vezes.
   - Não há `total` para conferir; a completude é "chegou ao `next = null` sem erro".
   - `MAX_TRANSACTION_PAGES_PER_ACCOUNT = 20` (até 10.000 transações em dois meses por conta). Passar disso dá `failed` (ver Riscos).
3. **Recurso `transactions` no mecanismo da SPEC-113.**
   - `SyncedResource` ganha `"transactions"`; `RESOURCE_PRODUCT.transactions = "TRANSACTIONS"`; `RESOURCE_DETAIL_KEY.transactions = "transactions"`.
   - `productAuthorization`, `productCollected` e `productSyncedAt` valem sem mudança. `observedAt` do conjunto = `productSyncedAt(item, "transactions")` (`statusDetail.transactions.lastUpdatedAt ?? item.lastUpdatedAt`), nunca `now()`. Sem essa data, `failed`.
   - `connections` ganha `transactions_status` (`text` nulo, `CHECK IN ('ok','not_authorized','failed')`) e `transactions_synced_at` (`timestamptz` nulo), com a mesma semântica de `accounts_*`. `ConnectionDto` ganha `transactionsStatus` e `transactionsSyncedAt` (sem uso em tela nesta spec).
   - `SyncResult` ganha `transactions: ResourceOutcome`.
4. **Quando a etapa roda (`connection.ts`).** Depois da etapa das contas, na mesma `syncConnection`:
   - Item pendente ou em erro: `skipped`, como nas contas (não chama a Pluggy, não grava nada).
   - Se a etapa das contas terminou com `rateLimited: true`: a etapa das transações **não** é tentada e devolve `skipped` (o lote do job já vai parar).
   - Se a etapa das contas terminou `failed` ou `not_authorized`: as transações são tentadas mesmo assim, sobre o **último conjunto válido** de contas gravado (as contas da conexão em `accounts`). Assim a falha de um recurso não arrasta o outro.
   - `productAuthorization = not_authorized`, ou `403` em qualquer chamada: `not_authorized`.
   - `PARTIAL_SUCCESS` com `statusDetail.transactions.isUpdated = false`: `failed`.
5. **Quais contas e qual janela.**
   - Contas: as da conexão com `kind = 'deposit'` e `currency_code = 'BRL'` (corrente, poupança e subtipo nulo). Cartões nunca: RN-29 exclui as compras no cartão. Contas com moeda estrangeira ficam de fora e não ganham totais.
   - Sem nenhuma conta elegível: nenhuma chamada a `/v2/transactions`; a gravação apaga os totais da conexão (se houver) e o resultado é `ok` com `count = 0`.
   - Competências: `current` = competência de `civilDateInSaoPaulo(now())` e `previous` = `addMonths(current, -1)`. `now` vem do `SyncInput`, como hoje.
   - Janela pedida à Pluggy, com **um dia de folga** em cada ponta, porque a documentação não diz em que fuso `dateFrom`/`dateTo` são interpretados: `dateFrom` = véspera do primeiro dia de `previous`; `dateTo` = dia seguinte ao último dia de `current` (`lastDay`). A filtragem exata é feita depois, pela competência em São Paulo.
   - As contas são lidas uma a uma, em sequência (sem paralelismo), para não estourar o limite de 360 req/min.
6. **Normalização (`transactions.ts`, novo).** `normalizeTransaction(resource) → CashFlowTransaction | null`, em que `null` é transação rejeitada. Lê só `id`, `date`, `type`, `status`, `amount`, `currencyCode`, `amountInAccountCurrency` e `category`. Nunca lê `description`, `descriptionRaw`, `paymentData`, `merchant`, `creditCardMetadata` nem `balance`.
   - **`id`:** obrigatório (string não vazia); usado só na memória, para detectar duplicata entre páginas. Sem `id`, rejeita.
   - **`date`:** instante ISO 8601 válido; convertido para data civil por `civilDateInSaoPaulo` (`apps/web/src/lib/civil-date.ts`). `2026-12-31T23:30:00-03:00` (= `2027-01-01T02:30:00Z`) vira `2026-12-31`. Data ausente ou inválida rejeita.
   - **Direção:** `type = CREDIT` → `inflow`; `type = DEBIT` → `outflow`. Outro valor ou ausência rejeita. O sinal de `amount` não decide a direção.
   - **Valor:** `amountCents = |signedCentsFrom(amount)|` (função da SPEC-113, decimal-exata). Se `currencyCode` existe e não é `BRL`, usa `amountInAccountCurrency`; sem ele, rejeita. Valor malformado ou com overflow rejeita. Zero é aceito.
   - **`status`:** copiado como vem (`POSTED`, `PENDING` ou outro texto). Ausente rejeita.
   - **`categoryId`:** o código da categoria, sem espaços nas pontas; ausente, vazio ou não texto dá `null` (transação sem categoria). O texto `category` e `operationType` não são lidos (Decisões). A decisão de transferência própria é do núcleo.
   - Qualquer transação rejeitada torna a coleta `failed` e mantém os totais anteriores, como nas contas e nos investimentos.
7. **Núcleo puro (`packages/core/src/cash-flow.ts`, novo; RN-29).** Nada de `Date`, relógio ou fuso: as datas chegam como data civil de São Paulo, como em `competence.ts` e `positions.ts`.
   - `CashFlowTransaction = { status: string; direction: "inflow" | "outflow"; amountCents: Cents; date: CivilDate; categoryId: string | null }`.
   - `isOwnTransferCategory(categoryId) → boolean`: `true` só para códigos de oito dígitos do grupo `04` (`/^04[0-9]{6}$/`: `04000000` e filhas). `05100000` (pagamento de fatura), `05090000` (terceiros), `05060000` (mesma instituição) e `null` dão `false`. Constante `OWN_TRANSFER_CATEGORY_GROUP = "04"`.
   - `countsInCashFlow(tx) → boolean`: `true` só quando `status === "POSTED"` e `!isOwnTransferCategory(tx.categoryId)`. `PENDING`, e qualquer outro status (cancelada, recusada ou desconhecido), fica de fora. O pagamento de fatura de cartão (`05100000`) conta como saída.
   - `cashFlowByCompetence(transactions, competences) → Record<Competence, CompetenceCashFlow>`, com `CashFlowTotals = { inflowCents, outflowCents }` e `CompetenceCashFlow = CashFlowTotals & { postedCount, uncategorizedCount }`: soma, para cada competência pedida, as transações que contam e cuja `competenceFromDate(tx.date)` é ela, e conta as lançadas (`POSTED`, inclusive as transferências próprias) e as lançadas sem `categoryId`. Transação fora das competências pedidas é ignorada. Toda competência pedida aparece no resultado, com zeros quando não há transação.
   - `monthCategoryCoverage(items: { postedCount, uncategorizedCount }[]) → { postedCount, uncategorizedCount, categoriesUnavailable }`: soma as contagens das contas; `categoriesUnavailable = postedCount > 0 && uncategorizedCount × 2 > postedCount` (todas ou mais da metade sem categoria). Contagem negativa, não inteira ou sem categoria maior que as lançadas lança `RangeError`.
   - `monthCashFlow(totals: readonly CashFlowTotals[]) → { inflowCents, outflowCents, resultCents }`: soma os totais (de várias contas) e calcula `resultCents = inflowCents − outflowCents`, que pode ser negativo. Lista vazia dá zeros.
   - Validação: `amountCents` negativo ou não inteiro seguro, total negativo, data civil ou competência inválida lançam `RangeError` (`assertCents`, `competenceFromDate`, `parseCompetence`).
   - Exportar `CashFlowTransaction`, `CashFlowTotals`, `CategoryCoverage`, `CompetenceCashFlow`, `MonthCategoryCoverage`, `OWN_TRANSFER_CATEGORY_GROUP`, `isOwnTransferCategory`, `countsInCashFlow`, `cashFlowByCompetence`, `monthCashFlow` e `monthCategoryCoverage` por `packages/core/src/index.ts`.
8. **Gravação dos totais (`cash-flow-repository.ts`, novo).** `replaceCashFlowTotals(db, { connectionId, itemId, observedAt, competences, totals })`, em que `totals` é uma lista `{ accountId, competence, inflowCents, outflowCents, postedCount, uncategorizedCount }` já calculada na memória. As contagens são substituídas junto com os totais.
   - Roda numa transação com o mesmo `pg_advisory_xact_lock` por `itemId` e `SELECT ... FOR UPDATE` na conexão (SPEC-113).
   - Monotonicidade por `connections.transactions_synced_at`:
     - `observedAt` **anterior** ao gravado: `stale`, nada muda.
     - **Igual** ou **posterior**, ou nada gravado: **substitui** os totais da conexão. Para cada conta elegível e cada uma das duas competências, `INSERT ... ON CONFLICT (account_id, competence) DO UPDATE` com os valores novos (nunca soma ao anterior). Depois apaga as linhas da conexão cuja competência não é `current` nem `previous` (mês que saiu da janela) e as de contas que não são mais elegíveis. Grava `transactions_status = 'ok'` e `transactions_synced_at = observedAt`.
     - O resultado é `unchanged` quando a data é igual e `ok` quando é posterior. A data igual também regrava porque a janela depende de `now`: na virada do mês, o mesmo conjunto da Pluggy produz competências diferentes (Decisões).
   - **Economia de chamadas:** antes de chamar a Pluggy, `collectResource` lê `transactions_synced_at` e as competências gravadas da conexão. Se a data da origem é igual à gravada **e** as linhas gravadas cobrem exatamente `current` e `previous` para todas as contas elegíveis, devolve `unchanged` sem chamar `/v2/transactions` (só `transactions_status = 'ok'`). Isso evita refazer a leitura a cada execução do job quando a Pluggy não coletou nada novo.
   - `not_authorized` e `failed` gravam só `transactions_status` (`recordResourceStatus`); os totais e o `transactions_synced_at` anteriores ficam.
   - **Ressincronizar não duplica:** o mesmo conjunto produz os mesmos totais, que substituem os anteriores. **Pendente que vira lançada:** na sincronização seguinte em que a Pluggy trouxer a transação como `POSTED`, ela entra no total recalculado.
9. **Tabela `cash_flow_totals` (migração `0021_cash_flow_totals.sql`).** Colunas no Desenho técnico. Uma linha por conta e competência; nenhuma transação individual, descrição, contraparte, categoria ou valor isolado é gravado (só as contagens de lançadas e de lançadas sem categoria).
10. **Serviço e rota (`loadFinances`, `/api/financas`).**
    - `FinancesDto` ganha o bloco `mes: MonthBlockDto`:
      ```ts
      type MonthCashFlowDto = {
        competence: string;      // "AAAA-MM"
        inflowCents: number;
        outflowCents: number;
        resultCents: number;
        accounts: number;        // contas com total nesta competência
        syncedAt: string | null; // menor observed_at entre essas linhas (ISO)
        postedCount: number;          // lançadas na competência (todas as contas)
        uncategorizedCount: number;   // lançadas sem categoryId
        categoriesUnavailable: boolean; // todas ou mais da metade sem categoria
      };
      type MonthBlockDto = {
        current: MonthCashFlowDto | null;  // null quando nenhuma conta tem total
        previous: MonthCashFlowDto | null;
      };
      ```
    - `current`/`previous` vêm de `now` em São Paulo (`civilDateInSaoPaulo`), não da data gravada. Os totais são somados por `monthCashFlow` e as contagens por `monthCategoryCoverage` (núcleo). `categoriesUnavailable` é o indicador para a SPEC-118 alertar que o enriquecimento de categoria parou ou não está contratado (as transferências próprias podem estar inflando entradas e saídas).
    - Só linhas do usuário em conexões do ambiente configurado (`connections.environment = readPluggyEnvironment()`), como o caixa.
    - Logo depois da virada do mês, antes da próxima sincronização, `current` é `null` (ainda não há linha da competência nova) e `previous` mostra o mês que acabou. Não se inventam zeros.
    - `GET /api/financas` passa a responder `200 { caixa, mes, ... }`, com os blocos das outras specs que já tiverem entrado. Mesma sessão, `401` e `no-store` da SPEC-113.
11. **Job periódico (`sync-job.ts`).** `transactions.rateLimited === true` é tratado como o `429` das contas: interrompe o lote (`rateLimited: true`, as conexões seguintes vão para `skipped`) e a conexão atual é contada pelo resultado dos investimentos. Um `429` no meio das contas de uma conexão interrompe também as contas restantes dessa conexão; o resultado é `failed` com `rateLimited: true` e os totais anteriores ficam.
12. **Sigilo.** Nenhuma descrição, contraparte, categoria, data, valor ou `id` de transação vai para log, mensagem de erro, resposta de erro, banco ou serviço externo. Os erros carregam só a operação e o status HTTP. A rota devolve só os totais somados do mês e contagens.
13. **Documentação.**
    - `docs/arquitetura/modelo-de-dados.md`: `cash_flow_totals` e as colunas `transactions_status`/`transactions_synced_at`.
    - `docs/arquitetura/api.md`: o bloco `mes` de `GET /api/financas` e os campos novos do `ConnectionDto`.
    - `docs/arquitetura/fontes-de-dados.md`: `/v2/transactions`, os campos lidos e os não lidos, a janela com folga, o limite de 360 req/min e a remoção do endpoint por página em 31/12/2026.
    - `docs/dominio/glossario.md`: `cash_flow_totals`, `CashFlowTransaction`, `CashFlowTotals`, `countsInCashFlow`, `cashFlowByCompetence`, `monthCashFlow`, `inflow` (entradas), `outflow` (saídas), `result` (resultado do mês), `isOwnTransferCategory` (transferência entre contas do próprio usuário), `postedCount`/`uncategorizedCount`/`categoriesUnavailable`, `transactions_status` e o bloco `mes`.
    - A story 9.5 recebe o checklist marcado, os arquivos alterados e as evidências, com a nota de que a "seção" do critério 1 é entregue como dado em `/api/financas` e a tela vem na SPEC-118.

## Telas

Nenhuma tela nova ou alterada. A story fala em "a seção mostra entradas, saídas e resultado"; pelo contrato do épico, a página `/financas` nasce na SPEC-118, e esta spec entrega o dado pronto no bloco `mes` de `/api/financas`. O critério da story é verificado pela resposta da rota.

## Critérios de aceite

| ID | Critério | Verificação |
|---|---|---|
| CA1 | RN-29: `countsInCashFlow` é `true` só para `POSTED` fora do grupo `04`. `PENDING`, `CANCELED`, `DECLINED`, outro status e transferência entre contas do próprio usuário (`04000000`, `04010000`, `04020000`, `04030000`) dão `false`; pagamento de fatura (`05100000`), transferência para terceiros (`05090000`/filhas), mesma instituição (`05060000`) e sem categoria dão `true` | unitário (`packages/core/test/cash-flow.test.ts`, nomes citando RN-29) |
| CA2 | RN-29: `cashFlowByCompetence` soma entradas e saídas por competência pela data civil, ignora as que não contam e as fora das competências pedidas, e devolve zeros para competência sem transação. Uma transação com data civil `2026-12-31` conta em `2026-12` | unitário (`cash-flow.test.ts`) |
| CA3 | RN-29: `monthCashFlow` soma os totais de várias contas e dá `resultCents = entradas − saídas`, negativo quando as saídas são maiores; lista vazia dá zeros; valor negativo ou não inteiro e data inválida lançam `RangeError` | unitário (`cash-flow.test.ts`) |
| CA4 | `listTransactions` chama `/v2/transactions?accountId=&dateFrom=&dateTo=` (e `after` quando há cursor) com a API key e nenhum outro parâmetro (sem `pageSize`/`page`), valida com Zod, extrai `after` de `next` no formato real (query string relativa `?accountId=…&after=<cursor codificado>`) e lança `PluggyApiError`/`PluggyResponseError` sem dado da transação na mensagem | unitário (`client.test.ts`, `fetch` falso) |
| CA5 | RN-29: `normalizeTransaction` converte `2027-01-01T02:30:00Z` (23h30 de 31/12 em São Paulo) para `2026-12-31`; usa `type` para a direção e o módulo de `amount` para o valor; usa `amountInAccountCurrency` em moeda estrangeira; lê `categoryId` (nunca o texto `category`), e o texto "Same person transfer" sem `categoryId` não exclui; rejeita sem `id`, `date`, `type`, `status` ou com valor inválido; nunca lê `description`/`paymentData`/`merchant` | unitário (`transactions.test.ts`) |
| CA6 | `fetchAllCursorPages` segue o cursor até `null`; cursor repetido, `id` duplicado ou mais de `maxPages` páginas dão falha | unitário (`resource-sync.test.ts`) |
| CA7 | Depois de sincronizar um item `UPDATED`/`SUCCESS` com duas contas de depósito e um cartão, `cash_flow_totals` tem uma linha por conta de depósito e por competência (corrente e anterior), com os totais de RN-29; o cartão não é consultado; `transactions_status = 'ok'` e `transactions_synced_at` = data da origem, nunca `now()` | integração (`connection.test.ts`, banco de teste, Pluggy falsa) |
| CA8 | Ressincronizar o mesmo período, com data da origem igual ou posterior, não duplica: os totais ficam iguais aos de uma única sincronização | integração (`cash-flow-repository.test.ts`, `connection.test.ts`) |
| CA9 | Uma transação `PENDING` não conta; na sincronização seguinte, com data da origem posterior e a mesma transação como `POSTED`, ela entra no total | integração (`connection.test.ts`) |
| CA10 | Falha parcial: com `/v2/transactions` respondendo 500, transação rejeitada, cursor inconsistente ou `PARTIAL_SUCCESS` com `transactions.isUpdated = false`, os investimentos e as contas são gravados normalmente, `syncConnection` não lança, `transactions_status = 'failed'` e os totais anteriores ficam intactos | integração (`connection.test.ts`) |
| CA11 | Precisa autorizar: item cujo `products` não tem `TRANSACTIONS`, ou `403` em `/v2/transactions`, dá `transactions_status = 'not_authorized'`, sem chamada no primeiro caso e sem afetar investimentos e contas | integração (`connection.test.ts`) |
| CA12 | Monotonicidade: data da origem anterior à gravada é descartada (`stale`); data igual com as competências já gravadas não chama `/v2/transactions` (`unchanged`); data igual depois da virada do mês regrava as competências novas e apaga a que saiu da janela | integração (`cash-flow-repository.test.ts`, `connection.test.ts`) |
| CA13 | Item pendente ou em erro não chama `/v2/transactions` e não muda `transactions_status` nem os totais; um `429` nas contas impede a etapa das transações | integração (`connection.test.ts`) |
| CA14 | Job periódico: um `429` em `/v2/transactions` interrompe o lote (`rateLimited: true`, as seguintes vão para `skipped`), e a conexão atual é contada pelo resultado dos investimentos | integração (`sync-job.test.ts`) |
| CA15 | `GET /api/financas` devolve `mes.current` e `mes.previous` com `competence`, entradas, saídas, resultado, `accounts` e `syncedAt`, somando só as conexões do ambiente configurado; sem totais, o bloco tem `null`; sem sessão, `401` | unitário (`finances/handlers.test.ts`) + integração (`finances/service.test.ts`) |
| CA16 | Nenhum log, mensagem ou resposta de erro, e nenhuma coluna do banco, contém descrição, contraparte, categoria ou valor individual de transação (busca por valores marcados nas transações falsas) | unitário + integração (busca nos logs gerados e no dump das tabelas do teste) |
| CA17 | Migração `0021_cash_flow_totals.sql` cria `cash_flow_totals` (PK `(account_id, competence)`, FK em cascata, `CHECK` de competência e de valores não negativos) e as colunas `transactions_status` (com `CHECK`) e `transactions_synced_at` em `connections`. Apagar a conta ou a conexão apaga os totais | integração (`schema.test.ts`) |
| CA18 | `make lint` e `make test` verdes; `make e2e` continua verde (sem tela nova) | comando |
| CA19 | RN-29: `cash_flow_totals` grava por conta e competência `posted_count` e `uncategorized_count` (lançadas sem `categoryId`; pendentes não contam), substituídos a cada sincronização; `monthCategoryCoverage` soma as contas e `categoriesUnavailable` é `true` só com mais da metade sem categoria; `mes.current`/`previous` expõem `postedCount`, `uncategorizedCount` e `categoriesUnavailable` | unitário (`cash-flow.test.ts`) + integração (`connection.test.ts`, `cash-flow-repository.test.ts`, `finances/service.test.ts`, `finances/handlers.test.ts`) |

**Casos adversariais:**
- Transação na fronteira do mês (23h30 de 31/12 em São Paulo, que já é 1º/1 em UTC): CA2 e CA5.
- Pendente, cancelada, recusada ou de status desconhecido: CA1.
- Transferência entre contas do próprio usuário: CA1 e CA5 (quando a Pluggy a categoriza).
- Ressincronização, job, webhook e botão concorrentes: CA8 e CA12, com a trava por `itemId`.
- Resposta malformada, cursor em laço ou volume acima do limite: CA4, CA6 e CA10.
- Limite de requisições (360/min): CA14, mais leitura sequencial das contas.
- Item de outro usuário ou ambiente: as validações de `syncConnection` já recusam antes; CA15 cobre a leitura.
- Vazamento de dado de transação: CA16.

## Fora de escopo

- Tela: a seção do mês aparece na página `/financas` da SPEC-118. Rótulo de "precisa autorizar transações" na Carteira também fica para lá (o dado já sai em `ConnectionDto.transactionsStatus`).
- Lista de transações, categorias, orçamento e metas (PRD).
- Transações de cartão e o cálculo da fatura (SPEC-115 usa o `balance` do cartão).
- Webhooks `transactions/created|updated|deleted` e coleta incremental por `createdAtFrom`: a coleta relê a janela inteira a cada sincronização que tiver dado novo.
- Competências anteriores à anterior (histórico de 12 meses).
- Alerta "saídas maiores que entradas" e a razão parcelas/entradas (RN-30, SPEC-118), que vão ler este bloco.
- Excluir a aplicação automática em investimentos ("Automatic investment") das saídas: RN-29 não a exclui (ver dúvidas).

## Desenho técnico

**Arquivos:**
- `packages/core/src/cash-flow.ts`, `packages/core/src/index.ts` e `packages/core/test/cash-flow.test.ts`.
- `apps/web/src/db/schema.ts`, `apps/web/drizzle/0021_cash_flow_totals.sql` e `drizzle/meta` (gerados pelo `drizzle-kit`), mais `apps/web/src/db/schema.test.ts`.
- Em `apps/web/src/server/open-finance/`:
  - `client.ts`: `listTransactions`.
  - `resource-sync.ts`: recurso `transactions` e `fetchAllCursorPages`.
  - `transactions.ts` (novo): `normalizeTransaction`, `transactionWindow(now)` (competências e `dateFrom`/`dateTo`).
  - `cash-flow-repository.ts` (novo): `replaceCashFlowTotals`, `readCashFlowCoverage`, `listMonthTotals`.
  - `connection.ts`: a etapa das transações e `SyncResult.transactions`.
  - `repository.ts`: as colunas novas em `connectionColumns`/`ConnectionRow`.
  - `handlers.ts`: `toConnectionDto`.
  - `sync-job.ts`: `429` das transações.
  - Os testes de cada um.
- `apps/web/src/server/contracts/open-finance.ts` (`ConnectionDto`) e `apps/web/src/server/contracts/finances.ts` (`MonthBlockDto`, `MonthCashFlowDto`).
- `apps/web/src/server/finances/service.ts` (bloco `mes`) e os testes.
- `docs/arquitetura/modelo-de-dados.md`, `api.md` e `fontes-de-dados.md`; `docs/dominio/glossario.md`; a story 9.5.

**Dados (`cash_flow_totals`, conforme o contrato do épico):**

| Coluna | Tipo |
|---|---|
| `account_id` | `uuid`, FK `accounts`, `on delete cascade` |
| `user_id` | FK `user`, `on delete cascade` |
| `competence` | `text`, `CHECK (competence ~ '^[0-9]{4}-(0[1-9]\|1[0-2])$')` |
| `inflow_cents` | `bigint not null`, `CHECK >= 0` |
| `outflow_cents` | `bigint not null`, `CHECK >= 0` |
| `posted_count` | `integer not null default 0` (lançadas da competência) |
| `uncategorized_count` | `integer not null default 0`, `CHECK 0 <= uncategorized_count <= posted_count` (lançadas sem `categoryId`) |
| `observed_at` | `timestamptz not null` (data da origem do conjunto) |

- PK `(account_id, competence)` e índice em `user_id`.
- Sem `connection_id`: a conexão vem pela junção com `accounts`, e a FK em cascata apaga os totais quando a conta some ou a conexão é apagada.
- `connections` ganha `transactions_status` e `transactions_synced_at` (item 3).

**Fluxo da etapa (resumo):**
```
contas elegíveis (accounts: deposit, BRL) ─┐
now → transactionWindow → competências ────┤
                                           ▼
 para cada conta, em sequência:  fetchAllCursorPages(listTransactions)
     → normalizeTransaction (rejeitada = failed)
     → cashFlowByCompetence(txs, [previous, current])   (núcleo, na memória)
 → replaceCashFlowTotals (trava por itemId, monotonicidade, substitui)
 → transações descartadas da memória
```

**Decisões:**
- **`/v2/transactions` com cursor, não o endpoint por página.** A Pluggy remove `GET /transactions` (por página) em 31/12/2026, antes de o épico estar em produção. Por isso a assinatura de `listTransactions` muda em relação ao contrato. Alternativa descartada: implementar por página e migrar depois, o que entregaria código com prazo de validade de duas semanas.
- **Só totais no banco; conta feita na memória** (ADR 0011). As transações de uma conexão vivem só durante a etapa. Alternativa descartada: guardar transações (como o sistema anterior), que é mais dado pessoal sem uso.
- **Substituir, não somar.** A cada sincronização com dado novo, os totais das duas competências são recalculados do zero e sobrescrevem os anteriores. Isso garante que ressincronizar não duplica e que a pendente que vira lançada entra no total, sem rastrear `id`. Alternativa descartada: acumular por `id` de transação, que exigiria guardar os `id`.
- **Data igual também regrava.** A janela depende de `now` (competência corrente), então o mesmo snapshot da Pluggy produz competências diferentes na virada do mês. Para não gastar chamadas à toa, a leitura é pulada quando a data e a cobertura das competências já batem.
- **Direção por `type`, valor pelo módulo de `amount`.** É o que a documentação manda para contas; o sinal de `amount` só é documentado para cartão.
- **Competência no servidor por `civilDateInSaoPaulo`, regra no núcleo por data civil.** O núcleo não usa fuso nem `Date` (`competence.ts`); a conversão do instante UTC fica no normalizador, com teste citando RN-29 nos dois lados. A Pluggy manda `date` em UTC e diz para subtrair 3 horas; `civilDateInSaoPaulo` faz isso pelo `Intl`, inclusive em datas antigas com horário de verão.
- **Janela com um dia de folga.** A documentação não diz o fuso de `dateFrom`/`dateTo`; a folga garante que a transação das 23h30 do último dia venha, e o filtro exato é pela competência.
- **Transferência própria pelo `categoryId` do grupo `04` (revisão de 13/12/2026).** O grupo "Same person transfer" (`04000000` e as filhas `04010000`, `04020000`, `04030000`) é o único sinal da Pluggy que fala em "mesmo titular", e o código é estável (o texto `category` muda com o idioma e a tradução; o Cata-Centavo achou erros de digitação nas traduções). O grupo `04` não inclui terceiros: transferências para terceiros ficam em `05090000` e filhas, e "mesma instituição" em `05060000`, ambas contando normalmente. A regra é `/^04[0-9]{6}$/` (oito dígitos), porque há códigos de nove dígitos (`200400000`) que um prefixo solto confundiria. `TRANSFERENCIA_MESMA_INSTITUICAO` é "mesma instituição" e pegaria Pix para terceiros no mesmo banco; comparar CPF de pagador e recebedor (`paymentData`) exigiria ler dado pessoal. Sem o enriquecimento, `categoryId` vem nulo e nenhuma transferência é excluída (RN-29: "quando a instituição as identifica"); a falta é medida pelo indicador abaixo. Antes, a regra era o prefixo de texto "same person transfer" em `category`.
- **Cobertura de categoria por conta e competência (revisão de 13/12/2026).** O enriquecimento pode parar (fim do período de teste ou do contrato) sem nenhum erro: as transferências próprias voltariam a contar caladas. A etapa grava `posted_count` e `uncategorized_count` em `cash_flow_totals` (só contagens, sem identificar transação), e o bloco `mes` expõe `postedCount`, `uncategorizedCount` e `categoriesUnavailable` (mais da metade das lançadas sem categoria; "todas" está incluído). A SPEC-118 decide o texto do alerta. As pendentes não entram na contagem porque não entram no fluxo. As colunas entram na própria migração `0021`, que ainda não foi para a `main`. Alternativa descartada: um sinal por conexão, que esconderia a conta sem categoria no meio de outras com categoria.
- **Pagamento de fatura conta como saída** (RN-29: "o pagamento da fatura já é a saída"). Por isso não se excluem "Credit card payment" (`05100000`) nem `PAGAMENTO_FATURA`, ao contrário do `isCreditCardPayment` do sistema anterior, que tirava o pagamento e somava as compras do cartão, e ao contrário do Cata-Centavo, que o exclui porque soma as compras do cartão no gasto.
- **Cursor e parâmetros de `/v2/transactions` (revisão de 13/12/2026).** `next` é query string relativa (`?accountId=…&after=…`); o cliente extrai o `after` com `URLSearchParams` (testado com esse formato e com cursor codificado). O tamanho da página é do servidor: nada de `pageSize`, que dá `400`. Os filtros de data são `dateFrom`/`dateTo` na documentação oficial (consultada de novo em 13/12/2026); falta confirmar no sandbox que a API os aceita junto com `after`, porque o Cata-Centavo nunca os usou (só testou `from`/`to`, recusados com `400`).
- **Só `POSTED` conta.** A Pluggy só tem `POSTED` e `PENDING`; outros textos (cancelada, recusada) ficam fora por segurança. Status ausente rejeita a transação, em vez de contá-la como fazia o sistema anterior.
- **Transação rejeitada impede a troca do conjunto**, como contas e investimentos: um resultado errado sem aviso é pior que um resultado antigo com data.
- **Todas as contas de depósito em BRL**, inclusive poupança (a story fala em "contas de depósito"). Diferente do caixa (RN-26), que soma só conta corrente. Ver dúvidas.
- **Etapa das transações usa o último conjunto válido de contas** quando a etapa das contas falha na mesma execução, para um recurso não derrubar o outro. Depois de `429`, não tenta: o lote vai parar de qualquer jeito.
- **Leitura sequencial e teto de 20 páginas por conta.** Uma conexão típica gasta 1 requisição por conta de depósito; o teto evita uma conta anômala consumir o limite de 360 req/min do IP.
- **`current = null` logo após a virada do mês**, em vez de zeros inventados: zero seria um fato falso para o alerta de RN-30.
- **Ajustes da revisão (13/12/2026):**
  - **Só as competências que o snapshot cobre são gravadas.** Uma competência que começa depois da data civil (São Paulo) de `observedAt` não ganha linha: com a data da origem igual e o mês virado, o conjunto é do mês anterior e um 0/0 na competência nova seria fato falso (o `current` deixaria de ser `null`). `competencesCoveredBy` faz o corte na etapa (`cash-flow-sync.ts`) e de novo em `replaceCashFlowTotals`, e `coversExactly` compara com essa mesma cobertura esperada; assim a rodada seguinte com a mesma data não relê a Pluggy.
  - **`429` nos empréstimos também pula as transações**, como o das contas: o lote já vai parar.
  - **A confirmação sem leitura refaz a cobertura sob a trava.** `confirmCashFlowUnchanged` recebe as competências da janela e, dentro de `withItemLock`, relê as contas elegíveis e as linhas gravadas antes de marcar `ok`; se outra execução mudou a cobertura entre a leitura e a trava, devolve `false` e a etapa relê a Pluggy.

**Fontes da documentação (consultadas em 13/12/2026):**
- `docs.pluggy.ai/en/reference/transaction/transactions-list-by-cursor`
- `docs.pluggy.ai/reference/transactions-list-1` (descontinuado até 31/12/2026)
- `docs.pluggy.ai/docs/transactions`
- `docs.pluggy.ai/docs/transaction-categories` e `docs.pluggy.ai/reference/categories-list`
- `docs.pluggy.ai/en/docs/developer-tools/rate-limits`
- Sistema anterior: `paridade-risco-mobile/apps/api/src/lib/pluggy/client.ts`, `sync.ts`, `repository.ts` e `financial-overview-rules.ts`.

**ADR:** `docs/adr/0011-saude-financeira-pelo-open-finance.md` (sem ADR nova).

## Testes

- **Unitários e de integração (`make test`), sem rede real:** a Pluggy é sempre um `fetch` falso; o banco é o de teste (`getDb()`).
  - `cash-flow.test.ts`: CA1–CA3, com nomes como "RN-29: transação pendente não conta" e "RN-29: transação de 31/12 conta em dezembro".
  - `client.test.ts`: CA4.
  - `transactions.test.ts`: CA5, com "RN-29: 23h30 de 31/12 em São Paulo conta em dezembro".
  - `resource-sync.test.ts`: CA6.
  - `connection.test.ts` e `cash-flow-repository.test.ts`: CA7–CA13.
  - `sync-job.test.ts`: CA14.
  - `finances/handlers.test.ts` e `finances/service.test.ts`: CA15 e CA16.
  - `schema.test.ts`: CA17.
- **Ponta a ponta:** sem tela nova; `make e2e` só precisa continuar verde.
- **Complementar (sandbox real, com credenciais):** sincronizar um conector de sandbox e conferir: unidade de `amount`; formato de `date` (instante completo ou meia-noite UTC); aceitação e fuso de `dateFrom`/`dateTo` (inclusive com `after`); `categoryId` de uma transferência própria. Se não for executado, fica registrado como "não executado", nunca como "aprovado".
- Nenhum teste altera `config/metodologia-v1.json` nem `docs/dominio/vetores-de-teste.md`.

## Passos de produção

- A migração `0021_cash_flow_totals.sql` roda pelo fluxo normal de deploy.
- Conferir no painel da Pluggy que a assinatura inclui `TRANSACTIONS` (já pedido pelo Connect Token desde a SPEC-113) e se o enriquecimento de categorias está contratado; sem ele, transferências próprias não são excluídas.
- Depois do deploy, a próxima sincronização (job ou webhook) preenche os totais das conexões existentes.

## Riscos e dúvidas

- **Data à meia-noite UTC:** se alguma instituição mandar só a data (`AAAA-MM-DDT00:00:00Z`), a conversão para São Paulo joga a transação para a véspera, e a do dia 1º cai no mês anterior. A spec segue a documentação ("subtraia 3 horas"); o teste no sandbox confirma. Se acontecer, a correção é tratar meia-noite UTC exata como data civil, por decisão do dono.
- **Categorias pagas:** sem o enriquecimento, `categoryId` vem nulo e transferências entre contas próprias inflam entradas e saídas (o resultado não muda quando as duas contas estão conectadas). Agora isso fica visível em `categoriesUnavailable`; o plano da Pluggy continua a confirmar com o dono.
- **`dateFrom`/`dateTo` com `after`:** documentados, mas não testados contra a API real; se a API recusar a combinação, a página seguinte daria `400` e a coleta ficaria `failed` (nunca total errado). Confirmar no sandbox.
- **Poupança no fluxo:** a story fala em "contas de depósito", e a spec inclui a poupança; o caixa (RN-26) a exclui. Uma transferência corrente → poupança não identificada aparece como saída numa e entrada noutra. Confirmar com o dono.
- **Aplicação automática em investimentos** sai como saída. RN-29 não a exclui; mudar é decisão de regra.
- **Volume:** acima de 20 páginas (10.000 transações em dois meses) por conta, a coleta falha e o mês fica antigo. É improvável para pessoa física; o número pode subir se aparecer.
- **Limite de 360 req/min por IP:** com muitas conexões e contas, o job pode bater o limite; o `429` interrompe o lote e a próxima execução continua.

## Histórico

- 2026-12-13: criação, seguindo o contrato comum do épico 9 e as decisões finais da SPEC-113.
- 2026-12-13: ajustes da revisão (cobertura do snapshot na virada do mês, `429` nos empréstimos, cobertura refeita sob a trava); ver Decisões.
- 2026-12-13: revisão aprovada pelo dono (Fernando) a partir do estudo do projeto Cata-Centavo (`docs/research` e o cliente Pluggy dele) e da documentação oficial: `next` é query string relativa (testes com o formato real) e nenhum parâmetro fora da lista vai à API (sem `pageSize`); transferência própria pelo `categoryId` do grupo `04` em vez do texto "Same person transfer", com o pagamento de fatura (`05100000`) seguindo como saída; `posted_count`/`uncategorized_count` em `cash_flow_totals` (migração `0021` regenerada) e `postedCount`/`uncategorizedCount`/`categoriesUnavailable` no bloco `mes` (CA19), para a SPEC-118 alertar.
