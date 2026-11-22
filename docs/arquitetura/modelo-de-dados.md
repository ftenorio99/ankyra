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

No código e no banco (SPEC-44, migração `0005_positions`), a tabela se chama `positions`, com as colunas `id`, `user_id`, `code`, `description` (padrão `''`), `asset_class`, `mapping` (`automatic`, `manual`, `pending`), `value_cents`, `quantity`, `average_price_cents`, `origin` (`manual`, `csv`, `open_finance`) e `updated_at`. `CHECK`s: `automatic` sempre com classe, `pending` sempre sem classe, `value_cents >= 0`, `average_price_cents` nulo ou maior que 0, código de 1 a 60 caracteres. A lista de classes vale no código (`ASSET_CLASSES`), sem `CHECK`. Índice `positions_user_id_idx`; sem índice único em código (a repetição é barrada no `PUT`).

### `fechamentos`

Registro imutável do mês (RN-24). Único por (`usuario_id`, `competencia`).

| Coluna                 | Tipo              | Observação                                |
| ---------------------- | ----------------- | ----------------------------------------- |
| `id`                   | uuid, PK          |                                           |
| `usuario_id`           | text, FK          |                                           |
| `competencia`          | text              | mês do plano                              |
| `metodologia_versao`   | text              |                                           |
| `estado_sinal`         | text              | `dentro`, `fora`                          |
| `sinal_ultima_mudanca` | date, nulo        |                                           |
| `sinal_variacao_pp`    | numeric, nulo     |                                           |
| `tipo_plano`           | text              | `aporte`, `integral`                      |
| `fora_do_calendario`   | boolean           | RN-10                                     |
| `aporte_centavos`      | bigint            |                                           |
| `valor_antes_centavos` | bigint            | soma das posições usadas                  |
| `posicoes`             | jsonb             | cópia das posições por classe e por ativo |
| `ordens_calculadas`    | jsonb             | RN-07 / RN-08                             |
| `ordens_executaveis`   | jsonb             | RN-09                                     |
| `concluido_em`         | timestamptz       |                                           |
| `reaberto_em`          | timestamptz, nulo |                                           |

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
| `source` (`fonte`)                                                                 | text, PK (`selic`, `cdi`, `ptax`, `focus`, `anbima`, `yahoo`; a lista vale no código, sem `CHECK`)                  |
| `last_success_at` (`ultimo_sucesso_em`), `last_attempt_at` (`ultima_tentativa_em`) | timestamptz, nulo                                                                                                   |
| `covers_until` (`cobre_ate`)                                                       | date, nulo; maior data gravada da série                                                                             |
| `error` (`erro`)                                                                   | text, nulo; só um código curto (`http 503`, `network`, `timeout`, `schema`, `unexpected`), nunca a mensagem do erro |

O sucesso grava as duas datas, `covers_until` e limpa `error`; a falha grava só `last_attempt_at` e `error`, mantendo o último sucesso.

### `licoes_lidas`

`usuario_id`, `licao` (PK composta), `lida_em`.

## Regras de integridade

- `posicoes.classe` só aceita classes da metodologia ativa.
- `fechamentos` não tem `UPDATE` no código de aplicação, exceto `reaberto_em`.
- Séries de mercado são regraváveis (upsert) e não contêm dado pessoal.

## Fase de integrações

As tabelas de conexão e de itens do Open Finance entram no Épico 7, reaproveitando o desenho do sistema anterior (ver `reaproveitamento.md`).
