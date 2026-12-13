# Fontes de dados

Todas públicas e sem chave. Implementadas em `packages/market-data`, com validação por esquema, tempo limite de 30 s, três tentativas com espera crescente e cabeçalho `User-Agent` de navegador.

## Banco Central: SGS

`GET https://api.bcb.gov.br/dados/serie/bcdata.sgs.{código}/dados?formato=json&dataInicial=dd/mm/aaaa&dataFinal=dd/mm/aaaa`

Resposta: lista de `{ "data": "dd/mm/aaaa", "valor": "13.75" }`. Consultas de série diária aceitam no máximo 10 anos por chamada: dividir o intervalo.

| Série | Código | Uso |
|---|---|---|
| Meta Selic (diária) | 432 | **Sinal dos juros (RN-04).** Única fonte crítica. |
| CDI acumulado no mês (%) | 4391 | Régua e classe `CDI` |
| Dólar PTAX, fim de mês | 3696 | Conversão da classe `GLOBAL`; termômetro |
| IPCA em 12 meses | 13522 | Termômetro |

O job `POST /api/jobs/series-mensais` grava o retorno mensal da PTAX (classe `USD`) em `monthly_returns` e o próprio nível dela (`USD_BRL`) em `market_indicators`; o IPCA em 12 meses (`IPCA_12M`) vai, como vem, só para `market_indicators`, pela fonte `ipca`. Os dois pontos vêm datados no dia 1º da competência. O IPCA é percentual e pode ser negativo: a validação aceita valores maiores que −100, como o CDI; a PTAX precisa ser maior que zero. O IPCA do mês anterior costuma sair depois do dia 6; até lá, o IPCA fica um mês atrás do câmbio, e a tela mostra o mês de cada número.

## Banco Central: Focus (Olinda)

`GET https://olinda.bcb.gov.br/olinda/servico/Expectativas/versao/v1/odata/ExpectativasMercadoSelic?$filter=baseCalculo eq 0&$orderby=Data desc&$top=40&$format=json&$select=Data,Reuniao,Mediana`

`Reuniao` tem a forma `R8/2026`. Usar a pesquisa mais recente: a primeira reunião futura ("próxima") e a oitava à frente ("cerca de 12 meses"). Só informativo (RN-20).

Os parâmetros vão codificados com `%20` no lugar do espaço: o Olinda responde 400 quando o espaço vem como `+`. `Data` vem como `AAAA-MM-DD` e `Mediana` como número JSON com até quatro casas decimais (`13.75`, `11.125`); o cliente a grava como texto com quatro casas (`13.7500`, `11.1250`). A resposta lista só reuniões futuras, cerca de 16 por pesquisa.

## Anbima: índices IMA

`POST https://www.anbima.com.br/informacoes/ima/ima-sh-down.asp`
Corpo (formulário): `Tipo=&DataRef=&Pai=ima&escolha=2&Idioma=PT&saida=csv&Dt_Ref_Ver=20261026&Dt_Ref=dd/mm/aaaa`

Resposta em CSV, codificação Latin-1, separador `;`, números no formato brasileiro. Linhas de interesse: `IRF-M`, `IMA-B 5`, `IMA-B 5+`; a terceira coluna é o número-índice. Para o fechamento do mês, tentar o último dia útil e recuar até 10 dias. Retorno mensal: variação do número-índice entre fechamentos.

## Yahoo Finance

`GET https://query1.finance.yahoo.com/v8/finance/chart/{código}?period1=…&period2=…&interval=1mo`

| Código | Campo | Uso |
|---|---|---|
| `^BVSP` | `close` | Classe `IBOV` |
| `VT` | `adjclose` (com dividendos) | Classe `GLOBAL`, em dólar |

Retorno de `GLOBAL` em reais: `(1 + retorno do VT) × (1 + variação da PTAX) − 1`.

## Calendário do Copom

Não há API estável. Mantido à mão em `config/copom.json` (lista de datas de reunião), revisado todo dezembro com o calendário publicado pelo Banco Central.

## Pluggy: contas (SPEC-113)

O Open Finance (Pluggy, ADR 0010 e 0011) é lido só para leitura. Além dos investimentos, a mesma sincronização (botão, job e webhook) lê as contas do item.

- **Endpoint:** `GET /accounts?itemId=&page=&pageSize=500`, paginado como `/investments` (`{ results, total, totalPages }`, validado com Zod). A coleta percorre todas as páginas e exige metadados inteiros e consistentes, `id` sem duplicata e quantidade igual a `total` (`fetchAllPages`).
- **Campos usados:** `id`, `type` (`BANK` → `deposit`, `CREDIT` → `credit_card`), `subtype`, `marketingName`/`name`, `currencyCode`, `balance`, `bankData.closingBalance`, `creditData.creditLimit` e `creditData.balanceDueDate`. Na conta de depósito, `balance` é o saldo **disponível** e `closingBalance` o **contábil** (cai em `balance` quando nulo); `automaticallyInvestedBalance` não é somado. No cartão, `balance` é o limite usado, não a fatura (SPEC-115). `number`, `transferNumber`, `taxNumber`, `owner` e `bankData.overdraft*` nunca são lidos.
- **Valores:** lidos em reais com casas decimais, como os investimentos, e convertidos para centavos com sinal (`signedCentsFrom`). Só `BRL` explícito converte; moeda estrangeira válida fica com valores nulos; moeda ausente ou inválida rejeita a conta, e uma conta rejeitada impede a troca do conjunto.
- **Data:** `statusDetail.accounts.lastUpdatedAt` e, na falta dele, `item.lastUpdatedAt`. Nunca `now()`; sem data, a coleta falha.
- **Produtos:** o Connect Token pede `products = REQUESTED_PRODUCTS` (`INVESTMENTS`, `ACCOUNTS`, `CREDIT_CARDS`, `TRANSACTIONS`, `LOANS`) na conexão e na reconexão, para o usuário autorizar o épico 9 de uma vez. Itens criados sem `products` coletam o que a assinatura do time habilita.
- **"Precisa autorizar":** `item.products` presente e sem `ACCOUNTS`, ou `403` em `/accounts`, dá `accounts_status = 'not_authorized'`; a Carteira mostra "precisa autorizar contas" e o botão "Reautorizar" (fluxo de reconexão: token com `itemId` e widget com `updateItem`). Item pendente ou em erro não tenta a coleta. Outras falhas dão `failed`; `429` interrompe o lote do job.

## Pluggy: cartões de crédito (SPEC-115)

Consulta em `docs.pluggy.ai/docs/accounts` em 13/12/2026.

- **Produto separado:** os cartões (`type = CREDIT`) vêm do mesmo `GET /accounts` das contas de depósito, mas são o produto `CREDIT_CARDS`, separado de `ACCOUNTS`, com chave própria `statusDetail.creditCards`. A coleta faz **uma só busca** e decide cada produto à parte (`collectResources` em `resource-sync.ts`): produto fora de `item.products` dá `not_authorized` para ele (as linhas dele na resposta são ignoradas e o conjunto gravado não muda); produto não coletado (`PARTIAL_SUCCESS` com `isUpdated = false`) ou sem data dá `failed`; os dois produtos fora não chamam `/accounts`. Um `403` dá `not_authorized`, e outro erro, página incompleta ou conta rejeitada dá `failed`, para os dois produtos que iam ser gravados. Estado em `credit_cards_status`/`credit_cards_synced_at`.
- **Data:** `statusDetail.creditCards.lastUpdatedAt` e, na falta dele, `item.lastUpdatedAt`.
- **`balance` é o limite usado, não a fatura.** A documentação geral chama o `balance` de `CREDIT` de "saldo da fatura aberta", mas ressalva que nos conectores de Open Finance ele é o "limite usado". Medição real (estudo do projeto Cata-Centavo, `docs/research/2026-07-26-open-bill-probe.md`, conector Open Finance): `balance` de R$ 9.170,89 contra fatura real de R$ 6.042,44, porque o limite usado inclui as parcelas futuras (`balance = fatura aberta + parcelas ainda não lançadas`). Gravado em `balance_cents`, entra só no "limite usado" e no uso do limite (`usedLimitCents ÷ creditLimitCents`); negativo vira 0.
- **`creditData.balanceDueDate` e `minimumPayment`** referem-se ao ciclo já fechado; `balanceCloseDate` veio nulo nos testes reais. `balanceDueDate` continua gravado em `balance_due_date`, mas as regras não o leem. `minimumPayment` e `availableCreditLimit` não são gravados.

## Pluggy: faturas de cartão (SPEC-115)

Consulta em `docs.pluggy.ai/reference/bills-list` em 13/12/2026; comportamento real pelo estudo do Cata-Centavo (`docs/research/2026-07-26-open-bill-probe.md`).

- **Endpoint:** `GET /bills?accountId=&page=&pageSize=500` (`PluggyClient.listBills`), do produto `CREDIT_CARDS`, chamado uma vez por cartão (em sequência) dentro da coleta dos cartões. Validado com Zod: `id`, `dueDate` obrigatórios; `billClosingDate`, `totalAmount`, `totalAmountCurrencyCode` e `payments[].{amount, paymentDate, currencyCode}` opcionais. Paginação com `fetchAllPages`.
- **Só ciclos fechados**, do mais novo para o mais antigo, sem filtro de mês: o ciclo corrente (fatura aberta) não aparece nos conectores reais. A fatura aberta **não é estimada** (seria pelas transações do cartão; possível story futura).
- **Fatura relevante** (`selectCreditCardBill`, núcleo): a de vencimento mais próximo a partir de hoje (São Paulo, no momento da coleta); sem nenhuma a vencer, a de vencimento mais recente. Grava-se só ela, em `accounts.bill_*`.
- **Pagamentos:** nos conectores reais, os `payments` da fatura N quitam a N−1 (o pagamento é feito antes do fechamento da N). Por isso só contam para a fatura os pagamentos com `paymentDate` a partir do fechamento dela (`bill_paid_cents`). Valor ainda devido = `max(0, total − pago)`; zero é quitada.
- **Datas:** a parte `AAAA-MM-DD` do texto, sem converter fuso (o real manda `T00:00:00.000Z`, o sandbox `T03:00:00.000Z`).
- **Valores:** em reais com casas decimais (há instituições com quatro casas), convertidos por `signedCentsFrom`/`centsFrom`. Moeda: `totalAmountCurrencyCode` ou a do cartão; só `BRL` converte, estrangeira válida deixa o valor nulo (não informado), inválida rejeita.
- **Falhas:** só afetam os cartões. `403` dá `credit_cards_status = 'not_authorized'`; `429` dá `failed` com `rateLimited` (interrompe as buscas e o lote do job); outro erro, página incompleta ou fatura recusada dá `failed`. Em todos, o conjunto de cartões gravado não muda; contas de depósito e investimentos seguem normalmente.

## Pluggy: empréstimos (SPEC-116)

Consulta em `docs.pluggy.ai/docs/loans`, `v2.docs.pluggy.ai/en/docs/products/loans` e no tipo `Loan` do `pluggy-sdk` em 13/12/2026. A cobertura é só do conector de Open Finance.

- **Endpoint:** `GET /loans?itemId=&page=&pageSize=500`, com a mesma paginação de `/investments` e `/accounts` (`{ results, total, totalPages }`, validada com Zod; `fetchAllPages`). A forma da listagem ainda não foi conferida no sandbox.
- **Produto e data:** produto `LOANS`, chave `statusDetail.loans`. A coleta é a de `collectResource` (`resource-sync.ts`), depois das contas e na mesma sincronização: fora de `item.products` ou `403` dá `not_authorized`; `PARTIAL_SUCCESS` com `loans.isUpdated = false`, erro, página incompleta, empréstimo rejeitado ou falta de data dão `failed`; `429` dá `failed` com `rateLimited` e interrompe o lote do job. Com `429` em `/accounts`, `/loans` não é chamado naquela execução (`skipped`). Data: `statusDetail.loans.lastUpdatedAt ?? item.lastUpdatedAt`, nunca `now()`.
- **Campos lidos:** `id`, `kind` (só para ignorar o cheque especial e escolher o rótulo), `productName`, `currencyCode`, `payments.contractOutstandingBalance` (saldo devedor), `payments.releases[]` (`paidDate`, `paidAmount`, `currencyCode`, `isOverParcelPayment`), `interestRates[]` (`taxPeriodicity`, `preFixedRate`), `firstInstallmentDueDate`, `installmentPeriodicity`, `installments.paidInstallments`, `installments.totalNumberOfInstallments`, `installments.typeNumberOfInstallments` e `dueDate` (vencimento final).
- **Parcela (derivada):** a Pluggy não informa o valor da parcela. O app usa o `paidAmount` do pagamento **regular** mais recente (`isOverParcelPayment = false`, `paidDate` válido, em BRL ou sem moeda); empate no mesmo dia fica com o primeiro da lista. Pagamentos avulsos e `overParcel` não entram. Sem pagamento regular, ou com `paidAmount` zero no pagamento escolhido, a parcela fica nula.
- **Próximo vencimento (derivado):** `nextInstallmentDueDate` (núcleo): `firstInstallmentDueDate + paidInstallments × período`, em meses de calendário (mensal, bimestral, trimestral, semestral, anual), com o dia limitado ao fim do mês. Nulo com periodicidade semanal, quinzenal, irregular ou ausente, com todas as parcelas pagas (o total só é comparado quando `typeNumberOfInstallments` é `MONTH`, ou ausente com periodicidade mensal; em outra unidade, só o `dueDate` limita), sem dado ou depois do `dueDate`.
- **Taxa:** primeiro item anual (`YEARLY` ou `AA`) com `preFixedRate` numérico e não negativo; taxa só mensal ou só pós-fixada fica nula, sem conversão.
- **Datas:** os 10 primeiros caracteres quando formam uma data civil válida, sem converter fuso (a meia-noite UTC voltaria um dia em São Paulo); malformada vira nula.
- **Valores e rejeição:** reais com casas decimais, convertidos por `centsFrom`. Só `BRL` converte; moeda estrangeira válida fica com saldo e parcela nulos; moeda ausente ou inválida, `id` ausente, saldo ou parcela negativos, malformados ou com overflow rejeitam o empréstimo e impedem a troca do conjunto. Campo ausente não rejeita: deixa o empréstimo incompleto (RN-30).
- **Não lidos:** `contractNumber`, `ipocCode`, `cnpjConsignee`, `warranties`, `contractedFees`, `contractedFinanceCharges`, `disbursementDates`, `settlementDate`, `balloonPayments`, `contractAmount`, e caminhos fora do contrato documentado (`installmentAmount`, `nextDueDate` no topo).

## Pluggy: transações (SPEC-117)

Consulta em `docs.pluggy.ai/en/reference/transaction/transactions-list-by-cursor`, `docs.pluggy.ai/docs/transactions`, `docs.pluggy.ai/docs/transaction-categories` e `docs.pluggy.ai/en/docs/developer-tools/rate-limits` em 13/12/2026.

- **Endpoint:** `GET /v2/transactions?accountId=&dateFrom=&dateTo=[&after=]`, paginado por cursor: a resposta `{ results, next }` é validada com Zod, e o cursor seguinte é o `after` extraído de `next` por `URLSearchParams` (já decodificado), nunca concatenado cru. `next` é uma query string **relativa** (`?accountId=…&after=…`, sem host nem caminho), como mostram a documentação e o estudo do Cata-Centavo; o cliente também aceita URL completa. Quem decide o tamanho da página é o servidor (500): a API recusa com `400` parâmetros fora da lista (`pageSize`, `page`, `limit`, `from`, `to`, `itemId`, observados no Cata-Centavo), por isso o app só manda `accountId`, `dateFrom`, `dateTo` e `after`. Os filtros de data se chamam `dateFrom`/`dateTo` (`yyyy-mm-dd`, inclusivos) na documentação oficial; **falta confirmar no sandbox** que a API os aceita junto com `after` (o Cata-Centavo nunca os usou). `next` não nulo sem `after` é resposta inválida. O endpoint por página (`GET /transactions?accountId=&page=`) está descontinuado pela Pluggy e **deixa de existir em 31/12/2026**; o app não o usa.
- **Paginação:** `fetchAllCursorPages` (`resource-sync.ts`) segue `after` até `null`. Cursor repetido, `id` duplicado ou mais de `MAX_TRANSACTION_PAGES_PER_ACCOUNT = 20` páginas (500 transações cada) por conta dão `failed`. Sem `total` a conferir, a completude é chegar ao fim sem erro.
- **Contas e janela:** só as contas de depósito em BRL da conexão (último conjunto válido em `accounts`, mesmo que a etapa das contas tenha falhado agora), uma por vez, sem paralelismo. Cartões nunca: o pagamento da fatura já é a saída da conta (RN-29). A janela vai da véspera do 1º dia da competência anterior ao dia seguinte ao fim da corrente (um dia de folga em cada ponta, porque a documentação não diz em que fuso `dateFrom`/`dateTo` são lidos); o filtro exato é pela competência em São Paulo.
- **Produto e data:** produto `TRANSACTIONS`, chave `statusDetail.transactions`, data `statusDetail.transactions.lastUpdatedAt ?? item.lastUpdatedAt`, nunca `now()`. Fora de `item.products` ou `403` dá `not_authorized`; `PARTIAL_SUCCESS` com `transactions.isUpdated = false`, erro, cursor inconsistente, transação rejeitada ou falta de data dão `failed`; `429` dá `failed` com `rateLimited`, interrompe as contas restantes e o lote do job. Item pendente ou em erro e `429` nas contas deixam a etapa `skipped`. Com a data da origem igual à gravada e as duas competências já gravadas para todas as contas, a Pluggy não é consultada (`unchanged`).
- **Campos lidos:** `id` (só na memória, para detectar duplicata), `date` (instante UTC convertido para a data civil de São Paulo por `civilDateInSaoPaulo`), `type` (`CREDIT` = entrada, `DEBIT` = saída), `status` (`POSTED` conta; `PENDING` e qualquer outro texto não), `amount` (em módulo; o sinal não decide a direção), `currencyCode` e `amountInAccountCurrency` (usado em moeda estrangeira) e `categoryId` (código do enriquecimento: o grupo `04` "Same person transfer", `04000000` e as filhas `04010000`/`04020000`/`04030000`, marca transferência entre contas do próprio usuário; ausente = transação sem categoria, contada à parte). Sem `id`, `date`, `type`, `status` ou com valor inválido, a transação é rejeitada e os totais anteriores ficam.
- **Não lidos:** `description`, `descriptionRaw`, `paymentData`, `merchant`, `creditCardMetadata`, `balance`, `operationType` (`TRANSFERENCIA_MESMA_INSTITUICAO` é "mesma instituição", não "mesmo titular"), `category` (o texto, que muda com o idioma e a tradução; o código é estável), `providerCode` e `providerId`. As transações vivem só na memória durante a etapa; o banco guarda os totais por conta e competência (`cash_flow_totals`).
- **Categorias:** o enriquecimento é recurso pago e opcional da Pluggy e pode parar (fim do período de teste); sem ele, `categoryId` vem nulo e nenhuma transferência própria é excluída (RN-29: "quando a instituição as identifica"). Por isso a etapa grava, por conta e competência, quantas transações lançadas houve (`posted_count`) e quantas vieram sem `categoryId` (`uncategorized_count`), e o bloco `mes` marca `categoriesUnavailable` quando mais da metade veio sem categoria. Árvore conferida no estudo do Cata-Centavo (`GET /categories`, 130 categorias): o grupo `04` só tem mesma titularidade; transferência para terceiros é `05090000` (e filhas), "mesma instituição" é `05060000` e pagamento de cartão é `05100000`, que continua como saída (RN-29).
- **Limite de requisições:** `GET /transactions` tem 360 requisições por minuto por IP; acima disso, `429` com `Retry-After: 60`. A leitura sequencial e o teto de páginas por conta evitam que uma conta anômala consuma o limite.
- **Não conferido no sandbox:** unidade de `amount`, formato de `date` (instante completo ou meia-noite UTC), aceitação e fuso de `dateFrom`/`dateTo` (inclusive junto com `after`) e o `categoryId` de uma transferência própria real.

## Criticidade

| Fonte | Se falhar |
|---|---|
| Selic (432) | **Bloqueia** o plano se não cobrir o fechamento (RN-23) |
| CDI, Anbima, Yahoo, PTAX | Evolução mostra a série até o último mês disponível |
| Focus, IPCA | Seção informativa mostra a data do último dado |

## Cotações de ativos

No MVP o usuário informa o **valor** de cada posição, então o app não precisa de cotações. Com a sincronização por Open Finance os valores vêm da instituição. Cotação em tempo real não é requisito.

## Carga inicial

A história desde 2012 (retornos mensais e Selic diária) é carregada uma vez a partir dos arquivos da base de pesquisa do autor (`dados_v1.csv`, `selic_meta_diaria.csv`), versionados em `packages/core/test/fixtures/`. O comando `npm run dados:semente` lê os arquivos dali, sem cópia, e grava as séries em `monthly_returns` (`source = seed`) e `selic_target`, sem sobrescrever linhas que os jobs já gravaram. Depois disso, só incrementos.
