# SPEC-116: feat: traz os empréstimos das conexões e soma as parcelas às obrigações

**Issue:** #116 · **PRD:** RF-72 (RN-28; RN-30, alerta "Empréstimo com dados incompletos"; RNF-04, RNF-05) · **Fonte do escopo:** `docs/stories/9.4.emprestimos.story.md` · **Classe:** implementacao-complexa · **Tamanho:** M
**Status:** pronta · **Atualizada em:** 2026-12-13 · **Depende de:** #113 (contas, mecanismo de recurso e `/api/financas`) e #115 (`obligations.ts` e bloco `obrigacoes`)

## Contexto

O épico 9 (ADR 0011) amplia a leitura da Pluggy. A SPEC-113 criou o mecanismo comum de coleta por recurso: `resource-sync.ts` (`SyncedResource`, `RESOURCE_PRODUCT`, `RESOURCE_DETAIL_KEY`, `productAuthorization`, `productCollected`, `productSyncedAt`, `fetchAllPages`, `collectResource`, que nunca lança), `resource-repository.ts` (`recordResourceStatus`), as colunas `<recurso>_status`/`<recurso>_synced_at` em `connections`, o Connect Token que já pede `LOANS` (`REQUESTED_PRODUCTS`), o estado "precisa autorizar" e o serviço `loadFinances` por trás de `GET /api/financas`. A SPEC-115 cria `packages/core/src/obligations.ts` com `Obligation { source: "credit_card" | "loan", amountCents, dueDate }`, `classifyObligation` e `dueObligationsTotal` (RN-28) e o bloco `obrigacoes`. A SPEC-114 usa esse total no aporte sugerido (RN-27).

Esta spec acrescenta o recurso `loans` a esse mecanismo, sem mudá-lo. Ela segue o contrato comum do épico (`specs/epico-9-contrato.md`, com as "Decisões finais da SPEC-113", que prevalecem): tabela `loans`, migração `0020`, `listLoans` no `PluggyClient`, colunas `loans_status`/`loans_synced_at`, bloco `emprestimos` no `FinancesDto` e parcelas como `Obligation` de `source: "loan"`.

Valem também as decisões do épico 7 que a SPEC-113 reaproveita: minimização (nada de `raw_data`), sandbox e produção separados, último conjunto válido, data da origem (nunca `now()`) e política de moeda (só `BRL` explícito vira centavos).

### O que a documentação da Pluggy diz (consultada em 13/12/2026)

- **Produto e cobertura:** o produto se chama `LOANS` na lista `item.products` e no Connect Token (SPEC-113). A cobertura de empréstimos é só do conector de **Open Finance** (`docs.pluggy.ai/docs/loans-coverage`). Num item sem esse produto, o recurso não vem, e o `statusDetail` tem a chave `loans` (SPEC-113).
- **Endpoint:** a referência lista `GET /loans` ("List", `docs.pluggy.ai/reference/loan`) e `GET /loans/{id}` (`v2.docs.pluggy.ai/en/reference/loan/loans-retrieve`). A página da listagem não abriu com os parâmetros. O sistema anterior chamava `GET /loans?itemId=` (`paridade-risco-mobile/apps/api/src/lib/pluggy/client.ts`). Esta spec usa `itemId`, `page` e `pageSize`, e espera a mesma resposta paginada de `/investments` e `/accounts` (`{ page, total, totalPages, results }`), validada com Zod. A confirmação no sandbox fica em "Riscos e dúvidas".
- **Campos do empréstimo** (`docs.pluggy.ai/docs/loans` e o tipo `Loan` do `pluggy-sdk`):
  - `id` (obrigatório), `itemId`, `productName` (obrigatório: "nome da operação de crédito divulgado ao cliente"), `type`, `kind` (`LOAN`, `FINANCING`, `INVOICE_FINANCING` ou `UNARRANGED_ACCOUNT_OVERDRAFT`), `date` (data da coleta), `currencyCode` (obrigatório).
  - `contractAmount` (valor contratado), `contractDate`, `dueDate` ("data de vencimento do empréstimo", o vencimento **final** do contrato), `firstInstallmentDueDate`, `installmentPeriodicity` (`WITHOUT_REGULAR_PERIODICITY`, `WEEKLY`, `FORTNIGHTLY`, `MONTHLY`, `BIMONTHLY`, `QUARTERLY`, `SEMESTERLY`, `YEARLY`, `OTHERS`), `CET` (custo efetivo total anual), `amortizationScheduled` (`SAC`, `PRICE`, `SAM`, ...).
  - `interestRates[]`: `taxType`, `interestRateType`, `taxPeriodicity` (`MONTHLY`/`YEARLY`; o exemplo usa os códigos do Open Finance `AM`/`AA`), `preFixedRate` e `postFixedRate` ("1 = 100%").
  - `installments`: `totalNumberOfInstallments`, `typeNumberOfInstallments` (`DAY`, `WEEK`, `MONTH`, `YEAR`, `WITHOUT_TOTAL_PERIOD`), `contractRemainingNumber`, `typeContractRemaining`, `paidInstallments`, `dueInstallments`, `pastDueInstallments` (contagens) e `balloonPayments[]` (parcelas **não regulares**, com `dueDate` e `amount { value, currencyCode }`).
  - `payments`: `contractOutstandingBalance` ("valor necessário para o cliente quitar a dívida", o saldo devedor) e `releases[]` (pagamentos feitos: `paidDate`, `paidAmount`, `currencyCode`, `installmentId`, `isOverParcelPayment`, que é `true` para pagamento avulso e `false` para a parcela combinada, e `overParcel` com tarifas e encargos pagos fora da parcela).
  - Campos que o app **não** lê nem grava: `contractNumber`, `ipocCode`, `cnpjConsignee`, `warranties`, `contractedFees`, `contractedFinanceCharges`, `disbursementDates`, `settlementDate`.
- **Achado importante:** o contrato da Pluggy **não tem** o valor da parcela regular nem a data da próxima parcela. A documentação confirma isso nas duas versões (`docs.pluggy.ai/docs/loans`, `v2.docs.pluggy.ai/en/docs/products/loans`). O sistema anterior (`loan-normalizer.ts`) procurava `installments.installmentAmount`, `nextDueDate` e outros caminhos que não existem no contrato, e por isso quase todo empréstimo dele saía sem parcela e sem vencimento. Esta spec deriva os dois de campos documentados (comportamento, item 3), de forma conservadora: na dúvida, o campo fica nulo e o empréstimo aparece como incompleto.
- **Unidade:** como nas contas (SPEC-113), os valores são lidos como reais com casas decimais e convertidos por `money.ts`.

## Objetivo

Na mesma sincronização dos investimentos e das contas, trazer os empréstimos de cada conexão com saldo devedor, parcela, taxa, próximo vencimento e vencimento final; marcar o empréstimo incompleto quando faltar saldo devedor, parcela ou próximo vencimento; e fazer a próxima parcela entrar nas obrigações (RN-28), e portanto no aporte sugerido (RN-27). Os dados saem pelo bloco `emprestimos` de `/api/financas`, sem tela nova: a tela `/financas` nasce na SPEC-118. Uma falha nos empréstimos nunca derruba os investimentos nem as contas.

## Comportamento esperado

1. **Cliente (`client.ts`).** Novo método `listLoans(itemId, page, pageSize = 500)`: chama `GET /loans?itemId=&page=&pageSize=` com a API key e valida a resposta com o mesmo esquema Zod de página (`{ results: record[], total: int >= 0, totalPages: int >= 0 }`). Erro HTTP lança `PluggyApiError("list loans", status)`; resposta inválida lança `PluggyResponseError("list loans")`. `REQUESTED_PRODUCTS` não muda (já tem `LOANS`).
2. **Recurso `loans` (`resource-sync.ts`).** Só acréscimos, sem mudar o mecanismo:
   - `SyncedResource` passa a incluir `"loans"`.
   - `RESOURCE_PRODUCT.loans = "LOANS"` e `RESOURCE_DETAIL_KEY.loans = "loans"`.
   - `productAuthorization`, `productCollected`, `productSyncedAt`, `fetchAllPages` e `collectResource` valem para `loans` como valem para `accounts`: item sem `LOANS` em `products` ou `403` dá `not_authorized`; `PARTIAL_SUCCESS` com `statusDetail.loans.isUpdated = false`, erro de API, página incompleta, registro rejeitado, falta de data da origem ou falha ao gravar dão `failed`; `429` dá `failed` com `rateLimited: true`; item pendente ou em erro dá `skipped`.
3. **Normalização (`loans.ts`, novo em `apps/web/src/server/open-finance/`).** `normalizeLoan(resource, observedAt) → LoanValues | null | "ignored"`. `null` é empréstimo **rejeitado** (impede a troca do conjunto, como nas contas); `"ignored"` é registro fora do escopo, que não é gravado nem conta como rejeitado.
   - **Identificação:** sem `id`, rejeitado. `source_loan_id` recebe o `id`.
   - **Cheque especial fora:** `kind = "UNARRANGED_ACCOUNT_OVERDRAFT"` dá `"ignored"`. O cheque especial já aparece como saldo negativo da conta (RN-26, SPEC-113), e gravá-lo aqui contaria a mesma dívida duas vezes. Os demais `kind` (ou `kind` ausente) seguem.
   - **`product_name`:** `productName` e, na falta dele, o rótulo fixo "Empréstimo" (ou "Financiamento" quando `kind = "FINANCING"`). A mesma regra da SPEC-113 vale aqui: texto com uma sequência de 4 ou mais dígitos, ou vazio, vira o rótulo fixo, para um número de contrato nunca chegar ao banco. `contractNumber`, `ipocCode` e `cnpjConsignee` nunca são lidos.
   - **Moeda:** `currencyCode` segue a política das contas. `BRL` explícito converte; moeda estrangeira válida grava o `currency_code` e deixa `outstanding_balance_cents` e `installment_cents` nulos (o empréstimo fica incompleto); moeda ausente ou inválida rejeita.
   - **`outstanding_balance_cents`:** `payments.contractOutstandingBalance` por `centsFrom` (não aceita negativo). Ausente vira `null`. Negativo, malformado ou com overflow rejeita.
   - **`installment_cents` (parcela):** o `paidAmount` do pagamento **regular** mais recente: entre `payments.releases[]` com `isOverParcelPayment === false`, `paidDate` válido e `currencyCode` `BRL` (ou ausente, herdando o do empréstimo), o de maior `paidDate`; empate no mesmo dia fica com o primeiro da lista. Sem pagamento regular, `null`; `paidAmount` igual a zero no pagamento escolhido também vira `null` (parcela ausente, empréstimo incompleto). `paidAmount` negativo ou malformado nesse pagamento escolhido rejeita o empréstimo. Pagamentos avulsos (`isOverParcelPayment = true`) e `overParcel` não entram.
   - **`next_due_date` (próximo vencimento):** derivado pela função pura `nextInstallmentDueDate` de `packages/core` (item 6), com `firstInstallmentDueDate`, `installmentPeriodicity`, `installments.paidInstallments`, `installments.totalNumberOfInstallments`, `installments.typeNumberOfInstallments` e `dueDate`. Sem dado suficiente, `null`.
   - **`maturity_date`:** `dueDate`, quando for uma data válida.
   - **`interest_rate`:** taxa anual em fração (`0.6` = 60% a.a.). Vem do primeiro item de `interestRates[]` com `taxPeriodicity` anual (`YEARLY` ou `AA`) e `preFixedRate` numérico e não negativo. Taxa só mensal, só pós-fixada ou ausente fica `null`, sem conversão. Taxa nula **não** torna o empréstimo incompleto (nenhuma regra a usa).
   - **Datas:** a Pluggy manda datas de calendário como `AAAA-MM-DD` ou como meia-noite UTC (`2028-01-15T00:00:00.000Z`). O app usa os **10 primeiros caracteres** quando formam uma `CivilDate` válida (`isCivilDate`), sem converter fuso: converter a meia-noite UTC para `America/Sao_Paulo` voltaria um dia. Data malformada vira `null` sem rejeitar.
   - **`observed_at`:** `productSyncedAt(item, "loans")`, igual para todo o conjunto. Sem essa data, a coleta é `failed`.
4. **Coleta dentro de `syncConnection` (`connection.ts`).**
   - Ordem: investimentos (`saveAcquisition`) → contas (SPEC-113) → empréstimos, com o mesmo `connection.id`. Se a coleta das contas terminou com `rateLimited: true`, a dos empréstimos não é tentada nessa execução e dá `{ status: "skipped" }`, sem mudar o banco.
   - A busca percorre as páginas com `fetchAllPages` (mesma validação de completude). Qualquer empréstimo rejeitado torna a coleta `failed` e preserva o conjunto anterior.
   - A gravação (`replaceLoans`, em `loans-repository.ts`, novo) segue `replaceAccounts`: transação com o mesmo `pg_advisory_xact_lock` por `itemId`, `SELECT ... FOR UPDATE` na conexão, monotonicidade por `connections.loans_synced_at` (anterior → `stale`, nada muda; igual → `unchanged`, só `loans_status = 'ok'`; posterior ou sem data → upsert por `(connection_id, source_loan_id)`, apaga os que sumiram, `loans_status = 'ok'`, `loans_synced_at = observedAt`).
   - Um conjunto válido e **vazio** (`total = 0`) é `ok` e apaga os empréstimos anteriores da conexão: o contrato foi quitado ou não existe mais.
   - `not_authorized` e `failed` gravam só `loans_status` (`recordResourceStatus`). Os empréstimos e o `loans_synced_at` anteriores ficam.
   - `syncConnection` nunca lança por causa dos empréstimos. `SyncResult` ganha `loans: ResourceOutcome`. O job periódico trata `loans.rateLimited === true` como trata o das contas (interrompe o lote; a conexão atual conta pelos investimentos). A resposta, os contadores do job e `source_freshness` continuam refletindo só os investimentos.
5. **Estado na conexão.**
   - `connections` ganha `loans_status` (`text` nulo, `CHECK IN ('ok', 'not_authorized', 'failed')`) e `loans_synced_at` (`timestamptz` nulo), com a semântica da SPEC-113.
   - `ConnectionDto` ganha `loansStatus` e `loansSyncedAt`.
   - Na lista de conexões da Carteira (`ConnectInstitution`, que a SPEC-113 já alterou), o rótulo acrescenta:
     - `not_authorized`: "precisa autorizar empréstimos", com o botão "Reautorizar" da SPEC-113 (um só botão por conexão, mesmo que contas e empréstimos precisem de autorização: o token pede todos os produtos).
     - `failed`: "empréstimos não atualizados na última tentativa", sem botão novo.
     - `ok` ou nulo: nada.
   - Isso não é tela nova: é o mesmo rótulo e o mesmo botão que a SPEC-113 criou.
6. **Núcleo puro (`packages/core`).**
   - **`packages/core/src/loans.ts` (novo):**
     - `type LoanPeriodicity = "MONTHLY" | "BIMONTHLY" | "QUARTERLY" | "SEMESTERLY" | "YEARLY"`.
     - `nextInstallmentDueDate({ firstInstallmentDueDate, periodicity, paidInstallments, totalInstallments, totalInstallmentsType, maturityDate }) → CivilDate | null`. Com `firstInstallmentDueDate` válido, periodicidade de meses (1, 2, 3, 6 ou 12) e `paidInstallments` inteiro `>= 0`, devolve `firstInstallmentDueDate + paidInstallments × período`, em meses de calendário, com o dia limitado ao último dia do mês (31/01 + 1 mês = 28/02 ou 29/02). Devolve `null` quando: falta um desses dados; a periodicidade é outra (`WEEKLY`, `FORTNIGHTLY`, `WITHOUT_REGULAR_PERIODICITY`, `OTHERS`, ausente); `totalInstallments` é inteiro, está em parcelas (`totalInstallmentsType = "MONTH"`, ou ausente com periodicidade `MONTHLY`) e `paidInstallments >= totalInstallments` (não há próxima; com outra unidade, como `DAY` ou `YEAR`, o total é ignorado e só `maturityDate` limita); ou a data passa de `maturityDate`. A data pode estar no passado: parcelas em atraso fazem a próxima não paga ficar vencida, e é isso que RN-28 classifica como "vencida". Sem relógio: não recebe `today`.
     - `type LoanInput = { outstandingBalanceCents: Cents | null; installmentCents: Cents | null; nextDueDate: CivilDate | null }`.
     - `isLoanSettled(loan)`: `outstandingBalanceCents === 0`.
     - `loanMissingFields(loan) → ("outstanding_balance" | "installment" | "next_due_date")[]`, na ordem fixa; vazio para empréstimo quitado. `isLoanIncomplete(loan)` é `loanMissingFields(loan).length > 0` (RN-30, "Empréstimo com dados incompletos").
     - `summarizeLoans(loans) → { count, incompleteCount, totalOutstandingCents: Cents | null, totalInstallmentCents: Cents | null }`. `totalOutstandingCents` só é somado quando **todos** têm saldo devedor; senão é `null` (regra da story). `totalInstallmentCents` segue a mesma regra entre os não quitados (é o insumo da RN-30 "Parcelas pesam nas entradas", que a SPEC-118 calcula). Sem empréstimos, os dois totais são `0`.
     - Valores que não são inteiro seguro de centavos lançam `RangeError` (`assertCents`); data inválida também.
   - **`packages/core/src/obligations.ts` (extensão da SPEC-115):**
     - `loanObligation(loan: LoanInput) → Obligation | null`: empréstimo quitado dá `null`; nos demais, `{ source: "loan", amountCents: loan.installmentCents, dueDate: loan.nextDueDate }`.
     - Parcela sem vencimento vira obrigação "sem data" (`classifyObligation` → `no_date`) e não entra no total, como manda RN-28.
     - **Parcela com vencimento e sem valor:** RN-30 trata "falta valor de alguma obrigação próxima" como liquidez não calculada. A SPEC-115 já define `Obligation.amountCents: Cents | null`, `dueObligationsTotal` (soma só as vencidas e próximas com valor) e `dueObligationsIncomplete` (verdadeiro quando alguma vencida ou próxima não tem valor), refletido em `obrigacoes.incomplete`. A parcela sem valor usa exatamente esse caminho; esta spec não muda a assinatura.
     - Testes com nomes citando RN-28.
   - Exportar tudo por `packages/core/src/index.ts`.
7. **Serviço e rota (`apps/web/src/server/finances/`).**
   - `loadFinances` lê os empréstimos do usuário em conexões do ambiente configurado (`connections.environment = readPluggyEnvironment()`), como o caixa.
   - **Bloco `emprestimos`** (`LoansDto`, em `contracts/finances.ts`):
     ```ts
     type LoansDto = {
       state: "unavailable" | "none" | "complete" | "incomplete";
       notice: string | null;
       authorizationNeeded: boolean; // alguma conexão com loans_status = 'not_authorized'
       syncedAt: string | null;      // menor observed_at, ISO
       totalOutstandingCents: number | null;
       totalInstallmentCents: number | null;
       incompleteCount: number;
       items: LoanItemDto[];
     };
     type LoanItemDto = {
       id: string; // uuid interno, nunca o id da Pluggy nem número de contrato
       productName: string;
       outstandingBalanceCents: number | null;
       installmentCents: number | null;
       nextDueDate: string | null;  // AAAA-MM-DD
       maturityDate: string | null; // AAAA-MM-DD
       interestRate: number | null; // fração anual
       settled: boolean;
       missing: ("outstanding_balance" | "installment" | "next_due_date")[];
     };
     ```
   - **Estados e avisos** (`notice`, textos fixos):

     | `state` | Quando | `notice` |
     |---|---|---|
     | `unavailable` | Nenhuma conexão do ambiente com `loans_status = 'ok'` e nenhum empréstimo gravado (sem conexão, ainda não sincronizado, sem autorização ou só falhas) | "Empréstimos ainda não sincronizados nas conexões." |
     | `none` | Alguma conexão com `loans_status = 'ok'` e nenhum empréstimo gravado | "Nenhum empréstimo nas conexões" |
     | `complete` | Há empréstimos e nenhum incompleto | `null` |
     | `incomplete` | Há ao menos um incompleto | "Há empréstimo com dados incompletos: saldo devedor, parcela ou vencimento não informados pela instituição." |

   - `items` vem ordenado por `nextDueDate` (nulos no fim) e depois por `productName`.
   - **Bloco `obrigacoes`:** `loadFinances` passa a montar a lista de obrigações com as dos cartões (SPEC-115) **mais** `loanObligation` de cada empréstimo, e o bloco usa `dueObligationsTotal` sobre a lista inteira. Assim as parcelas vencidas e próximas entram no total, e o aporte sugerido da SPEC-114 (que lê o mesmo serviço) passa a considerá-las sem mudança no código dela. Se o bloco da SPEC-115 lista as obrigações uma a uma, a parcela entra com `source: "loan"`, o `productName` e o estado de `classifyObligation`.
   - `today` (`AAAA-MM-DD` em `America/Sao_Paulo`) vem do `now` que `loadFinances` já recebe, pela mesma função que a SPEC-115 usa.
   - `GET /api/financas` passa a devolver `emprestimos` junto dos blocos existentes, sem mudar autenticação, `no-store` nem `405`.
8. **Sigilo.** Nenhum dado de empréstimo (nome do produto, saldo, parcela, taxa, datas, ids da Pluggy) vai para log, mensagem de erro, resposta de erro ou serviço externo. Os erros novos carregam só a operação e o status HTTP. `normalizeLoan` não loga o registro rejeitado; só a contagem chega ao `ResourceOutcome`.
9. **Documentação.**
   - `docs/arquitetura/modelo-de-dados.md`: tabela `loans` e as colunas `loans_status`/`loans_synced_at`.
   - `docs/arquitetura/api.md`: o bloco `emprestimos`, as parcelas no bloco `obrigacoes` e os campos novos do `ConnectionDto`.
   - `docs/arquitetura/fontes-de-dados.md`: o endpoint `/loans`, os campos lidos, a derivação da parcela e do próximo vencimento e o que não é lido.
   - `docs/dominio/glossario.md`: `loans`, `outstanding_balance_cents` (saldo devedor), `installment_cents` (parcela), `next_due_date` (próximo vencimento), `maturity_date` (vencimento final), `nextInstallmentDueDate`, `loanObligation`, `summarizeLoans`, `isLoanIncomplete` (empréstimo incompleto), `loans_status` ("precisa autorizar empréstimos").
   - A story 9.4 recebe o checklist, os arquivos alterados e as evidências, com a nota de que os critérios de tela ("aparece", "a seção diz") são entregues como dados em `/api/financas` e ficam visíveis na SPEC-118.

## Telas

Nenhuma tela nova. A página `/financas`, que mostra o bloco `emprestimos`, nasce na SPEC-118 (contrato do épico).

A única mudança visível é o rótulo na lista de conexões da Carteira (`/carteira`), criado pela SPEC-113: "precisa autorizar empréstimos" (com o botão "Reautorizar" já existente) e "empréstimos não atualizados na última tentativa". Sem captura nova: a variação de texto é coberta por teste unitário e pelo e2e, e o estado `precisa-autorizar` da SPEC-113 já tem captura.

## Critérios de aceite

| ID | Critério | Verificação |
|---|---|---|
| CA1 | `listLoans` chama `/loans?itemId=&page=&pageSize=` com a API key, valida a página com Zod e lança `PluggyApiError("list loans", status)` ou `PluggyResponseError` | unitário (`client.test.ts`, `fetch` falso) |
| CA2 | Normalização: saldo devedor de `payments.contractOutstandingBalance`; parcela do pagamento regular mais recente (`isOverParcelPayment = false`), ignorando avulsos; taxa anual de `interestRates` (`YEARLY`/`AA`) e `null` para taxa só mensal; `maturity_date` de `dueDate` pelos 10 primeiros caracteres (`"2028-01-15T00:00:00.000Z"` dá `2028-01-15`) | unitário (`loans.test.ts` do servidor) |
| CA3 | Rejeição e escopo: empréstimo sem `id`, com moeda ausente ou inválida, saldo negativo ou malformado é rejeitado; moeda estrangeira válida grava com valores nulos; `kind = UNARRANGED_ACCOUNT_OVERDRAFT` é ignorado sem contar como rejeitado; `productName` com 4 ou mais dígitos vira "Empréstimo"/"Financiamento"; `contractNumber`, `ipocCode` e `cnpjConsignee` nunca chegam ao valor normalizado | unitário (`loans.test.ts` do servidor) |
| CA4 | `nextInstallmentDueDate`: primeira parcela 2025-01-31, mensal, 1 paga dá 2025-02-28; 0 pagas dá a própria primeira; trimestral, 2 pagas, soma 6 meses; `paidInstallments >= totalInstallments`, periodicidade `WEEKLY`/`OTHERS`/ausente, falta de dado ou data além de `maturityDate` dão `null` | unitário (`packages/core/test/loans.test.ts`) |
| CA5 | RN-30: `loanMissingFields`/`isLoanIncomplete` marcam o empréstimo sem saldo devedor, parcela ou próximo vencimento; empréstimo quitado (saldo 0) não é incompleto. `summarizeLoans` só soma o saldo devedor quando todos têm saldo (senão `null`), faz o mesmo com a parcela entre os não quitados e devolve zeros sem empréstimos. Valor não inteiro lança `RangeError` | unitário (`loans.test.ts` do núcleo, nomes citando RN-30) |
| CA6 | RN-28: `loanObligation` gera `{ source: "loan", amountCents: parcela, dueDate: próximo vencimento }`; quitado dá `null`. Com `today = 2026-12-13`: parcela de 2026-12-10 é vencida, de 2027-01-05 é próxima, de 2027-02-20 é futura, sem data é "sem data"; `dueObligationsTotal` soma cartão + parcelas vencidas e próximas com valor, e `dueObligationsIncomplete` dá verdadeiro quando uma vencida ou próxima não tem valor | unitário (`packages/core/test/obligations.test.ts`, nomes citando RN-28) |
| CA7 | Depois de sincronizar um item `UPDATED`/`SUCCESS` com `LOANS`, `loans` tem os empréstimos da conexão, `loans_status = 'ok'` e `loans_synced_at` igual a `statusDetail.loans.lastUpdatedAt ?? item.lastUpdatedAt`, nunca `now()`; um conjunto vazio válido apaga os anteriores | integração (`connection.test.ts`, banco de teste, Pluggy falsa) |
| CA8 | Falha parcial: com `/loans` respondendo 500, página incompleta, empréstimo rejeitado ou `PARTIAL_SUCCESS` com `loans.isUpdated = false`, os investimentos e as contas são gravados normalmente, `syncConnection` não lança, `loans_status = 'failed'`, e os empréstimos e o `loans_synced_at` anteriores ficam intactos. O contrário também: com `/accounts` falhando, os empréstimos são coletados | integração (`connection.test.ts`) |
| CA9 | Produto não autorizado: item cujo `products` não tem `LOANS`, ou `/loans` respondendo 403, dá `loans_status = 'not_authorized'`, sem chamar `/loans` no primeiro caso, sem afetar investimentos e contas. A Carteira mostra "precisa autorizar empréstimos" e o botão "Reautorizar", e "Sincronizar novamente" continua lá | integração (`connection.test.ts`) + unitário (`connect-institution.test.tsx`) + e2e (`zz-open-finance-loans.spec.ts`) |
| CA10 | Monotonicidade: snapshot com data anterior a `loans_synced_at` é `stale`, data igual é `unchanged`, e duas sincronizações concorrentes do mesmo item terminam com o conjunto mais recente | integração (`loans-repository.test.ts`) |
| CA11 | Item pendente ou em erro não chama `/loans` nem muda `loans_status`. Um `429` em `/loans` interrompe o lote do job; um `429` em `/accounts` faz os empréstimos daquela conexão darem `skipped` sem chamar `/loans` | integração (`connection.test.ts`, `sync-job.test.ts`) |
| CA12 | `GET /api/financas` com sessão devolve o bloco `emprestimos` com `state`, `notice`, totais e itens; sem empréstimos e com uma conexão `loans_status = 'ok'`, `state = "none"` e `notice = "Nenhum empréstimo nas conexões"`; sem conexão coletada, `state = "unavailable"`; com um incompleto, `state = "incomplete"`, `totalOutstandingCents = null` quando falta saldo, e o item traz `missing`. Sem sessão, `401` | unitário (`finances/handlers.test.ts`) + integração (`finances/service.test.ts`) |
| CA13 | Parcelas nas obrigações e no aporte: com caixa R$ 5.000,00, reserva R$ 0, uma fatura próxima de R$ 1.000,00 e uma parcela vencida de R$ 800,00, o bloco `obrigacoes` soma R$ 1.800,00 e o aporte sugerido da SPEC-114 é R$ 3.200,00; uma parcela futura ou sem data não muda esses valores | integração (`finances/service.test.ts`) |
| CA14 | Sandbox e produção não se misturam: empréstimos de conexões do outro ambiente não entram no bloco nem nas obrigações | integração (`finances/service.test.ts`) |
| CA15 | Nenhum log, mensagem ou resposta de erro contém nome do produto, saldo, parcela, taxa, data ou id de empréstimo; nenhum `contractNumber` chega ao banco nem à resposta | unitário (busca nos logs e respostas gerados com empréstimos falsos de valores marcados) + integração (colunas da tabela) |
| CA16 | A migração `0020_loans.sql` cria `loans` (FKs em cascata, índice único `(connection_id, source_loan_id)`, índice em `user_id`, `CHECK` de valores não negativos) e as colunas `loans_status` (com `CHECK`) e `loans_synced_at` em `connections`. Apagar a conexão apaga os empréstimos | integração (`schema.test.ts`) |
| CA18 | Aporte com obrigação sem valor: `dueObligationsFrom` devolve o total conhecido e `incomplete`; com caixa R$ 5.000, fatura próxima R$ 1.000 e parcela próxima sem valor, a sugestão é R$ 4.000 com `obligationsIncomplete: true`, e a tela Plano mostra "Há obrigações sem valor informado; o desconto pode ser maior." junto da conta | unitário (`contribution-suggestion.test.ts`), integração (`finances/service.test.ts`) e componente (`plano/contribution-suggestion.test.tsx`) |
| CA17 | `make lint`, `make test` e `make e2e` verdes | comando |

**Casos adversariais:**
- **Item de outro usuário ou de outro ambiente:** as validações atuais de `syncConnection` recusam antes dos empréstimos; CA14 cobre a leitura.
- **Resposta malformada, paginação incompleta, valor negativo ou com overflow:** CA1, CA3 e CA8.
- **Contrato "parcela" inventado pela instituição:** caminhos fora do contrato documentado (`installmentAmount`, `nextDueDate` no topo) **não** são lidos; sem dado documentado, o campo fica nulo e o empréstimo aparece incompleto (CA2, CA5).
- **Pagamento avulso grande** (amortização extraordinária) não vira a "parcela" (CA2).
- **Data meia-noite UTC** não volta um dia (CA2).
- **31 de janeiro + 1 mês** (CA4).
- **Parcelas em atraso:** a próxima não paga cai no passado e é classificada como vencida (CA4, CA6).
- **Empréstimo quitado** com saldo 0: não é obrigação nem incompleto (CA5, CA6).
- **Cheque especial duplicado:** ignorado aqui, porque já está no saldo negativo da conta (CA3).
- **Parcela sem valor com vencimento próximo:** o aporte sugerido desconta o total conhecido (`dueTotalCents`, a soma das obrigações com valor) e a sugestão sai com `obligationsIncomplete: true`; a tela Plano mostra, junto da conta, "Há obrigações sem valor informado; o desconto pode ser maior." Ex.: caixa R$ 5.000, fatura próxima R$ 1.000 e parcela próxima sem valor sugerem R$ 4.000, com o aviso (CA6).
- **Corrida entre job, webhook e botão:** CA10.
- **Limite da Pluggy (`429`):** CA11.
- **Vazamento:** CA15.
- **Sessão ausente:** CA12.

## Fora de escopo

- A seção de empréstimos na tela `/financas`, os alertas e o estado da saúde financeira (SPEC-118). Esta spec entrega os dados e os textos no DTO.
- Simular quitação, amortização ou portabilidade (story).
- Mais de uma parcela por empréstimo nas obrigações: com várias parcelas em atraso, só a próxima não paga entra, como diz RN-28 ("a próxima parcela").
- Parcelas não regulares (`balloonPayments`), periodicidade semanal ou quinzenal e conversão de taxa mensal em anual.
- Leitura de `GET /loans/{id}`, `/items/{id}/resources` e `/consents`.
- Frescor dos empréstimos em `source_freshness` e `/api/saude`.

## Desenho técnico

**Arquivos:**
- `packages/core/src/loans.ts` (novo), `packages/core/src/obligations.ts` (extensão), `packages/core/src/index.ts`, `packages/core/test/loans.test.ts` e `packages/core/test/obligations.test.ts`.
- `apps/web/src/db/schema.ts`, `apps/web/drizzle/0020_loans.sql` e `drizzle/meta` (gerados pelo `drizzle-kit` depois de 0017, 0018 e 0019 estarem na `main`), `apps/web/src/db/schema.test.ts`.
- Em `apps/web/src/server/open-finance/`:
  - `client.ts`: `listLoans`.
  - `resource-sync.ts`: `"loans"` em `SyncedResource`, `RESOURCE_PRODUCT` e `RESOURCE_DETAIL_KEY`.
  - `loans.ts` (novo): `normalizeLoan`, `LoanValues`.
  - `loans-repository.ts` (novo): `replaceLoans`, `listLoansForUser`.
  - `connection.ts`: etapa dos empréstimos e `SyncResult.loans`.
  - `repository.ts`: colunas novas em `connectionColumns`/`ConnectionRow`.
  - `handlers.ts`: `toConnectionDto`.
  - `sync-job.ts`: `429` dos empréstimos.
  - Os testes de cada um (`client.test.ts`, `loans.test.ts`, `loans-repository.test.ts`, `connection.test.ts`, `sync-job.test.ts`, `resource-sync.test.ts`).
- `apps/web/src/server/contracts/open-finance.ts` (`ConnectionDto`) e `apps/web/src/server/contracts/finances.ts` (`LoansDto`, `LoanItemDto`, `emprestimos` no `FinancesDto`).
- `apps/web/src/server/finances/service.ts` (bloco `emprestimos` e parcelas em `obrigacoes`), `service.test.ts` e `handlers.test.ts`.
- `apps/web/src/app/(app)/carteira/connect-institution.tsx` e `connect-institution.test.tsx`.
- `tests/e2e/helpers/open-finance.ts` (`seedOpenFinanceLoans`, `setLoansStatus`) e `tests/e2e/zz-open-finance-loans.spec.ts`.
- `docs/arquitetura/modelo-de-dados.md`, `api.md` e `fontes-de-dados.md`; `docs/dominio/glossario.md`; a story 9.4.

**Dados (`loans`, conforme o contrato do épico):**

| Coluna | Tipo |
|---|---|
| `id` | `uuid` PK |
| `connection_id` | FK `connections`, `on delete cascade` |
| `user_id` | FK `user`, `on delete cascade` |
| `source_loan_id` | `text` |
| `product_name` | `text` |
| `outstanding_balance_cents` | `bigint`, nulo, `CHECK >= 0` |
| `installment_cents` | `bigint`, nulo, `CHECK >= 0` |
| `interest_rate` | `numeric`, nulo, `CHECK >= 0` (fração anual) |
| `next_due_date` | `date`, nulo |
| `maturity_date` | `date`, nulo |
| `currency_code` | `text`, nulo |
| `observed_at` | `timestamptz` |
| `created_at`, `updated_at` | `timestamptz` |

- Índice único em `(connection_id, source_loan_id)` e índice em `user_id`.
- Só os campos da story: nada de `contractAmount`, `status`, `kind`, `contractNumber` nem `raw_data`.
- `connections` ganha `loans_status` e `loans_synced_at` (comportamento, item 5).

**Decisões:**
- **Parcela = último pagamento regular.** A Pluggy não informa o valor da parcela. O `paidAmount` do pagamento combinado mais recente é o dado documentado mais próximo e é exato na tabela Price (parcela fixa). No SAC ele fica um pouco acima da próxima parcela, o que é conservador para o aporte sugerido. A alternativa de calcular a parcela pela taxa e pelo prazo seria um cálculo financeiro com premissas que a Pluggy não garante. A de deixar sempre nula tornaria todo empréstimo incompleto e a story inútil.
- **Próximo vencimento derivado das contagens**, na função pura `nextInstallmentDueDate` de `packages/core` (regra de calendário testável e sem relógio). Só para periodicidades em meses, e nulo em qualquer dúvida. A data é calculada na sincronização, com as contagens da data observada, e gravada em `next_due_date`; quem classifica vencida, próxima ou futura é RN-28, na leitura, com o `today` do momento.
- **Uma obrigação por empréstimo: a próxima parcela não paga.** É o texto de RN-28. Somar todas as parcelas em atraso seria mais conservador, mas é mudança de regra (ver dúvidas).
- **Parcela sem valor com vencimento: desconta o total conhecido e avisa** (decisão revista na revisão do PR). Ignorar todas as obrigações quando falta uma (total nulo) fazia a sugestão subir: caixa R$ 5.000, fatura R$ 1.000 e parcela sem valor sugeriam R$ 5.000. Agora o aporte sempre desconta `dueTotalCents` quando as obrigações foram consideradas, e `ContributionSuggestionDto` ganha `obligationsIncomplete`, que faz a tela Plano mostrar "Há obrigações sem valor informado; o desconto pode ser maior." O núcleo (`suggestedContribution`) não muda. Somar zero sem aviso esconderia uma dívida próxima (RN-30).
- **Total de parcelas só em parcelas.** `totalNumberOfInstallments` vem na unidade de `typeNumberOfInstallments`; só é comparado com as parcelas pagas em `MONTH` (ou sem unidade e periodicidade mensal). Com `DAY`, `WEEK`, `YEAR` ou `WITHOUT_TOTAL_PERIOD`, comparar dias ou anos com parcelas daria "todas pagas" por engano; aí só `dueDate` limita.
- **Pagamento regular zerado não é parcela.** `paidAmount = 0` no pagamento escolhido vira parcela ausente, em vez de uma obrigação de R$ 0 que sumiria do aporte.
- **Cheque especial (`UNARRANGED_ACCOUNT_OVERDRAFT`) fica fora**, porque já está no saldo negativo da conta corrente (RN-26). Gravá-lo dobraria a dívida.
- **Empréstimo rejeitado impede a troca do conjunto**, como nas contas e investimentos. Campo ausente **não** rejeita: deixa o empréstimo incompleto, que é o que a story pede mostrar.
- **Taxa só anual e pré-fixada**, sem converter a mensal: nenhuma regra usa a taxa, e converter seria cálculo financeiro no servidor. Taxa nula não torna o empréstimo incompleto, porque a story define incompleto só por saldo, parcela e vencimento.
- **Datas pelos 10 primeiros caracteres**, porque a Pluggy representa data de calendário como meia-noite UTC.
- **Textos do bloco no DTO** (`notice`), para a frase "Nenhum empréstimo nas conexões" ser testável já nesta spec e a SPEC-118 só exibir. Distinguir `unavailable` de `none` evita dizer "nenhum empréstimo" quando o produto nem foi autorizado.
- **Rótulo de autorização reaproveita o da SPEC-113**, com um só botão "Reautorizar", porque o Connect Token já pede todos os produtos.

**Fontes da documentação:**
- `docs.pluggy.ai/docs/loans` (entidade Loan)
- `v2.docs.pluggy.ai/en/docs/products/loans`
- `v2.docs.pluggy.ai/en/reference/loan/loans-retrieve`
- `docs.pluggy.ai/reference/loan` (lista `GET /loans`)
- `docs.pluggy.ai/docs/loans-coverage` (só Open Finance)
- Tipo `Loan` do `pluggy-sdk` 0.85.3 (`dist/types/loan.d.ts`)

Todas consultadas em 13/12/2026. Também foram lidos `paridade-risco-mobile/apps/api/src/lib/pluggy/` (`loan-normalizer.ts` e o teste, `client.ts`, `sync.ts`, `financial-health-rules.ts` e a tabela `pluggy_loans` do `schema.ts`).

**ADR:** `docs/adr/0011-saude-financeira-pelo-open-finance.md` (sem ADR nova).

## Testes

- **Unitários e de integração (`make test`), sem rede real:** a Pluggy é sempre um `fetch` falso, e o banco é o de teste (`getDb()`).
  - `packages/core/test/loans.test.ts`: CA4 e CA5, com nomes como "RN-30: empréstimo sem parcela é incompleto".
  - `packages/core/test/obligations.test.ts`: CA6, com nomes como "RN-28: parcela vencida entra nas obrigações próximas".
  - `client.test.ts`: CA1. `loans.test.ts` do servidor: CA2 e CA3.
  - `connection.test.ts`, `resource-sync.test.ts` e `loans-repository.test.ts`: CA7 a CA11.
  - `sync-job.test.ts`: CA11.
  - `finances/handlers.test.ts` e `finances/service.test.ts`: CA12 a CA15.
  - `connect-institution.test.tsx`: CA9.
  - `schema.test.ts`: CA16.
- **Ponta a ponta (`make e2e`):** `zz-open-finance-loans.spec.ts`, com empréstimos e `loans_status` semeados no banco: a Carteira mostra "precisa autorizar empréstimos" e "Reautorizar" (duplo controlado do widget), e `GET /api/financas` com sessão traz o bloco `emprestimos`.
- **Complementar (sandbox real, com credenciais):** conectar o conector de Open Finance do sandbox e conferir a paginação de `/loans`, a unidade dos valores, a presença de `payments.releases` e de `firstInstallmentDueDate`. Se não for executado, fica registrado como "não executado", nunca como "aprovado".
- Nenhum teste altera `config/metodologia-v1.json` nem `docs/dominio/vetores-de-teste.md`.

## Passos de produção

- A migração `0020_loans.sql` roda pelo fluxo normal de deploy.
- Na Pluggy, conferir se a assinatura do time inclui `LOANS` (o Connect Token já pede o produto desde a SPEC-113).
- Depois do deploy, a próxima sincronização preenche os empréstimos. Conexão com "precisa autorizar empréstimos" usa "Reautorizar".

## Riscos e dúvidas

- **Parcela e próximo vencimento são derivados**, porque a Pluggy não os informa. Se o dono preferir não derivar, os dois ficam nulos, todo empréstimo aparece incompleto e as parcelas não entram no aporte sugerido.
- **Várias parcelas em atraso:** RN-28 conta só a próxima. Se o dono quiser somar todas as atrasadas (`pastDueInstallments × parcela`), a mudança é em RN-28 primeiro.
- **`paidInstallments` pode não bater com o calendário** em contratos renegociados ou com carência; nesse caso o próximo vencimento derivado sai errado. A comparação com o `maturityDate` limita o erro, e o teste no sandbox ajuda a ver como as instituições preenchem.
- **Forma da listagem `/loans`:** a página da referência não abriu com os parâmetros. A spec assume a mesma paginação de `/investments` e `/accounts`; se o sandbox mostrar outra forma, o esquema Zod muda antes do merge.
- **Coordenação com a SPEC-115:** alinhada. `amountCents` é `Cents | null`, o total vem de `dueObligationsTotal` e a falta de valor vem de `dueObligationsIncomplete`/`obrigacoes.incomplete`; o estado `settled` (parcela quitada com data passada) é tratado como na SPEC-115.
- **Empréstimos são só de Open Finance:** conexões por outros conectores sempre terão `not_authorized` ou `none`, o que é esperado.

## Histórico

- 2026-12-13: criação, seguindo o contrato comum do épico 9 e as decisões da SPEC-113.
