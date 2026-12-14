# Modelo de dados

PostgreSQL com Drizzle. Nomes de tabelas e colunas em português, `snake_case`. Dinheiro em centavos (`bigint`). Competência como texto `AAAA-MM`. Datas com fuso em `timestamptz`.

## Tabelas

### Autenticação

Tabelas padrão do Better Auth (`user`, `session`, `account`, `verification`), sem alteração.

### `preferencias`

Uma linha por usuário.

| Coluna                   | Tipo         | Observação                   |
| ------------------------ | ------------ | ---------------------------- |
| `usuario_id`             | text, PK, FK |                              |
| `tema`                   | text         | `sistema`, `claro`, `escuro` |
| `aporte_padrao_centavos` | bigint       | padrão 500000                |
| `ordem_minima_centavos`  | bigint       | padrão 10000 (RN-09)         |
| `multiplo_centavos`      | bigint       | padrão 1000 (RN-09)          |
| `metodologia_versao`     | text         | `v1`                         |
| `atualizado_em`          | timestamptz  |                              |

No código, a tabela é `preferences`, com colunas em inglês. A SPEC-114 (migração `0018_preferences_reserve.sql`) acrescenta `reserve_cents bigint not null default 0`, com `CHECK (reserve_cents >= 0)` (`preferences_reserve_cents_non_negative`): a reserva que fica na conta e sai do aporte sugerido pelo saldo (RN-27). As linhas existentes ficam com 0. A reserva não entra no cálculo das ordens.

### `posicoes`

Posição atual de cada ativo do usuário.

| Coluna                 | Tipo          | Observação                                                                    |
| ---------------------- | ------------- | ----------------------------------------------------------------------------- |
| `id`                   | uuid, PK      |                                                                               |
| `usuario_id`           | text, FK      |                                                                               |
| `codigo`               | text          | `BOVA11`, `LCI Banco X 2028`                                                  |
| `descricao`            | text          |                                                                               |
| `classe`               | text, nulo    | `CDI`, `IMAB5`, `IBOV`, `IMAB5P`, `IRFM`, `GLOBAL`; nulo = fora da estratégia |
| `mapeamento`           | text          | `automatico`, `manual`, `pendente`                                            |
| `valor_centavos`       | bigint        |                                                                               |
| `quantidade`           | numeric, nulo |                                                                               |
| `preco_medio_centavos` | bigint, nulo  | para RN-15                                                                    |
| `origem`               | text          | `manual`, `csv`, `open_finance`                                               |
| `atualizado_em`        | timestamptz   | base de RN-14                                                                 |

No código e no banco (SPEC-44, migração `0005_positions`; SPEC-86, migração `0015_position_tax_provenance`), a tabela se chama `positions`, com as colunas `id`, `user_id`, `code`, `description` (padrão `''`), `asset_class`, `mapping` (`automatic`, `manual`, `pending`), `value_cents`, `quantity`, `average_price_cents`, `quantity_source` (`manual`, `institution`, nulo), `average_price_source` (`manual`, `institution`, nulo), `origin` (`manual`, `csv`, `open_finance`) e `updated_at`. `CHECK`s: `automatic` sempre com classe, `pending` sempre sem classe, `value_cents >= 0`, `average_price_cents` nulo ou maior que 0, código de 1 a 60 caracteres. A lista de classes vale no código (`ASSET_CLASSES`), sem `CHECK`. Índice `positions_user_id_idx`; sem índice único em código (a repetição é barrada no `PUT`).

### `month_closes` (`fechamentos` no modelo original)

Registro imutável do mês (RN-24, SPEC-47, migrações `0006_month_closes` e `0007_month_closes_immutable`). Um fechamento **ativo** por (`user_id`, `competence`): índice único parcial `month_closes_active_idx` `WHERE reopened_at IS NULL`, de modo que o reaberto fica no histórico e não impede uma nova conclusão do mesmo mês.

| Coluna                | Tipo               | Observação                                                        |
| --------------------- | ------------------ | ----------------------------------------------------------------- |
| `id`                  | uuid, PK           | `gen_random_uuid()`                                               |
| `user_id`             | text, FK           | `on delete cascade`                                               |
| `competence`          | text               | mês do plano, `AAAA-MM`; `CHECK` de formato                       |
| `methodology_version` | text               | `v1`                                                              |
| `signal_state`        | text               | `inside` ou `outside` (`CHECK`)                                   |
| `signal_last_change`  | date, nulo         | data da última mudança da Selic                                   |
| `signal_change_pp`    | numeric(6,2), nulo | variação em pontos percentuais; trafega como texto                |
| `plan_type`           | text               | `contribution` ou `rebalance` (`CHECK`)                           |
| `outside_calendar`    | boolean            | RN-10: o modo escolhido difere do da regra                        |
| `contribution_cents`  | bigint             | aporte, `CHECK >= 0`                                              |
| `value_before_cents`  | bigint             | soma das posições com classe, `CHECK >= 0`                        |
| `positions`           | jsonb              | `{ items, byClass }`: todas as posições lidas e a soma por classe |
| `computed_orders`     | jsonb              | ordens calculadas, as seis classes                                |
| `executable_orders`   | jsonb              | ordens executáveis, as seis classes                               |
| `min_order_cents`     | bigint             | preferência usada no arredondamento (RN-09)                       |
| `round_lot_cents`     | bigint             | preferência usada no arredondamento (RN-09)                       |
| `concluded_at`        | timestamptz        | instante da conclusão                                             |
| `reopened_at`         | timestamptz, nulo  | única coluna alterável: de nulo para uma data                     |

O gatilho `month_closes_immutable` (`BEFORE UPDATE`, função `month_closes_guard()`, migração `0007`) recusa qualquer `UPDATE` que mude outra coluna que não `reopened_at`, e qualquer alteração de um registro já reaberto. Não há `DELETE` previsto no código. O repositório (`month-close-repository.ts`) só expõe `findActive`, `list`, `insert` e `reopen`.

### `valores_mensais`

Valor da carteira no fechamento de cada mês, para RN-17.

| Coluna                      | Tipo        |
| --------------------------- | ----------- |
| `usuario_id`, `competencia` | PK composta |
| `valor_centavos`            | bigint      |
| `aporte_liquido_centavos`   | bigint      |

### `selic_meta`

| Coluna  | Tipo         | Observação |
| ------- | ------------ | ---------- |
| `data`  | date, PK     |            |
| `valor` | numeric(6,2) | % ao ano   |

### `monthly_returns` (`retornos_mensais` no modelo original)

| Coluna                                                 | Tipo              | Observação                                                                                          |
| ------------------------------------------------------ | ----------------- | --------------------------------------------------------------------------------------------------- |
| `competence` (`competencia`), `asset_class` (`classe`) | text; PK composta | `competence` no formato `AAAA-MM` (CHECK); classes de `RETURN_SERIES`: as da metodologia mais `USD` |
| `value` (`retorno`)                                    | double precision  | fração (0,0123)                                                                                     |
| `source` (`fonte`)                                     | text              | `cdi`, `ptax`, `anbima`, `yahoo` ou `seed` (carga histórica)                                        |

Gravada pelo job `POST /api/jobs/series-mensais`, com upsert por (`competence`, `asset_class`) e uma transação por fonte. A carga histórica (`npm run dados:semente`) grava as linhas de 2012 em diante com `source = seed`, sem sobrescrever as que já existem.

### `market_indicators`

Indicadores do termômetro de câmbio e inflação (RF-36), por competência. Só informativos (RN-20): ficam fora de `monthly_returns` para nenhum deles chegar ao cálculo. Gravada pelo job `POST /api/jobs/series-mensais` (fontes `ptax` e `ipca`), com upsert por (`competence`, `indicator`), e lida pela tela Sinais, que mostra a maior competência gravada de cada indicador.

| Coluna       | Tipo              | Observação                                                                                                                             |
| ------------ | ----------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| `competence` | text; PK composta | formato `AAAA-MM` (CHECK)                                                                                                              |
| `indicator`  | text; PK composta | `USD_BRL` (PTAX de venda de fim de mês, R$ por US$) ou `IPCA_12M` (IPCA acumulado em 12 meses, %); a lista vale no código, sem `CHECK` |
| `value`      | numeric(10,4)     | trafega como texto, sem ponto flutuante                                                                                                |
| `source`     | text              | `ptax` ou `ipca`                                                                                                                       |

### `focus_selic`

Expectativas da Selic do Focus por reunião do Copom: todas as reuniões de cada pesquisa gravada, gravadas pelo job `POST /api/jobs/focus`. Só informativo (RN-20).

| Coluna                                                 | Tipo                                                                                |
| ------------------------------------------------------ | ----------------------------------------------------------------------------------- |
| `survey_date` (`data_pesquisa`), `meeting` (`reuniao`) | date e text; PK composta (`meeting` no formato `R8/2026`)                           |
| `median` (`mediana`)                                   | numeric(8,4), % ao ano; quatro casas porque o Focus publica medianas como `11.1250` |

A carga de uma pesquisa faz upsert de cada reunião e remove as reuniões da mesma `survey_date` que não vieram na resposta; outras pesquisas ficam como estão.

### `source_freshness` (antes `atualizacoes`)

Frescor por fonte, para avisos e bloqueios (RN-23). Uma linha por fonte; a fonte que nunca rodou não tem linha. Gravada pelos jobs de dados (`POST /api/jobs/*`) e lida por `GET /api/saude`.

| Coluna                                                                             | Tipo                                                                                                                |
| ---------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| `source` (`fonte`)                                                                 | text, PK (`selic`, `cdi`, `ptax`, `focus`, `anbima`, `yahoo`, `ipca`; a lista vale no código, sem `CHECK`)          |
| `last_success_at` (`ultimo_sucesso_em`), `last_attempt_at` (`ultima_tentativa_em`) | timestamptz, nulo                                                                                                   |
| `covers_until` (`cobre_ate`)                                                       | date, nulo; maior data gravada da série                                                                             |
| `error` (`erro`)                                                                   | text, nulo; só um código curto (`http 503`, `network`, `timeout`, `schema`, `unexpected`), nunca a mensagem do erro |

O sucesso grava as duas datas, `covers_until` e limpa `error`; a falha grava só `last_attempt_at` e `error`, mantendo o último sucesso.

### `lesson_reads` (`licoes_lidas` no modelo original)

Uma linha por lição marcada como lida (RF-50). Desmarcar apaga a linha. Migração `0009`.

| Coluna                      | Tipo              | Observação                                                                                       |
| --------------------------- | ----------------- | ------------------------------------------------------------------------------------------------ |
| `user_id` (`usuario_id`)    | text; PK composta | FK `user.id`, `ON DELETE CASCADE`                                                                |
| `lesson_slug` (`licao`)     | text; PK composta | nome do arquivo em `content/aprender/` sem `.md`; sem `CHECK` nem FK, porque as lições são arquivos |
| `read_at` (`lida_em`)       | timestamptz       | instante da marcação; não muda ao marcar de novo                                                 |

### `notification_log`

Avisos enviados pelo Telegram (SPEC-94). Uma linha por evento, gravada só depois de o Telegram confirmar o envio. Não guarda o texto nem dado pessoal. Migração `0016`.

| Coluna    | Tipo        | Observação                                                                                         |
| --------- | ----------- | -------------------------------------------------------------------------------------------------- |
| `id`      | uuid; PK    | `gen_random_uuid()`                                                                                |
| `kind`    | text        | `CHECK IN ('plan-available', 'selic-change')`                                                      |
| `key`     | text        | competência `AAAA-MM` de `alvo` (`plan-available`) ou data da mudança da Selic (`selic-change`)    |
| `sent_at` | timestamptz | instante do envio                                                                                  |

Índice único `notification_log_kind_key_idx` em `(kind, key)`: o mesmo evento nunca é registrado duas vezes.

### `api_keys`

Chaves de API pessoais, somente de leitura (SPEC-95, ADR 0012). Guarda só o hash: a chave completa aparece uma única vez, na criação. Migração `0023`.

| Coluna         | Tipo        | Observação                                                          |
| -------------- | ----------- | ------------------------------------------------------------------- |
| `id`           | uuid; PK    | `gen_random_uuid()`                                                 |
| `user_id`      | text        | FK para `user`, `on delete cascade`; índice `api_keys_user_id_idx`  |
| `name`         | text        | nome dado pelo usuário, de 1 a 60 caracteres                        |
| `prefix`       | text        | os 8 primeiros caracteres da chave (`ank_` + 4)                     |
| `key_hash`     | text        | SHA-256 hexadecimal da chave; único                                 |
| `scope`        | text        | `CHECK (scope = 'read')` (`api_keys_scope_read`)                    |
| `created_at`   | timestamptz | padrão `now()`                                                      |
| `last_used_at` | timestamptz | nulo até o primeiro uso; gravado no máximo uma vez por 60 segundos  |
| `revoked_at`   | timestamptz | preenchido ao revogar; a linha fica                                 |

O limite de chaves inválidas por IP usa a tabela `rate_limit` com a chave `api-key:<ip>`; `last_request` guarda o começo da janela fixa de 60 segundos.

### `accounts` e o estado por recurso em `connections` (SPEC-113)

Contas do Open Finance: de depósito (`deposit`) e de cartão (`credit_card`). Sem número de conta, agência, CPF/CNPJ nem titular (minimização, ADR 0011): `name` é o nome do produto ou um rótulo fixo do subtipo. Migração `0017`.

| Coluna                    | Tipo           | Observação                                                                                 |
| ------------------------- | -------------- | ------------------------------------------------------------------------------------------ |
| `id`                      | uuid; PK       | `gen_random_uuid()`                                                                        |
| `connection_id`           | uuid           | FK `connections.id`, `ON DELETE CASCADE`                                                   |
| `user_id`                 | text           | FK `user.id`, `ON DELETE CASCADE`                                                          |
| `source_account_id`       | text           | `id` da conta na Pluggy                                                                    |
| `kind`                    | text           | `CHECK IN ('deposit', 'credit_card')`: `BANK` → `deposit`, `CREDIT` → `credit_card`        |
| `subtype`                 | text, nulo     | como vem da Pluggy (`CHECKING_ACCOUNT`, `SAVINGS_ACCOUNT`, `CREDIT_CARD`)                  |
| `name`                    | text           | nome do produto; texto com 4 ou mais dígitos vira o rótulo do subtipo                      |
| `balance_cents`           | bigint, nulo   | depósito: saldo contábil (`closingBalance ?? balance`); cartão: limite usado (inclui parcelas futuras, não é a fatura). Com sinal |
| `available_balance_cents` | bigint, nulo   | só depósito: saldo disponível (`balance`). Com sinal                                       |
| `credit_limit_cents`      | bigint, nulo   | só cartão                                                                                  |
| `balance_due_date`        | date, nulo     | só cartão: `creditData.balanceDueDate` (ciclo já fechado); não é lido pelas regras         |
| `bill_total_cents`        | bigint, nulo   | só cartão (SPEC-115): `totalAmount` da fatura relevante de `GET /bills`. Com sinal; nulo em moeda estrangeira |
| `bill_paid_cents`         | bigint, nulo   | só cartão: soma dos pagamentos dessa fatura feitos a partir do fechamento; nulo sem valor   |
| `bill_due_date`           | date, nulo     | só cartão: vencimento dessa fatura; nulo = nenhuma fatura fechada                          |
| `bill_closing_date`       | date, nulo     | só cartão: fechamento dessa fatura                                                         |
| `currency_code`           | text, nulo     | moeda não-BRL fica com os valores nulos                                                    |
| `observed_at`             | timestamptz    | data da origem, igual para o conjunto da conexão                                           |
| `created_at`, `updated_at` | timestamptz   |                                                                                            |

Índice único `accounts_source_idx` em `(connection_id, source_account_id)` e índice em `user_id`. `CHECK` `accounts_card_fields_only_on_cards`: limite e vencimento só em cartão. A migração `0019` (SPEC-115) acrescenta as colunas `bill_*` com os `CHECK` `accounts_bill_only_on_cards` (fatura só em cartão) e `accounts_bill_needs_due_date` (sem vencimento, nenhuma coluna da fatura). Só a fatura relevante de cada cartão é gravada: nem a lista de faturas, nem lançamentos, pagamento mínimo ou encargos.

**Estado por recurso em `connections`.** Cada recurso coletado além dos investimentos tem duas colunas, no padrão `<recurso>_status` e `<recurso>_synced_at`:

- `<recurso>_status`: text, nulo, `CHECK IN ('ok', 'not_authorized', 'failed')`. Nulo quer dizer "ainda não tentado".
- `<recurso>_synced_at`: timestamptz, nulo. Data da origem do último conjunto válido do recurso; a troca do conjunto é monotônica por ela.

A SPEC-113 cria `accounts_status` e `accounts_synced_at`. Uma falha num recurso grava só o status e mantém o último conjunto válido; os investimentos não são afetados.

A SPEC-115 (migração `0019`) cria `credit_cards_status` e `credit_cards_synced_at`, o estado dos cartões (produto `CREDIT_CARDS` da Pluggy). A troca do conjunto em `accounts` passa a ser **por `kind`**: as contas de depósito (`kind = 'deposit'`) seguem `accounts_status`/`accounts_synced_at`, e os cartões (`kind = 'credit_card'`), `credit_cards_status`/`credit_cards_synced_at`. Cada troca apaga e regrava só as linhas do seu `kind`, com monotonicidade pela coluna `*_synced_at` daquele `kind`, sob a mesma trava por `itemId`. O `observed_at` de cada linha é a data da origem do seu produto.

### `loans` (SPEC-116)

Empréstimos do Open Finance (produto `LOANS` da Pluggy). Só os campos que as regras usam (minimização, ADR 0011): nunca `contractNumber`, `ipocCode`, `cnpjConsignee`, garantias, tarifas, `kind`, `contractAmount` nem `raw_data`. O cheque especial (`UNARRANGED_ACCOUNT_OVERDRAFT`) não é gravado: já está no saldo negativo da conta (RN-26). Migração `0020`.

| Coluna                      | Tipo          | Observação                                                                                     |
| --------------------------- | ------------- | ---------------------------------------------------------------------------------------------- |
| `id`                        | uuid; PK      | `gen_random_uuid()`                                                                            |
| `connection_id`             | uuid          | FK `connections.id`, `ON DELETE CASCADE`                                                       |
| `user_id`                   | text          | FK `user.id`, `ON DELETE CASCADE`                                                              |
| `source_loan_id`            | text          | `id` do empréstimo na Pluggy                                                                   |
| `product_name`              | text          | `productName`; vazio ou com 4 ou mais dígitos vira "Empréstimo"/"Financiamento"                |
| `outstanding_balance_cents` | bigint, nulo  | saldo devedor (`payments.contractOutstandingBalance`)                                          |
| `installment_cents`         | bigint, nulo  | parcela: `paidAmount` do pagamento regular mais recente                                        |
| `interest_rate`             | numeric, nulo | taxa anual pré-fixada em fração (`0.6` = 60% a.a.)                                             |
| `next_due_date`             | date, nulo    | próximo vencimento, derivado por `nextInstallmentDueDate` na sincronização                     |
| `maturity_date`             | date, nulo    | vencimento final do contrato (`dueDate`)                                                       |
| `currency_code`             | text, nulo    | moeda não-BRL fica com saldo e parcela nulos                                                   |
| `observed_at`               | timestamptz   | data da origem, igual para o conjunto da conexão                                               |
| `created_at`, `updated_at`  | timestamptz   |                                                                                                |

Índice único `loans_source_idx` em `(connection_id, source_loan_id)` e índice em `user_id`. `CHECK` `loans_non_negative_values`: saldo, parcela e taxa nunca negativos.

`connections` ganha `loans_status` (`CHECK IN ('ok', 'not_authorized', 'failed')`) e `loans_synced_at`, com a semântica de `<recurso>_status`/`<recurso>_synced_at`. A troca do conjunto é monotônica por `loans_synced_at`, sob a mesma trava por `itemId`; um conjunto válido vazio apaga os empréstimos da conexão.

### `cash_flow_totals` (SPEC-117)

Fluxo de caixa do mês (RN-29): só os totais de entradas e saídas por conta de depósito e competência, calculados na memória a cada sincronização a partir das transações da Pluggy (ADR 0011). Nenhuma transação individual, descrição, contraparte, categoria, data ou valor isolado é gravado. Migração `0021`.

| Coluna          | Tipo        | Observação                                                         |
| --------------- | ----------- | ------------------------------------------------------------------ |
| `account_id`    | uuid        | FK `accounts.id`, `ON DELETE CASCADE`                              |
| `user_id`       | text        | FK `user.id`, `ON DELETE CASCADE`                                  |
| `competence`    | text        | `AAAA-MM` (`CHECK` `cash_flow_totals_competence_format`)           |
| `inflow_cents`  | bigint      | entradas lançadas da competência                                   |
| `outflow_cents` | bigint      | saídas lançadas da competência                                     |
| `posted_count`  | integer     | transações lançadas da competência (padrão 0)                      |
| `uncategorized_count` | integer | lançadas sem `categoryId` (padrão 0)                            |
| `observed_at`   | timestamptz | data da origem do conjunto (`transactions_synced_at`), nunca `now` |

PK `(account_id, competence)` e índice em `user_id`. `CHECK` `cash_flow_totals_non_negative`: entradas e saídas nunca negativas. `CHECK` `cash_flow_totals_counts`: `0 <= uncategorized_count <= posted_count`. As contagens servem para alertar quando o enriquecimento de categoria parou (RN-29); não identificam transação nenhuma. Não há `connection_id`: a conexão vem pela junção com `accounts`, e a FK em cascata apaga os totais quando a conta some ou a conexão é apagada.

`connections` ganha `transactions_status` (`CHECK IN ('ok', 'not_authorized', 'failed')`) e `transactions_synced_at`, com a semântica de `<recurso>_status`/`<recurso>_synced_at`. Só as contas com `kind = 'deposit'` e `currency_code = 'BRL'` ganham totais, sempre da competência corrente e da anterior (pela data de São Paulo). A troca é monotônica por `transactions_synced_at`, sob a mesma trava por `itemId`: data anterior à gravada é descartada; igual ou posterior **substitui** todos os totais da conexão (nunca soma), o que apaga a competência que saiu da janela e as contas que deixaram de ser elegíveis. A data igual também regrava porque a janela depende do dia: na virada do mês, o mesmo conjunto produz competências diferentes.

### `open_finance_webhook_events` (SPEC-85, SPEC-119)

Eventos recebidos pelo webhook da Pluggy, deduplicados por `event_id` com *fencing* por `claim_token`. A SPEC-119 (migração `0022`) acrescenta o estado `failed`, as tentativas e o último erro.

| Coluna         | Tipo        | Observação                                                                                   |
| -------------- | ----------- | -------------------------------------------------------------------------------------------- |
| `event_id`     | uuid        | PK; o `eventId` da Pluggy                                                                    |
| `event`        | text        | tipo do evento (`item/updated`, …)                                                           |
| `item_id`      | uuid        | item da Pluggy; o dono é o da conexão com o mesmo `item_id` no ambiente (sem `user_id`)      |
| `status`       | text        | `processing`, `processed` ou `failed`                                                        |
| `claim_token`  | uuid        | dono do *claim*; concluir ou marcar falha exige o mesmo token em `processing`                |
| `claimed_at`   | timestamptz | início do *claim* atual                                                                      |
| `received_at`  | timestamptz | primeira entrega                                                                             |
| `processed_at` | timestamptz | conclusão                                                                                    |
| `attempts`     | integer     | vezes que o evento foi reivindicado; padrão `1`                                              |
| `last_error`   | text        | código curto da última falha, só em `failed`                                                 |

`CHECK`s: `open_finance_webhook_events_status_values` (`status IN ('processing', 'processed', 'failed')`), `open_finance_webhook_events_attempts_positive` (`attempts >= 1`), `open_finance_webhook_events_last_error_values` (`last_error IN ('rate-limited', 'provider-error', 'item-not-found', 'item-rejected', 'sync-failed')`) e `open_finance_webhook_events_failed_has_error` (`(status = 'failed') = (last_error IS NOT NULL)`). Índice `open_finance_webhook_events_received_at_idx` em `received_at`, para a listagem. Os eventos gravados antes da migração ficam com `attempts = 1` e `last_error = null`.

Estados: um evento novo entra `processing`. Sucesso (inclusive coleta com `LOGIN_ERROR` ou `OUTDATED`) e evento ignorado vão a `processed`; exceção no processamento vai a `failed` com o código (`failWebhookEvent`), sem apagar a linha. Uma nova entrega da Pluggy reivindica `failed` ou `processing` com *claim* de 300 s ou mais; o reprocessamento manual, `failed` ou `processing` com *claim* de 15 min ou mais. Os dois somam uma tentativa e limpam `last_error`. Um evento em `processing` há 15 min ou mais aparece como falha (`processing-timeout`) só na leitura.

## Regras de integridade

- `posicoes.classe` só aceita classes da metodologia ativa.
- `month_closes` não aceita `UPDATE` que mude nada além de `reopened_at` (gatilho `month_closes_immutable`, migração `0007`).
- Séries de mercado são regraváveis (upsert) e não contêm dado pessoal.

## Fase de integrações

As tabelas de conexão e de itens do Open Finance entram no Épico 7, reaproveitando o desenho do sistema anterior (ver `reaproveitamento.md`).
