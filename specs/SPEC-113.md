# SPEC-113: feat: traz as contas de depósito e mostra o caixa disponível

**Issue:** #113 · **PRD:** RF-70 (RN-26; RNF-04, RNF-05) · **Fonte do escopo:** `docs/stories/9.1.contas-de-deposito-e-caixa-disponivel.story.md` · **Classe:** implementacao-complexa · **Tamanho:** G
**Status:** pronta · **Atualizada em:** 2026-12-13 · **Depende de:** #85 (sincronização periódica, webhook e frescor, já entregue)

## Contexto

O épico 9 (ADR 0011) amplia a conexão com a Pluggy: além dos investimentos, o app passa a ler contas de depósito, cartões, transações e empréstimos, só para leitura. Esta é a primeira spec do épico e serve de base para as SPEC-114 a 118. Ela segue o contrato comum do épico (`specs/epico-9-contrato.md`, decidido pelo coordenador): nomes de tabela, colunas, funções e fronteiras abaixo valem para todas as specs do épico.

Hoje, `syncConnection` (`apps/web/src/server/open-finance/connection.ts`) lê o item (`GET /items/{id}`), valida dono e ambiente, classifica a aquisição pelo `status`, `executionStatus` e `statusDetail.investments` e grava conexão e investimentos numa transação serializada por `itemId` (`saveAcquisition`, com `pg_advisory_xact_lock` e monotonicidade por `last_synced_at`). Quem chama `syncConnection` são três caminhos: o botão "Sincronizar novamente" (`POST /api/open-finance/conexoes`), o job periódico (`POST /api/jobs/open-finance`) e o webhook. O Connect Token é criado sem a lista de produtos (`createConnectToken` só manda `itemId` e `options.clientUserId`).

As decisões das specs do épico 7 continuam valendo e esta spec as reaproveita:
- **Minimização (SPEC-82):** nada de `raw_data`; só os campos que as regras usam.
- **Sandbox x produção (SPEC-82):** o ambiente da conexão vem de `connector.isSandbox` e nunca se mistura com o outro.
- **Último conjunto válido (SPEC-82):** uma coleta incompleta ou com registro rejeitado não substitui o conjunto anterior.
- **Frescor da origem (SPEC-85):** a data vem da Pluggy e nunca é fabricada com `now()`; a gravação é monotônica sob concorrência.
- **Política de moeda (SPEC-82):** só `BRL` explícito vira centavos; moeda estrangeira válida fica com valores nulos; moeda ausente ou inválida é rejeitada.

### O que a documentação da Pluggy diz (consultada em 13/12/2026)

- **Endpoint de contas:** `GET /accounts?itemId=<uuid>` (`docs.pluggy.ai/en/reference/account/accounts-list`). Filtro opcional `type` (`BANK` ou `CREDIT`), `pageSize` (padrão e máximo 500) e `page` (padrão 1). A resposta é paginada como a de investimentos: `{ page, total, totalPages, results }`.
- **Campos da conta** (`docs.pluggy.ai/docs/accounts`):
  - `type`: `BANK` ou `CREDIT`.
  - `subtype`: `CHECKING_ACCOUNT`, `SAVINGS_ACCOUNT` ou `CREDIT_CARD`. "Conta de pagamento" (`PAYMENT_ACCOUNT`) é um tipo de **conector**, não um subtipo: a conta de uma instituição de pagamento chega como `BANK`/`CHECKING_ACCOUNT`.
  - `balance`: numa conta `BANK`, é "o saldo **disponível** atual da conta". Saldo negativo representa dívida (cheque especial). Num cartão (`CREDIT`), é o valor da fatura aberta ainda não paga.
  - `bankData.closingBalance`: é o "saldo **contábil** da conta". Nos conectores de Open Finance, vale `balance` mais o valor bloqueado, e vem `null` quando a instituição não informa valor bloqueado. Não é o saldo de fechamento do dia anterior.
  - `bankData.automaticallyInvestedBalance`: valor que a instituição aplicou automaticamente. Em Itaú, Banco do Brasil e Banrisul, quando é maior que zero, já está dentro de `balance` e não deve ser somado de novo.
  - `creditData`: `creditLimit` (limite), `availableCreditLimit` (limite ainda disponível), `balanceDueDate` (vencimento da fatura, `yyyy-mm-dd`, normalmente só com fatura aberta), `balanceCloseDate` (sempre `null` em Open Finance) e `minimumPayment`.
  - Outros campos que a Pluggy devolve e que o app **não** guarda: `number`, `bankData.transferNumber`, `taxNumber`, `owner`, `bankData.overdraft*`.
  - `currencyCode` (ex.: `BRL`).
  - **Unidade:** a documentação não diz se os valores estão em reais ou em centavos, e os exemplos se contradizem (`"balance": 120950` numa conta e `"balance": 142.41` num cartão). Os investimentos da mesma API já são lidos como reais com casas decimais e batem com a instituição em produção. Esta spec adota a mesma leitura, e a confirmação no sandbox fica registrada em "Riscos e dúvidas".
- **Produtos:**
  - O item tem o campo `products` (lista de produtos coletados). Os valores são `ACCOUNTS`, `CREDIT_CARDS`, `TRANSACTIONS`, `PAYMENT_DATA`, `INVESTMENTS`, `INVESTMENTS_TRANSACTIONS`, `IDENTITY`, `BROKERAGE_NOTE`, `MOVE_SECURITY` e `LOANS` (`docs.pluggy.ai/en/reference/items/items-update`).
  - O Connect Token aceita `products: string[]`, os "produtos pedidos nesta sessão do Connect" (`docs.pluggy.ai/en/reference/auth/connect-token-create`).
  - Sem `products`, o item coleta "todos os produtos habilitados na assinatura do time" (`docs.pluggy.ai/en/docs/connections/item.md`). Por isso os itens já conectados pelo Ankyra, criados sem `products`, devem ter recebido `ACCOUNTS` sem nada a fazer, desde que a assinatura inclua o produto.
  - Em Open Finance, o que foi pedido e o que a instituição compartilha podem divergir. Um recurso pode ficar em `PENDING_AUTHORISATION` no banco (`GET /items/{id}/resources`, só em Open Finance).
  - O consentimento guarda os produtos (`consent.products`, `openFinancePermissionsGranted`). Consentimento expirado ou revogado se resolve com uma atualização do item (`docs.pluggy.ai/en/docs/connections/consents.md`).
- **`statusDetail`:** aparece com `executionStatus = PARTIAL_SUCCESS` ou quando há avisos. Tem uma chave por produto: `accounts`, `creditCards`, `transactions`, `investments`, `identity`, `investmentsTransactions`, `paymentData` e `loans`. O produto não coletado vem com `isUpdated: false` (`docs.pluggy.ai/en/docs/connections/item-lifecycle.md`). O código atual já lê `statusDetail.investments.isUpdated` e `.lastUpdatedAt` (SPEC-85), e esta spec lê `statusDetail.accounts` da mesma forma.
- **Sistema anterior** (`paridade-risco-mobile/apps/api/src/lib/pluggy/`): `client.ts` lista as contas por `/accounts?itemId=`. O `repository.ts` lia um campo `availableBalance` no topo da conta, que não existe na API; por isso o saldo disponível do sistema anterior sempre caía no contábil. Esta spec corrige isso: o disponível é `balance`.

## Objetivo

Na mesma sincronização dos investimentos, trazer as contas (de depósito e de cartão) de cada conexão e mostrar na Carteira o caixa disponível de RN-26, com a data da sincronização e o aviso de saldo antigo. Definir, para todo o épico, o mecanismo de falha parcial por recurso e o estado "precisa autorizar". Uma falha nas contas nunca derruba os investimentos.

## Comportamento esperado

1. **Cliente (`client.ts`).**
   - Novo método `listAccounts(itemId, page, pageSize = 500)`: chama `GET /accounts?itemId=&page=&pageSize=` e valida a resposta com Zod (`{ results: record[], total: int >= 0, totalPages: int >= 0 }`), como `listInvestments`.
   - `createConnectToken` passa a mandar `products` com a constante `REQUESTED_PRODUCTS = ["INVESTMENTS", "ACCOUNTS", "CREDIT_CARDS", "TRANSACTIONS", "LOANS"]`, tanto na conexão nova quanto na reconexão (`itemId`). Os produtos de todo o épico são pedidos de uma vez, para o usuário autorizar uma só vez. Pedir um produto não grava nada: cada spec grava só o seu recurso quando entrar.
2. **Leitura genérica por produto (`resource-sync.ts`, novo).** Este é o mecanismo de falha parcial que as SPEC-116 (empréstimos) e SPEC-117 (transações) reutilizam sem mudança, só acrescentando o seu recurso:
   - `type SyncedResource = "accounts"` (a SPEC-116 acrescenta `"loans"`, e a SPEC-117, `"transactions"`).
   - `RESOURCE_PRODUCT: Record<SyncedResource, string>`, de `accounts` para `"ACCOUNTS"`.
   - `RESOURCE_DETAIL_KEY: Record<SyncedResource, string>`, de `accounts` para a chave `"accounts"` do `statusDetail`.
   - `productAuthorization(item, resource) → "authorized" | "not_authorized" | "unknown"`. Se `item.products` é uma lista sem o produto, dá `not_authorized`. Se a lista tem o produto, dá `authorized`. Sem a lista, dá `unknown`, e a coleta é tentada.
   - `productCollected(item, resource) → boolean`. É a mesma regra que hoje vale para os investimentos, generalizada: `status = UPDATED` e `executionStatus = SUCCESS`, ou `PARTIAL_SUCCESS` com `statusDetail[chave].isUpdated === true`. A função `investmentsCollected` passa a chamar a regra genérica, sem mudar o comportamento.
   - `productSyncedAt(item, resource) → Date | null`: `statusDetail[chave].lastUpdatedAt` e, na falta dele, `item.lastUpdatedAt`. Nunca usa `now()`.
   - `collectResource(input)`: decide e executa a coleta de um recurso **sem nunca lançar**. Devolve um `ResourceOutcome`:
     - `{ status: "skipped" }` quando o item está pendente ou em erro (`UPDATING`, `WAITING_*`, `USER_AUTHORIZATION_PENDING`, `LOGIN_ERROR`, `OUTDATED`). Nada muda no banco: a conexão já mostra o estado do item.
     - `{ status: "not_authorized" }` quando `productAuthorization` dá `not_authorized`, ou quando a Pluggy responde `403` ao listar.
     - `{ status: "failed" }` nestes casos: `PARTIAL_SUCCESS` com o produto `isUpdated: false`; erro da API (exceto `403`); página incompleta; registro rejeitado; falta de data da origem; falha ao gravar. Quando o erro é `429`, o resultado traz também `rateLimited: true`.
     - `{ status: "ok" | "unchanged" | "stale", count }` quando a coleta e a gravação dão certo, conforme a monotonicidade do item 4.
3. **Normalização das contas (`accounts.ts`, novo).** `normalizeAccount(resource, observedAt) → AccountValues | null`, em que `null` significa conta rejeitada:
   - **Identificação:** sem `id`, a conta é rejeitada. `source_account_id` recebe o `id` da Pluggy.
   - **`kind`:** `type = BANK` dá `deposit`, e `type = CREDIT` dá `credit_card`. Outro valor ou ausência rejeita a conta. `subtype` é guardado como vem (`CHECKING_ACCOUNT`, `SAVINGS_ACCOUNT`, `CREDIT_CARD` ou `null`).
   - **`name`:** é o nome do produto, nunca o número da conta. Vem de `marketingName` e, na falta dele, de `name`. Se o texto tiver uma sequência de 4 ou mais dígitos, ou estiver vazio, vira o rótulo fixo do subtipo: "Conta corrente", "Conta poupança", "Cartão de crédito" ou "Conta". `number`, `transferNumber`, `taxNumber` e `owner` nunca são lidos.
   - **Moeda:** segue a política dos investimentos. `BRL` explícito converte. Moeda estrangeira válida fica com todos os valores nulos e o `currency_code` preenchido. Moeda ausente ou inválida rejeita a conta.
   - **Conta de depósito:**
     - `available_balance_cents` vem de `balance`.
     - `balance_cents` (saldo contábil) vem de `bankData.closingBalance` e, na falta dele, de `balance`.
     - Os dois aceitam valor **negativo**.
     - `credit_limit_cents` e `balance_due_date` ficam nulos.
     - `automaticallyInvestedBalance` não é lido nem somado.
   - **Cartão:**
     - `balance_cents` vem de `balance` (a fatura aberta), com sinal.
     - `credit_limit_cents` vem de `creditData.creditLimit`, que não pode ser negativo: limite negativo rejeita a conta.
     - `balance_due_date` vem de `creditData.balanceDueDate`, quando for uma data `AAAA-MM-DD` válida. Data malformada vira `null` sem rejeitar a conta.
     - `available_balance_cents` fica nulo.
   - **Conversão:** `money.ts` ganha `signedCentsFrom(value)`. Ela segue a mesma regra decimal-exata de `centsFrom` ("meio para longe de zero", simétrica), mas aceita o sinal: `-10.005` dá `-1001`. Também ganha `convertAccountMoney(resource, kind)`, que só lê o campo do tipo da conta: `closingBalance` na de depósito e `creditLimit` no cartão. `centsFrom` e `convertInvestmentMoney` não mudam. Valor malformado ou com overflow rejeita a conta.
   - **`observed_at`:** é `productSyncedAt(item, "accounts")`, a data da origem, igual para todas as contas do conjunto. Sem essa data, a coleta é `failed`, porque RN-26 precisa da data.
4. **Coleta dentro de `syncConnection`.** A ordem é: depois de `saveAcquisition` (investimentos) e com o `connection.id` que ela devolve, chama `collectResource` para `accounts`.
   - A busca percorre as páginas 1..`totalPages` de `/accounts` com a mesma validação de completude dos investimentos: metadados inteiros, `total`/`totalPages` iguais entre páginas, `id` sem duplicata e quantidade igual a `total`. A função `fetchAllInvestments` vira um `fetchAllPages(fetchPage)` genérico usado pelos dois.
   - Qualquer conta rejeitada torna a coleta `failed` e não substitui o conjunto anterior. É a mesma política dos investimentos (SPEC-82).
   - A gravação (`replaceAccounts`, em `accounts-repository.ts`, novo) roda numa transação com o mesmo `pg_advisory_xact_lock` por `itemId` de `saveAcquisition`, e com `SELECT ... FOR UPDATE` na conexão. A monotonicidade é por `connections.accounts_synced_at`:
     - Se `observedAt` é **anterior** ao gravado, o snapshot é antigo: `stale`, nada muda.
     - Se é **igual**, os dados já são conhecidos: `unchanged`. Só `accounts_status` vai para `ok`.
     - Se é **posterior**, ou não há data gravada: upsert por `(connection_id, source_account_id)`, apagando as contas que sumiram; depois `accounts_status = 'ok'` e `accounts_synced_at = observedAt`.
   - `not_authorized` e `failed` gravam só `accounts_status` (função `recordResourceStatus`, em `resource-repository.ts`, novo, sob a mesma trava). As contas e o `accounts_synced_at` anteriores ficam como estão. Com a data do snapshot conhecida, o estado não é rebaixado quando ela é anterior ao `accounts_synced_at` gravado.
   - Se `syncConnection` lança antes da etapa das contas (item inexistente, dono ou ambiente errado, falha nos investimentos), as contas não são tentadas nessa execução, e o comportamento atual dos investimentos não muda. Se a coleta das contas falha, `syncConnection` **não** lança: os investimentos já gravados ficam valendo, e a resposta, os contadores do job e o `source_freshness` continuam refletindo só os investimentos, como hoje.
   - `SyncResult` ganha `accounts: ResourceOutcome`. O job periódico trata `accounts.rateLimited === true` como um `429`: interrompe o lote do mesmo jeito (`rateLimited: true`, as conexões seguintes vão para `skipped`), mas conta a conexão atual pelo resultado dos investimentos.
5. **Estado por recurso na conexão.** Este é o mecanismo do épico. Em `connections` entram duas colunas novas:
   - `accounts_status`: `text`, nulo, com `CHECK IN ('ok', 'not_authorized', 'failed')`. Nulo quer dizer "ainda não tentado" (conexões anteriores à migração até a próxima sincronização).
   - `accounts_synced_at`: `timestamptz`, nulo. É a data da origem do último conjunto válido de contas.

   A SPEC-116 acrescenta `loans_status` e `loans_synced_at`, e a SPEC-117, `transactions_status` e `transactions_synced_at`, com o mesmo `CHECK` e a mesma semântica. `ConnectionDto` ganha `accountsStatus: "ok" | "not_authorized" | "failed" | null` e `accountsSyncedAt: string | null`.
6. **Núcleo puro (`packages/core/src/cash.ts`, novo; RN-26).** `availableCash(accounts, now) → { totalCents, oldestObservedAt, stale }`.
   - **Entrada:** `CashAccount = { kind: "deposit" | "credit_card"; subtype: string | null; balanceCents: Cents | null; availableBalanceCents: Cents | null; observedAt: Date }`. `now: Date` vem por parâmetro.
   - **Contas que entram:** `kind = "deposit"` com `subtype` igual a `CHECKING_ACCOUNT` ou `null`. Cartões ficam de fora. Poupança (`SAVINGS_ACCOUNT`) e qualquer outro subtipo também, pela decisão registrada abaixo.
   - **Valor de cada conta:** `availableBalanceCents` quando não é nulo; senão, `balanceCents`. A conta com os dois nulos (moeda estrangeira) não entra no total nem na data.
   - **Total:** a soma com sinal, de modo que um saldo negativo reduz o total. O resultado é `max(0, soma)`.
   - **`oldestObservedAt`:** o menor `observedAt` entre as contas que entraram. Sem conta, é `null`.
   - **`stale`:** `now − oldestObservedAt > 7 dias`. Exatamente 7 dias não é antigo, o mesmo limite de RN-14 e de `isSyncStale` (SPEC-85). Sem conta, é `false`.
   - **Validação:** valor que não é inteiro seguro de centavos lança `RangeError` (`assertCents`), assim como data inválida.
   - **Exportação:** `availableCash` e `CashAccount` saem por `packages/core/src/index.ts`.
7. **Serviço e rota (`apps/web/src/server/finances/`, novo).**
   - `loadFinances(db, userId, { environment, now }) → FinancesDto` é o serviço único do servidor que alimenta `/api/financas` e que as SPEC-114 a 118 ampliam.
   - Nesta spec, `FinancesDto = { caixa: CashDto }`, com `CashDto = { totalCents: number; syncedAt: string | null; stale: boolean; accounts: number }`:
     - `syncedAt` é o `oldestObservedAt` em ISO.
     - `accounts` é quantas contas entraram no total.
   - As contas lidas são só as do usuário **e** de conexões do ambiente configurado (`connections.environment = readPluggyEnvironment()`). Assim, uma conta de sandbox nunca entra no caixa de produção, e o contrário também.
   - `GET /api/financas` (`apps/web/src/app/api/financas/route.ts` e `handler.ts`) responde `200 { caixa }` com `Cache-Control: no-store`. Sem sessão, a rota real responde `401 { erro: { codigo: "nao_autenticado" } }` pelo `proxy.ts`, que não libera a rota; o handler, chamado sem sessão (mesma `readSessionUserId` das rotas de sessão), responde `401 nao-autenticado` como defesa. Outros métodos respondem `405`.
   - A rota não depende das credenciais da Pluggy: só lê o banco.
8. **Carteira (`/carteira`).**
   - A página lê `loadFinances` no servidor (`session-finances.ts`), junto com as conexões.
   - Na seção **Posições**, abaixo da data da última atualização, aparece a linha do caixa sempre que houver ao menos uma conexão:
     - **Com contas:** "Caixa disponível: R$ X · sincronizado em DD/MM". `R$ X` vem de `formatBRL`. A data é a civil em `America/Sao_Paulo`, por uma função nova `formatDayMonth(iso, now)` em `lib/format.ts`, que devolve "DD/MM", e "DD/MM/AAAA" quando o ano difere do ano de `now`.
     - **Saldo antigo (`stale`):** a mesma linha, seguida de " Saldo antigo (há mais de 7 dias)."
     - **Sem contas de depósito sincronizadas:** "Caixa disponível: nenhuma conta de depósito sincronizada."
     - **Sem conexão:** a linha não aparece.
   - Na lista de conexões (`ConnectInstitution`), o rótulo de cada conexão acrescenta o estado das contas:
     - **`not_authorized`:** "precisa autorizar contas", com o botão "Reautorizar". O botão chama o fluxo de reconexão que já existe (`requestToken(itemId)`, `POST /api/open-finance/token` com `itemId`, widget com `updateItem`). O token agora leva `products`. O botão "Sincronizar novamente" continua lá, e os investimentos seguem funcionando.
     - **`failed`:** "contas não atualizadas na última tentativa", sem botão novo.
     - **`ok` ou nulo:** nada a acrescentar.
   - O texto da seção Open Finance passa a dizer "Conecte uma instituição para trazer as posições e o saldo das contas automaticamente."
9. **Sigilo.** Nenhum número de conta, agência, nome de titular, saldo ou limite vai para log, mensagem de erro, resposta de erro ou serviço externo. Os erros novos carregam só a operação e o status HTTP, como `PluggyApiError`. A rota `/api/financas` não devolve contas individuais, só o total, a data e a contagem.
10. **Documentação.**
    - `docs/arquitetura/modelo-de-dados.md`: a tabela `accounts` e as colunas novas de `connections`, com o padrão `<recurso>_status`/`<recurso>_synced_at`.
    - `docs/arquitetura/api.md`: `GET /api/financas`, o bloco `caixa` e os campos novos do `ConnectionDto`.
    - `docs/arquitetura/fontes-de-dados.md`: o endpoint `/accounts`, os campos usados, os `products` do Connect Token e o estado "precisa autorizar".
    - `docs/dominio/glossario.md`: `accounts`, `deposit`, `credit_card`, `availableCash`, `CashAccount`, `accounts_status`, `not_authorized`, `REQUESTED_PRODUCTS` e `finances` (com "caixa disponível" e "precisa autorizar contas").
    - `docs/ux/telas-e-navegacao.md`: a linha "Posições" da Carteira cita o caixa disponível.
    - A story 9.1 recebe o checklist, os arquivos alterados e as evidências.

## Telas

### caixa-disponivel

**Rota:** `/carteira` (seção Posições e lista de conexões Open Finance)

**O que aparece:**
- Na seção Posições: "Caixa disponível: R$ X · sincronizado em DD/MM", com o aviso de saldo antigo quando passar de 7 dias.
- Na lista de conexões: o estado das contas de cada conexão ("precisa autorizar contas" ou "contas não atualizadas na última tentativa") e o botão "Reautorizar" quando faltar autorização.

**Ações:**
- "Reautorizar": pede o Connect Token com o `itemId` e os produtos, e abre o widget em modo de atualização. Ao concluir, faz o re-POST do `itemId`, igual a "Reconectar".
- As ações de conectar, sincronizar novamente e reconectar não mudam.

**Estados:**

| Estado | Como chegar | Captura |
|---|---|---|
| padrao | Uma conexão com duas contas correntes (R$ 1.500,00 e −R$ 200,00) sincronizadas há 1 dia: "Caixa disponível: R$ 1.300,00 · sincronizado em DD/MM" | sim |
| antigo | As mesmas contas com `observed_at` de 10 dias atrás: linha com a data e "Saldo antigo (há mais de 7 dias)." | sim |
| sem-contas | Conexão sem nenhuma conta de depósito: "Caixa disponível: nenhuma conta de depósito sincronizada." | sim |
| precisa-autorizar | Conexão com `accounts_status = 'not_authorized'`: rótulo "precisa autorizar contas", botões "Sincronizar novamente" e "Reautorizar" | sim |
| falha-contas | Conexão com `accounts_status = 'failed'` e contas anteriores: o caixa anterior com sua data, e o rótulo "contas não atualizadas na última tentativa" | não (variação de texto coberta por unitário) |

**Referência:** nenhuma. Segue `DESIGN.md`: a linha é texto simples no estilo `styles.plain`, sem cartão nem destaque novo.

## Critérios de aceite

| ID | Critério | Verificação |
|---|---|---|
| CA1 | RN-26: `availableCash` soma só contas `deposit` de subtipo `CHECKING_ACCOUNT` ou nulo. Usa o saldo disponível quando informado e o contábil quando não. Ignora cartões, poupança e contas com os dois saldos nulos | unitário (`packages/core/test/cash.test.ts`, nomes citando RN-26) |
| CA2 | RN-26: uma conta com saldo negativo reduz o total, e o total nunca fica abaixo de zero (ex.: +100,00 e −250,00 dão 0) | unitário (`cash.test.ts`) |
| CA3 | RN-26: `stale` é `true` quando a conta mais antiga passou de 7 dias, e `false` com exatamente 7 dias. `oldestObservedAt` é a menor data entre as contas que entraram. Sem conta, dá `{ totalCents: 0, oldestObservedAt: null, stale: false }`. Valor que não é inteiro seguro lança `RangeError` | unitário (`cash.test.ts`) |
| CA4 | `listAccounts` chama `/accounts?itemId=&page=&pageSize=` com a API key, valida a resposta com Zod e lança `PluggyApiError` ou `PluggyResponseError`. `createConnectToken` manda `products` igual a `REQUESTED_PRODUCTS`, com e sem `itemId` | unitário (`client.test.ts`, `fetch` falso) |
| CA5 | Normalização: `BANK` dá `deposit` e `CREDIT` dá `credit_card`. O disponível vem de `balance`, e o contábil de `closingBalance ?? balance`. Saldos negativos são aceitos (`signedCentsFrom("-10.005") = -1001`). O cartão grava limite e vencimento. Moeda estrangeira fica com valores nulos. Moeda ausente, tipo desconhecido, conta sem `id` ou limite negativo são rejeitados. Um `name` com 4 ou mais dígitos vira o rótulo do subtipo, e `number`/`transferNumber`/`owner` nunca são gravados | unitário (`accounts.test.ts`, `money.test.ts`) |
| CA6 | Depois de sincronizar um item `UPDATED`/`SUCCESS`, `accounts` tem as contas de depósito e de cartão da conexão, `accounts_status = 'ok'` e `accounts_synced_at` igual à data da origem (`statusDetail.accounts.lastUpdatedAt ?? item.lastUpdatedAt`), nunca `now()` | integração (`connection.test.ts`, banco de teste, Pluggy falsa) |
| CA7 | Falha parcial: com `/accounts` respondendo 500, página incompleta, conta rejeitada ou `PARTIAL_SUCCESS` com `accounts.isUpdated = false`, os investimentos são gravados normalmente, `syncConnection` não lança, `accounts_status = 'failed'`, e as contas e o `accounts_synced_at` anteriores ficam intactos | integração (`connection.test.ts`) |
| CA8 | Precisa autorizar: um item cujo `products` não tem `ACCOUNTS`, ou `/accounts` respondendo 403, dá `accounts_status = 'not_authorized'`, sem chamar `/accounts` no primeiro caso e sem afetar os investimentos. Um item sem o campo `products` tenta a coleta | integração (`connection.test.ts`, `resource-sync.test.ts`) |
| CA9 | Monotonicidade: um snapshot de contas com data anterior a `accounts_synced_at` é descartado (`stale`), e uma data igual dá `unchanged`, sem regravar as contas. Duas sincronizações concorrentes do mesmo item terminam com o conjunto mais recente | integração (`accounts-repository.test.ts`) |
| CA10 | Item pendente ou em erro (`UPDATING`, `WAITING_*`, `USER_AUTHORIZATION_PENDING`, `LOGIN_ERROR`, `OUTDATED`) não chama `/accounts` e não muda `accounts_status` nem as contas | integração (`connection.test.ts`) |
| CA11 | Job periódico: um `429` em `/accounts` interrompe o lote (`rateLimited: true`, as seguintes vão para `skipped`), e a conexão atual é contada pelo resultado dos investimentos | integração (`sync-job.test.ts`) |
| CA12 | `GET /api/financas` com sessão devolve `200 { caixa: { totalCents, syncedAt, stale, accounts } }` com `no-store`. Sem sessão, devolve `401` | unitário (`finances/handlers.test.ts`) + e2e (rota real sem sessão) |
| CA13 | Sandbox e produção não se misturam: com contas em conexões dos dois ambientes, o caixa soma só as do ambiente configurado | integração (`finances/service.test.ts`) |
| CA14 | A Carteira mostra "Caixa disponível: R$ X · sincronizado em DD/MM" com o total de RN-26, o aviso "Saldo antigo (há mais de 7 dias)." quando é o caso, a frase de "nenhuma conta de depósito sincronizada" e nada quando não há conexão | unitário (`page.test.tsx`, `format.test.ts`) + e2e (`tests/e2e/zz-open-finance-accounts.spec.ts`, contas semeadas) |
| CA15 | Uma conexão com `accounts_status = 'not_authorized'` mostra "precisa autorizar contas" e "Reautorizar", que pede o token com o `itemId` e abre o widget (duplo controlado). "Sincronizar novamente" continua disponível | unitário (`connect-institution.test.tsx`) + e2e |
| CA16 | Nenhum log, mensagem ou resposta de erro contém número de conta, agência, titular, saldo ou limite. `/api/financas` não lista contas | unitário (busca nos logs e respostas gerados com contas falsas de valores marcados) |
| CA17 | Migração nova cria `accounts` (com `CHECK` de `kind`, índice único `(connection_id, source_account_id)`, FKs em cascata) e as colunas `accounts_status` (com `CHECK`) e `accounts_synced_at` em `connections`. Apagar a conexão apaga as contas | integração (`schema.test.ts`) |
| CA18 | `make lint`, `make test`, `make e2e` e `make screenshots` verdes, com `caixa-disponivel--{padrao,antigo,sem-contas,precisa-autorizar}--{celular,computador}.png` | comando |

**Casos adversariais:**
- Item de outro usuário ou de outro ambiente: as validações atuais de `syncConnection` já recusam antes das contas, e CA13 cobre a leitura.
- Sessão ausente: CA12.
- Resposta da Pluggy malformada, paginação incompleta ou registro com valor inválido: CA4, CA5 e CA7.
- Corrida entre job, webhook e botão: CA9.
- Vazamento de dado financeiro: CA16.
- Abuso de limite não se aplica: a rota só lê, e a coleta segue as conexões existentes.

## Fora de escopo

- Tela e regras de cartões (SPEC-115), empréstimos (SPEC-116), transações e fluxo do mês (SPEC-117) e a página `/financas` (SPEC-118). Esta spec já grava os cartões (limite e vencimento), mas não os mostra.
- Uso do caixa no aporte sugerido e a reserva (SPEC-114).
- Leitura de `GET /items/{id}/resources` e do consentimento (`/consents`) para detalhar `PENDING_AUTHORISATION` por recurso: o estado "precisa autorizar" vem de `item.products` e do `403`.
- Disparar `PATCH /items/{id}` para pedir produtos novos sem o usuário: a reautorização passa sempre pelo widget.
- Frescor das contas em `source_freshness` e `/api/saude`: continua refletindo só os investimentos.

## Desenho técnico

**Arquivos:**
- `packages/core/src/cash.ts`, `packages/core/src/index.ts` e `packages/core/test/cash.test.ts`.
- `apps/web/src/db/schema.ts`, a migração `apps/web/drizzle/0017_accounts.sql` (próxima livre) e `drizzle/meta` (gerados pelo `drizzle-kit`), mais `apps/web/src/db/schema.test.ts`.
- Em `apps/web/src/server/open-finance/`:
  - `client.ts`: `listAccounts`, `REQUESTED_PRODUCTS` e `products` no token.
  - `money.ts`: `signedCentsFrom`, `convertAccountMoney`.
  - `resource-sync.ts` (novo): `productAuthorization`, `productCollected`, `productSyncedAt`, `collectResource`, `fetchAllPages`.
  - `accounts.ts` (novo): `normalizeAccount`.
  - `accounts-repository.ts` (novo): `replaceAccounts`, `listCashAccounts`.
  - `resource-repository.ts` (novo): `recordResourceStatus`.
  - `connection.ts`: a etapa das contas e `SyncResult.accounts`.
  - `repository.ts`: as colunas novas em `connectionColumns`/`ConnectionRow`.
  - `handlers.ts`: `toConnectionDto`.
  - `sync-job.ts`: `429` das contas.
  - Os testes de cada um.
- `apps/web/src/server/contracts/open-finance.ts` (`ConnectionDto`) e `apps/web/src/server/contracts/finances.ts` (novo: `FinancesDto`, `CashDto`).
- `apps/web/src/server/finances/` (novo): `service.ts` (`loadFinances`), `handlers.ts`, `deps.ts`, `session-finances.ts` e os testes.
- `apps/web/src/app/api/financas/route.ts`.
- `apps/web/src/lib/format.ts` (`formatDayMonth`) e o teste.
- `apps/web/src/app/(app)/carteira/page.tsx`, `connect-institution.tsx` e os testes.
- `tests/e2e/helpers/open-finance.ts` (`seedOpenFinanceAccounts`, `setAccountsStatus`, `clearOpenFinanceAccounts`), `tests/e2e/zz-open-finance-accounts.spec.ts` e `tests/e2e/telas/cash.spec.ts`.
- `docs/arquitetura/modelo-de-dados.md`, `api.md` e `fontes-de-dados.md`; `docs/dominio/glossario.md`; `docs/ux/telas-e-navegacao.md`; a story 9.1.

**Dados (`accounts`, conforme o contrato do épico):**

| Coluna | Tipo |
|---|---|
| `id` | `uuid` PK |
| `connection_id` | FK `connections`, `on delete cascade` |
| `user_id` | FK `user`, `on delete cascade` |
| `source_account_id` | `text` |
| `kind` | `text`, `CHECK IN ('deposit', 'credit_card')` |
| `subtype` | `text`, nulo |
| `name` | `text` |
| `balance_cents` | `bigint`, nulo |
| `available_balance_cents` | `bigint`, nulo |
| `credit_limit_cents` | `bigint`, nulo |
| `balance_due_date` | `date`, nulo |
| `currency_code` | `text`, nulo |
| `observed_at` | `timestamptz` |
| `created_at`, `updated_at` | `timestamptz` |

- Índice único em `(connection_id, source_account_id)` e índice em `user_id`.
- `CHECK` extra: `kind = 'credit_card' OR (credit_limit_cents IS NULL AND balance_due_date IS NULL)`.
- `connections` ganha `accounts_status` e `accounts_synced_at` (comportamento, item 5).

**Decisões:**
- **Poupança fica fora do caixa.** RN-26 fala em "conta corrente e conta de pagamento", e a ordem de verdade do projeto põe a regra acima da spec. A poupança é gravada (`kind = deposit`, `subtype = SAVINGS_ACCOUNT`) para não perder o dado, mas `availableCash` não a soma. A conta de pagamento chega como `CHECKING_ACCOUNT` (Pluggy), e por isso entra. Subtipo nulo também entra, porque a conta é `BANK` e não se sabe que é poupança. Mudar isso é decisão do dono (ver dúvidas). A alternativa de somar a poupança contradiz RN-26.
- **Disponível vem de `balance`; contábil vem de `closingBalance ?? balance`.** Segue a definição da Pluggy, e corrige a leitura do sistema anterior, que procurava um `availableBalance` inexistente. `automaticallyInvestedBalance` não é somado, porque em alguns bancos já está no `balance` e nos demais é aplicação, não caixa.
- **Falha parcial por colunas `<recurso>_status`/`<recurso>_synced_at` em `connections`**, mais um `collectResource` que nunca lança. São simples de ler na mesma consulta das conexões e cada spec acrescenta as suas duas colunas. A alternativa de uma tabela `connection_resources` exigiria junção e não traz ganho com três recursos.
- **"Precisa autorizar" por `item.products` e por `403`.** É o sinal documentado e barato, sem chamada extra fora da sincronização (regra da story). A alternativa de ler `/items/{id}/resources` e `/consents` a cada sincronização gastaria mais chamadas, e esses endpoints existem só em Open Finance.
- **Todos os produtos do épico no Connect Token desde já.** Assim o usuário autoriza uma vez. Pedir não grava: a minimização vale para o que é guardado (ADR 0011). A alternativa de pedir só `ACCOUNTS` agora obrigaria a reautorizar de novo nas SPEC-116 e 117.
- **Conta rejeitada impede a troca do conjunto**, como nos investimentos. Um caixa errado por falta de uma conta é pior que um caixa antigo com data. A alternativa de gravar o conjunto parcial mostraria um total menor sem aviso.
- **Conta de depósito em BRL sem saldo é rejeitada.** Com `balance` e `closingBalance` nulos, a conta seria gravada com saldos nulos e `availableCash` a pularia, e o caixa ficaria menor sem aviso. Rejeitá-la torna a coleta `failed` e preserva o último conjunto válido, como qualquer conta rejeitada. Com só um dos dois presente, a conta entra. Moeda estrangeira continua com valores nulos, porque já não entra no caixa por regra.
- **Cada tipo de conta só lê os seus campos.** `creditLimit` só é convertido no cartão e `closingBalance` só na conta de depósito. Assim, um campo que não se aplica ao tipo e vem malformado não rejeita a conta.
- **Estado do recurso monotônico pela data do snapshot.** `recordResourceStatus` recebe a data do snapshot (`productSyncedAt`) e não grava `failed`/`not_authorized` quando ela é anterior ao `<recurso>_synced_at`, para um snapshot velho que chega depois de um conjunto novo `ok` não rebaixar o rótulo. Data igual ou posterior, ou sem data, grava o estado.
- **`observed_at` é a data da origem**, nunca `now()`, como na SPEC-85. Sem essa data, a coleta falha, porque RN-26 exige mostrar a data.
- **Leitura filtrada pelo ambiente configurado**, para sandbox e produção não se misturarem no caixa.
- **A linha do caixa fica na seção Posições da Carteira** (opção do contrato), sem seção nova: a tela `/financas` nasce na SPEC-118.
- **Data "DD/MM"**, como pede a story, com o ano quando difere do atual, para um saldo muito antigo não parecer recente.

**Fontes da documentação:**
- `docs.pluggy.ai/en/reference/account/accounts-list`
- `docs.pluggy.ai/docs/accounts`
- `docs.pluggy.ai/en/reference/auth/connect-token-create`
- `docs.pluggy.ai/en/reference/items/items-update` (produtos e `statusDetail`)
- `docs.pluggy.ai/en/docs/connections/item.md`
- `docs.pluggy.ai/en/docs/connections/item-lifecycle.md`
- `docs.pluggy.ai/en/docs/connections/consents.md`
- `docs.pluggy.ai/en/reference/items/items-resources`

Todas foram consultadas em 13/12/2026. Também foram lidos `paridade-risco-mobile/apps/api/src/lib/pluggy/` (`client.ts`, `sync.ts`, `repository.ts`, `financial-overview-rules.ts`).

**ADR:** `docs/adr/0011-saude-financeira-pelo-open-finance.md` (sem ADR nova).

## Testes

- **Unitários e de integração (`make test`), sem rede real:** a Pluggy é sempre um `fetch` falso. O banco é o de teste (`getDb()`), como em `connection.test.ts` e `sync-job.test.ts`.
  - `cash.test.ts`: CA1–CA3, com nomes como "RN-26: saldo negativo reduz o total".
  - `client.test.ts`: CA4.
  - `accounts.test.ts` e `money.test.ts`: CA5.
  - `connection.test.ts`, `resource-sync.test.ts` e `accounts-repository.test.ts`: CA6–CA10.
  - `sync-job.test.ts`: CA11.
  - `finances/handlers.test.ts` e `finances/service.test.ts`: CA12, CA13 e CA16.
  - `page.test.tsx`, `connect-institution.test.tsx` e `format.test.ts`: CA14 e CA15.
  - `schema.test.ts`: CA17.
- **Ponta a ponta (`make e2e`):** `zz-open-finance-accounts.spec.ts`, com contas semeadas no banco e o widget substituído pelo duplo controlado (`NEXT_PUBLIC_FAKE_CONNECT=1`). Cobre CA12 (401 na rota real sem sessão), CA14 e CA15.
- **Capturas (`make screenshots`):** `tests/e2e/telas/cash.spec.ts`, com os estados marcados "sim" na tabela de Telas.
- **Complementar (sandbox real, com credenciais):** conectar um conector de sandbox e conferir o total, a unidade dos valores e a reautorização. Se não for executado, fica registrado como "não executado", nunca como "aprovado".
- Nenhum teste altera `config/metodologia-v1.json` nem `docs/dominio/vetores-de-teste.md`.

## Passos de produção

- A migração `0017_accounts.sql` roda pelo fluxo normal de deploy.
- Na Pluggy, conferir se a assinatura do time inclui `ACCOUNTS`, `CREDIT_CARDS`, `TRANSACTIONS` e `LOANS`. Sem isso, o Connect Token com `products` pode ser recusado.
- Depois do deploy, a próxima sincronização (job ou webhook) preenche as contas das conexões existentes. Se alguma aparecer com "precisa autorizar contas", usar "Reautorizar".

## Riscos e dúvidas

- **Unidade dos valores de `/accounts`:** os exemplos da Pluggy se contradizem. A spec assume reais com casas decimais, como nos investimentos. O teste no sandbox confirma, e se der diferente a conversão muda antes do merge.
- **Poupança no caixa:** RN-26 a exclui. Se o dono quiser contá-la, a mudança é em RN-26 (e na spec), não no código sozinho.
- **Produtos não contratados:** se a assinatura da Pluggy não tiver `LOANS` ou `TRANSACTIONS`, o token com `REQUESTED_PRODUCTS` pode falhar e travar a conexão nova. A mitigação, se acontecer, é tirar o produto da constante. Precisa de confirmação do dono no painel da Pluggy.
- **MeuPluggy:** o item espelhado pode não aceitar a atualização com produtos novos, assim como não aceita `clientUserId`. Nesse caso, "Reautorizar" não resolve, e o caminho é conectar de novo.
- **Conta rejeitada trava o caixa:** uma única conta com dado inválido mantém o conjunto anterior até a instituição corrigir. A conexão mostra "contas não atualizadas na última tentativa", e o saldo vai ficando antigo com aviso.

## Histórico

- 2026-12-13: criação, seguindo o contrato comum do épico 9.
