# API

Rotas do Next.js em `/api`. JSON, autenticadas por sessão (exceto `/api/auth/*` e `/api/jobs/*`). As cinco rotas de leitura e a simulação (`POST /api/plano/simular`), listadas na seção "Chave de API", também aceitam `Authorization: Bearer <chave de API>`. Dinheiro em centavos. Erros no formato `{ "erro": { "codigo": "...", "mensagem": "..." } }`, com mensagem em português pronta para exibir.

| Método e rota                                                    | Descrição                                                                                                                                                                                                                                                                                  | Regras               |
| ---------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------- |
| `GET /api/hoje`                                                  | Conclusão do mês, bloqueios, patrimônio, blocos, sinal, datas                                                                                                                                                                                                                              | RN-23, RN-25         |
| `GET /api/carteira`                                              | Blocos, ativos, desvios, fora da estratégia, risco                                                                                                                                                                                                                                         | RN-02, RN-11, RN-19  |
| `GET /api/posicoes`                                              | Lista de posições                                                                                                                                                                                                                                                                          |                      |
| `PUT /api/posicoes`                                              | Substitui o conjunto de posições (entrada manual ou CSV já lido)                                                                                                                                                                                                                           | RN-13                |
| `PATCH /api/posicoes/:id`                                        | Altera valor, classe, preço médio ou quantidade                                                                                                                                                                                                                                    | RN-13                |
| `DELETE /api/posicoes/:id`                                       | Remove                                                                                                                                                                                                                                                                                     |                      |
| `POST /api/plano/simular`                                        | Corpo: `{ contributionCents, mode? }` (`mode`: `contribution` ou `rebalance`; ausente = o da regra). Devolve tipo do plano, ordens calculadas, ordens executáveis, explicação, avisos, estimativa de imposto das vendas (`tax` por ordem e `estimatedTaxCents`, RN-15). 409 `plano-bloqueado` com `bloqueios` (RN-23), inclusive `month-closed` quando o mês já está concluído. Não grava. | RN-06 a RN-12, RN-15, RN-23 |
| `POST /api/plano/concluir`                                       | Corpo: `{ competence, contributionCents, mode }` (`competence` `AAAA-MM` do mês corrente; `mode`: `contribution` ou `rebalance`). Recalcula o plano no servidor e grava o fechamento: 201 com o fechamento, ou 200 com o ativo se o mês já estava concluído (idempotente por competência). 409 `competencia-diferente` ou `plano-bloqueado` com `bloqueios`. | RN-23, RN-24 |
| `GET /api/plano/fechamentos`                                     | `{ "closes": [...] }`: ativos e reabertos, do mais novo para o mais antigo. | RN-24 |
| `GET /api/plano/fechamentos/:competence`                        | O fechamento ativo da competência (200), ou 404 `fechamento-inexistente`, inclusive quando só há reaberto. 422 para formato inválido. | RN-24 |
| `POST /api/plano/fechamentos/:competence/reabrir`               | Reabre o mês corrente, com registro (`reopenedAt`): 200 com o fechamento reaberto. 404 `fechamento-inexistente`; 409 `fechamento-passado` para mês anterior. | RN-24 |
| `GET /api/sinais`                                                | Estado, justificativa, histórico recente, próxima reunião, Focus, aviso de mudança no mês                                                                                                                                                                                                  | RN-04, RN-20, RN-21  |
| `POST /api/sinais/simular`                                       | Corpo: `{ changePp, data }`. Devolve estado e ordens hipotéticas.                                                                                                                                                                                                                          | RN-22                |
| `GET /api/evolucao`                                              | Janela e séries em base 100 (cota teórica, CDI, LCI 92%) e a cota real, que a rota lê dos fechamentos do usuário da sessão; as referências dos testes são da #54                                                                                                                                                                                           | RN-16 a RN-18        |
| `GET /api/aprender`                                              | Lições com a leitura de cada uma e o progresso                                                                                                                                                                                                                                             | RF-50                |
| `POST /api/aprender/:licao/lida`                                 | Corpo: `{ read }`. Marca ou desmarca; idempotente                                                                                                                                                                                                                                          | RF-50                |
| `POST /api/chaves` · `GET /api/chaves` · `DELETE /api/chaves/:id`     | Chaves de API somente de leitura (SPEC-95). Só aceitam sessão (401 sem ela, 403 com chave). `POST` com `{ "name" }` (1 a 60 caracteres aparados) responde 201 com `id`, `name`, `prefix`, `scope: "read"`, `createdAt`, `lastUsedAt` e `key`, o valor completo, mostrado só nesta resposta (`ank_` + 43 caracteres base64url). `GET` lista as ativas (`{ "keys": [...] }`), sem `key`. `DELETE` revoga (204); id inexistente, revogado ou fora do formato UUID dá 404 `chave-inexistente`. 422 `dados-invalidos`, 400 `json-invalido`. | ADR 0012 |
| `GET /api/preferencias` · `PATCH /api/preferencias`              | Tema, aporte padrão, reserva (`reserveCents`, SPEC-114), ordem mínima e arredondamento. `PATCH` é parcial; `reserveCents` é inteiro de 0 a 99.999.999.999.999 centavos, e negativo, fracionário, texto ou acima do teto dá 422 `dados-invalidos` com `campos: [{ "campo": "reserveCents" }]`, sem o valor. `GET` sem linha devolve `reserveCents: 0` | RN-09, RN-27 |
| `GET /api/exportar`                                              | CSV dos fechamentos do usuário da sessão (ativos e reabertos, do mais novo), uma linha por fechamento: `competencia`, `versao_metodologia`, `sinal`, `tipo_plano`, `aporte`, `valor_antes`, `ordem_calculada_<classe>` e `ordem_executavel_<classe>` (seis classes cada), `concluido_em`, `reaberto_em`. Separador `;`, UTF-8 com BOM, reais com vírgula decimal, células de texto com `=`, `+`, `-` ou `@` no início prefixadas por `'`. `Content-Disposition: attachment`, `no-store`; sem fechamentos, só o cabeçalho. 401 `nao-autenticado` sem sessão. Só lê. | RF-65, RN-24 |
| `POST /api/jobs/selic` · `focus` · `series-mensais` · `open-finance` · `lembretes` | Jobs; exigem `Authorization: Bearer $JOBS_SECRET` (401 sem ele ou com valor errado; 503 `jobs-nao-configurados` sem segredo de 32 caracteres ou mais). Idempotentes.                                                                                                                       | RN-21 (`selic`)      |
| `GET /api/financas`                                              | Finanças do usuário (épico 9): os blocos `caixa` (caixa disponível), `cartoes`, `emprestimos`, `mes` (fluxo de caixa), `obrigacoes` e `estado` (saúde financeira e alertas). Só lê o banco | RN-26, RN-28, RN-29, RN-30 |
| `GET /api/open-finance/eventos`                                  | `{ "events": WebhookEventDto[] }`: os 50 eventos do webhook mais recentes do usuário no ambiente configurado (SPEC-119). Sem credenciais da Pluggy, `{ "events": [] }`. 401 `nao-autenticado` | RF-75, RNF-04 |
| `POST /api/open-finance/eventos/:eventId/reprocessar`             | Corpo vazio. Reprocessa um evento `failed` (ou preso em `processing` há 15 min) pelo mesmo processamento do webhook: 200 `{ "event": WebhookEventDto }` com o evento relido, `processed` ou `failed`. 401 `nao-autenticado`; 400 `evento-invalido`; 503 `agregador-nao-configurado`; 404 `evento-nao-encontrado` (inexistente, de outro usuário ou de outro ambiente); 409 `evento-nao-reprocessavel` | RF-75, RNF-04 |
| `GET /api/saude`                                                 | Estado do app e frescor por fonte (`source_freshness`), sem dados pessoais nem texto de erro; 503 `banco-indisponivel` sem banco                                                                                                                                                           | RN-23                |

## Contratos

Resposta de `POST /api/plano/concluir` (201; o 200 traz o mesmo formato):

```json
{
  "id": "…",
  "competence": "2026-11",
  "methodologyVersion": "v1",
  "signal": { "state": "inside", "lastChange": "2026-09-18", "changePp": -0.25 },
  "planType": "contribution",
  "outsideCalendar": false,
  "contributionCents": 500000,
  "valueBeforeCents": 12000000,
  "positions": {
    "items": [{ "code": "BOVA11", "assetClass": "IBOV", "mapping": "automatic", "valueCents": 2000000 }],
    "byClass": { "CDI": 0, "IMAB5": 0, "IBOV": 2000000, "IMAB5P": 0, "IRFM": 0, "GLOBAL": 0 }
  },
  "computedOrders": { "CDI": 260241, "IMAB5": 0, "IBOV": 0, "IMAB5P": 0, "IRFM": 0, "GLOBAL": 0 },
  "executableOrders": { "CDI": 269000, "IMAB5": 0, "IBOV": 0, "IMAB5P": 0, "IRFM": 0, "GLOBAL": 0 },
  "preferences": { "minOrderCents": 10000, "roundLotCents": 1000 },
  "concludedAt": "2026-11-23T14:00:00.000Z",
  "reopenedAt": null
}
```

Os erros novos do fechamento: 409 `competencia-diferente` ("A competência não é a do mês corrente."), 404 `fechamento-inexistente` ("Não há fechamento ativo para esta competência.") e 409 `fechamento-passado` ("Só o mês corrente pode ser reaberto."). As rotas de `/api/plano/fechamentos` e a conclusão respondem `Cache-Control: no-store`, e nenhuma mensagem nem log traz valores do corpo, das posições ou do fechamento.

Os esquemas Zod de entrada e saída ficam em `apps/web/src/server/contracts/` e são a fonte dos tipos usados nas telas. Exemplo da resposta de `POST /api/plano/simular`:

```json
{
  "competence": "2026-11",
  "planType": "contribution",
  "ruleIndicatedType": "contribution",
  "ruleReasons": [],
  "outsideCalendar": false,
  "signalState": "inside",
  "contributionCents": 500000,
  "orders": [
    {
      "assetClass": "CDI",
      "block": "anchor",
      "computedCents": 260241,
      "executableCents": 269000,
      "tax": null
    },
    {
      "assetClass": "IBOV",
      "block": "brazil",
      "computedCents": 185542,
      "executableCents": 186000,
      "tax": null
    },
    {
      "assetClass": "IRFM",
      "block": "brazil",
      "computedCents": 44578,
      "executableCents": 45000,
      "tax": null
    }
  ],
  "explanation": {
    "aboveTarget": ["IMAB5P", "GLOBAL"],
    "zeroedByMinimum": ["IMAB5"],
    "addedToAnchorCents": 8759
  },
  "preferences": { "minOrderCents": 10000, "roundLotCents": 1000 },
  "warnings": [],
  "estimatedTaxCents": null
}
```

- `tax` (RN-15, SPEC-56): `null` nas compras e nas ordens zeradas; nas vendas (`executableCents < 0`), `{ estimatedCents, exemptCents, notCalculatedCents, missingData }`. A venda é dividida entre as posições da classe na proporção do valor. `estimatedCents` é o imposto das partes em ETF com quantidade e preço médio (15% do ganho; 0 em perda; `null` quando nenhuma parte pôde ser estimada). `exemptCents` é o valor vendido em LCI e LCA; `notCalculatedCents`, o valor em títulos que o app não calcula; `missingData` lista os ETF sem quantidade ou preço médio.
- `estimatedTaxCents`: soma dos `estimatedCents` não nulos das vendas, ou `null` sem nenhum. A estimativa não muda as ordens nem entra no fechamento.

Exemplo do `tax` de uma venda:

```json
{
  "estimatedCents": null,
  "exemptCents": 30000,
  "notCalculatedCents": 0,
  "missingData": [{ "code": "BOVA11", "missing": ["quantity", "averagePrice"] }]
}
```

Resposta de `POST /api/jobs/lembretes` (SPEC-94). Envia pelo Telegram o lembrete do plano (`plan-available`, chave `alvo`) e o aviso de mudança da Selic (`selic-change`, chave = data da mudança, RN-21) que ainda não saíram. 200 `{ "canal": "telegram", "enviados": [{ "tipo", "chave" }], "pendentes": [] }`; sem `TELEGRAM_BOT_TOKEN` ou `TELEGRAM_CHAT_ID`, 200 `{ "canal": "desligado", "pendentes": [...] }` sem enviar nada; falha do Telegram, 502 `telegram-indisponivel` com `enviados` e `pendentes` (o que falhou sai na próxima execução); falha inesperada, 500 `erro-interno`.

Resposta de `POST /api/jobs/selic` (200). `mudanca` (RN-21) é a primeira mudança depois do último ponto gravado antes da carga, ou `null`; na carga inicial é sempre `null`. Falha do SGS responde 502 `fonte-indisponivel`; falha inesperada, 500 `erro-interno`.

```json
{
  "fonte": "selic",
  "pontos": 6247,
  "cobreAte": "2026-11-21",
  "cargaInicial": false,
  "mudanca": {
    "data": "2026-11-06",
    "valorAnterior": "15.00",
    "valorNovo": "14.75"
  }
}
```

Resposta de `GET /api/saude` (200, `Cache-Control: no-store`). `fontes` lista sempre as seis fontes, nesta ordem; a fonte que nunca rodou vem com os campos `null`. Dado velho ou com erro não muda o status.

```json
{
  "ok": true,
  "fontes": [
    {
      "fonte": "selic",
      "ultimoSucessoEm": "2026-11-21T23:00:04.120Z",
      "ultimaTentativaEm": "2026-11-22T23:00:03.900Z",
      "cobreAte": "2026-11-21",
      "comErro": true
    },
    {
      "fonte": "cdi",
      "ultimoSucessoEm": null,
      "ultimaTentativaEm": null,
      "cobreAte": null,
      "comErro": false
    }
  ]
}
```

### Posições (`/api/posicoes`, SPEC-44)

Esquemas em `apps/web/src/server/contracts/positions.ts`. Campos em inglês (os tipos do domínio); envelope de erro e rotas em português. Toda resposta leva `Cache-Control: no-store`. Sem sessão, 401 `nao-autenticado`; cada rota só toca as posições do usuário da sessão. As mensagens de erro nunca repetem código, descrição ou valor da posição.

| Rota                       | Entrada                                            | Sucesso                                                                                                                                        | Erros                                                                                                          |
| -------------------------- | -------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| `GET /api/posicoes`        | —                                                  | 200 `{ positions: PositionDto[], updatedAt: string \| null }`, por código sem caixa e depois por `id`; `updatedAt` é o maior entre as posições | 503 `banco-indisponivel`                                                                                       |
| `PUT /api/posicoes`        | `{ positions: PositionInput[] }`, de 0 a 200 itens | 200 com o corpo do `GET`                                                                                                                       | 400 `json-invalido`; 422 `dados-invalidos` e `codigo-duplicado` (com `campos`); 422 `posicao-inexistente`; 503 |
| `PATCH /api/posicoes/:id`  | `PositionPatch`                                    | 200 `{ position: PositionDto }`                                                                                                                | 400 `json-invalido`; 404 `posicao-inexistente`; 422 `dados-invalidos`; 503                                     |
| `DELETE /api/posicoes/:id` | —                                                  | 204                                                                                                                                            | 404 `posicao-inexistente`; 503                                                                                 |

- `PositionInput`: `{ id?, code, description?, valueCents, averagePriceCents?, quantity?, mapping: "automatic" }` ou `{ …, mapping: "manual", assetClass: <classe> | null }`. O cliente manda a escolha; o servidor grava o par `assetClass`/`mapping` com `resolveMapping` (RN-13).
- `PositionPatch`: ao menos um entre `valueCents`, `averagePriceCents` (`null` apaga), `quantity` (`null` apaga) e a escolha de classe. Não troca código nem descrição.
- `PositionDto`: `{ id, code, description, assetClass, mapping, valueCents, averagePriceCents, quantity, origin, updatedAt }`.
- `quantity` (SPEC-56): inteiro de 1 a 1.000.000.000.000, ou `null`; ausente no `PUT` grava `null`. Fora da faixa, 422 `dados-invalidos` com o campo `quantity` em `campos`; no `PATCH`, com `indice` 0.
- O `PUT` substitui o conjunto numa transação: atualiza os itens com `id` (mantém `origin`), insere os sem `id` (`origin = "manual"`), apaga os ausentes e grava `updatedAt = agora` em todos (RN-14). Código repetido (sem caixa e sem espaços extras) dá 422 `codigo-duplicado`.
- `campos`: `[{ "indice": <posição na lista>, "campo": "code" | "valueCents" | … }]`, sem os valores.
- `id` fora do formato UUID em `PATCH` e `DELETE` dá 404 `posicao-inexistente`.

### Hoje (`/api/hoje`, SPEC-48)

`GET /api/hoje` não tem corpo nem parâmetros. Devolve os dados da tela Hoje do mês corrente (`alvo`, com `fim` no mês anterior, RN-03), montados por `buildToday` a partir das posições, da série da Selic, das preferências, do fechamento ativo do mês e do calendário do Copom (`config/copom.json`). Só lê: não grava nada. A página `/` usa a mesma montagem por `loadSessionToday`, sem fazer HTTP para a própria rota.

- 200 com `TodayView`: `competence` (`alvo`), `end` (`fim`), `completion` (`{ key, params }`, a chave de RN-25 do núcleo), `blockers` e `warnings` (RN-14, RN-23), `totalCents` (RN-13), `window` (`{ month, of: 36 }`, RN-18, ou `null` antes da janela), `blocks` (os quatro blocos na ordem Âncora, Inflação, Brasil, Mundo, com `currentWeight` e `targetWeight` em fração, ou `null` com total 0), `signal` (`state`: `inside`, `outside` ou `unavailable`, com `lastChange`, `changePp` e `monthsSince`), `selicLastDate`, `nextCopom` (`{ start, end, inProgress }`, ou `null` depois da última reunião cadastrada), `nextRebalancing` (`AAAA-MM`) e `hasPositions`.
- A rota devolve chaves e números, nunca texto de interface: a frase e os avisos são montados na tela (`today-text.ts`).
- 401 `nao-autenticado` sem sessão; 503 `banco-indisponivel` quando o banco falha. Toda resposta leva `Cache-Control: no-store`, e o log traz só a classe do erro, nunca valores das posições.

### Evolução (`/api/evolucao`, SPEC-52 e SPEC-53)

`GET /api/evolucao` não tem corpo nem parâmetros. Devolve a janela de avaliação (RN-18), as séries em base 100 que não dependem do usuário (RN-16), montadas por `buildEvolution` com `simulate` e `base100` do núcleo sobre `monthly_returns` e `selic_target`, e a cota real do usuário da sessão (RN-17), calculada por `realQuota` do núcleo sobre os fechamentos ativos dele (`month_closes`). Só lê: não grava nada. As referências dos testes (RF-42) e a tela são da #54.

- 200 com `EvolutionView`: `window` (`{ month, of: 36, start, end }`, ou `null` antes da janela), `through` (último mês com as seis classes, ou `null`) e `points`, uma lista de `{ month, theoretical, cdi, lci, real }` em `number` sem arredondar. O primeiro ponto é sempre o base (100) no mês anterior ao `tracking_start`.
- `real` é a cota real em base 100 (RN-17), ou `null` onde não é calculável. O retorno de `M` é `(vb(M+1) − c(M)) / vb(M) − 1`, com `vb` e `c` o valor antes do aporte e o aporte dos fechamentos ativos (sem `reopened_at`) de `M` e `M+1`: o ponto de `M` só existe depois do fechamento de `M+1`. O base vale `100` só com o fechamento de `2026-11` e `vb > 0`; sem ele, `null` em todos. A série para, com `null` dali em diante e sem erro, no primeiro mês sem fechamento (em `M` ou `M+1`), com `vb(M) = 0` ou com `vb(M+1) < c(M)`. `real` não cria pontos além de `through`, e fechamentos anteriores a `2026-11` são ignorados.
- A cota teórica usa aporte inicial de 100000 e mensal de 5000 fixos: `theoretical`, `cdi` e `lci` são iguais para qualquer usuário. Só `real` depende do usuário, e a rota lê só os fechamentos do usuário da sessão.
- Um mês final sem as seis classes encerra a série sem erro; um mês faltando no meio dá 503 `serie-incompleta`. `USD` e meses depois de `fim` são ignorados. Depois de 2029-10 a série continua e só `window.month` para em 36.
- 401 `nao-autenticado` sem sessão, antes de ler os fechamentos; 503 `serie-incompleta` e `banco-indisponivel` (também quando a leitura dos fechamentos falha). Toda resposta leva `Cache-Control: no-store`, e o log traz só a classe do erro (e a competência que falta dos retornos), nunca valores, competências do usuário nem o id dele.

### Finanças (`/api/financas`, SPEC-113)

`GET /api/financas` não tem corpo nem parâmetros. Devolve as finanças do usuário da sessão, montadas por `loadFinances` (`server/finances/service.ts`), o mesmo serviço que a Carteira usa no servidor. Só lê o banco, nunca a Pluggy. Cada spec do épico 9 acrescenta o seu bloco ao mesmo DTO (`caixa`, depois `cartoes`, `emprestimos`, `mes`, `obrigacoes`, `estado`).

- 200 com `FinancesDto`: `{ caixa: CashDto }`, com `CashDto = { totalCents, syncedAt, stale, accounts }`. `totalCents` é o caixa disponível de RN-26 (`availableCash` do núcleo), nunca negativo; `syncedAt` é a data da origem da conta mais antiga que entrou (ISO), ou `null` sem conta; `stale` é `true` quando ela passou de 7 dias; `accounts` é quantas contas entraram. Nunca lista contas individuais.
- **`cartoes` (SPEC-115):** `CardsDto = { items: CardDto[] }`, com `CardDto = { id, name, usedLimitCents, creditLimitCents, usageBasisPoints, billCents, billTotalCents, dueDate, closingDate, state, observedAt }`, por nome e `id`. `id` é o `uuid` interno de `accounts`, nunca o id da Pluggy; `name` é o nome do produto, nunca o número. Os valores vêm de `summarizeCreditCard`: limite usado `max(0, balance)` (inclui parcelas futuras), uso do limite = limite usado ÷ limite em pontos-base arredondado para baixo (`null` sem limite, com limite 0 ou sem limite usado), fatura a vencer `billCents` (valor ainda devido da última fatura fechada de `GET /bills`; `null` quando vencida sem pagamento registrado, porque o pagamento pode só aparecer no fechamento seguinte) e o total `billTotalCents`, `dueDate`/`closingDate` `AAAA-MM-DD` ou `null` (sem fatura), `state` em `overdue | upcoming | future | no_date | settled` (RN-28; `no_date` sem fatura, `settled` fatura zerada ou paga) e `observedAt` em ISO. Sem cartão, `items: []`.
- **`obrigacoes` (SPEC-115):** `ObligationsDto = { considered, dueTotalCents, incomplete, items }`, montado por `collectObligations`. `considered` é `true` quando alguma fonte é conhecida (nesta etapa, alguma conexão do ambiente com `credit_cards_synced_at` preenchido, mesmo sem cartão); `dueTotalCents` é a soma das vencidas e próximas com valor (`dueObligationsTotal`), ou `null` sem `considered`; `incomplete` marca vencida ou próxima sem valor. `items` traz `{ source, name, amountCents, dueDate, state }` de cada fatura a vencer com valor devido (ou não informado), sem as quitadas, por vencimento (sem data no fim) e nome. A tela Plano usa `dueTotalCents` no aporte sugerido (RN-27). **SPEC-118:** cada item ganha `observedAt` (ISO, data da origem do cartão ou do empréstimo) e `outdated`, verdadeiro quando o recurso de origem está desatualizado: a conexão tem `credit_cards_status` (ou `loans_status`) `not_authorized` ou `failed`, ou a data da origem passou de 7 dias (o limite de RN-26). Vencida ou próxima desatualizada fica fora de `dueTotalCents` e marca `incomplete`; o bloco ganha `outdated` (alguma vencida ou próxima desatualizada).
- **`emprestimos` (SPEC-116):** `LoansDto = { state, notice, authorizationNeeded, syncedAt, totalOutstandingCents, totalInstallmentCents, incompleteCount, items }`. `state` é `unavailable` (nenhuma conexão do ambiente com `loans_status = 'ok'` e nenhum empréstimo; `notice` "Empréstimos ainda não sincronizados nas conexões."), `none` (alguma conexão `ok` e nenhum empréstimo; "Nenhum empréstimo nas conexões"), `complete` (`notice: null`) ou `incomplete` ("Há empréstimo com dados incompletos: saldo devedor, parcela ou vencimento não informados pela instituição."). `authorizationNeeded` marca alguma conexão com `loans_status = 'not_authorized'`; `syncedAt` é o `observed_at` mais antigo (ISO). Os totais vêm de `summarizeLoans`: o saldo devedor só é somado quando todos têm saldo, e a parcela, entre os não quitados, só quando todos têm parcela; sem empréstimos, `0`. `items` traz `LoanItemDto = { id, productName, outstandingBalanceCents, installmentCents, nextDueDate, maturityDate, interestRate, settled, missing }`, por `nextDueDate` (nulos no fim) e nome; `id` é o `uuid` interno, nunca o id da Pluggy nem o número do contrato, e `missing` lista `outstanding_balance`, `installment` e `next_due_date` ausentes (RN-30).
- **Parcelas em `obrigacoes` (SPEC-116):** cada empréstimo não quitado entra como `{ source: "loan", name: productName, amountCents: parcela, dueDate: próximo vencimento }` (`loanObligation`). O total soma cartões e parcelas vencidas e próximas com valor; uma conexão do ambiente com `loans_synced_at` preenchido também torna as obrigações `considered`. Parcela sem vencimento fica `no_date`; parcela vencida ou próxima sem valor marca `incomplete`; nesse caso o aporte sugerido desconta o total conhecido (`dueObligationsFrom` devolve `{ cents, incomplete }`) e a sugestão sai com `obligationsIncomplete: true`, que a tela Plano mostra como "Há obrigações sem valor informado; o desconto pode ser maior."
- **`mes` (SPEC-117):** `MonthBlockDto = { current, previous }`, cada um `MonthCashFlowDto = { competence, inflowCents, outflowCents, resultCents, accounts, syncedAt, postedCount, uncategorizedCount, categoriesUnavailable }` ou `null`. `current` e `previous` são a competência de hoje em São Paulo e a anterior (nunca a data gravada). Os totais de `cash_flow_totals` das contas são somados por `monthCashFlow` (RN-29): só transações lançadas das contas de depósito em BRL, sem pendentes, canceladas, recusadas e transferências entre contas do próprio usuário identificadas pela categoria (`categoryId` do grupo `04`); `resultCents = inflowCents − outflowCents`, que pode ser negativo. `accounts` é quantas contas têm total na competência e `syncedAt` o `observed_at` mais antigo delas (ISO). `postedCount` é quantas transações lançadas houve na competência e `uncategorizedCount` quantas vieram sem categoria; `categoriesUnavailable` é `true` quando há lançadas e mais da metade veio sem categoria (enriquecimento ausente ou interrompido: as transferências entre contas próprias não são reconhecidas e podem inflar entradas e saídas). A SPEC-118 usa esse indicador para alertar. Sem nenhuma linha na competência, o item é `null`, nunca zeros: logo depois da virada do mês, antes da próxima sincronização, `current` é `null` e `previous` mostra o mês que acabou. Nunca traz transação, descrição, contraparte nem valor individual.
- **`estado` (SPEC-118):** `HealthDto = { state, alerts, resources }`. `state` é `stable | attention | incomplete` e `alerts` é a lista de `HealthAlertDto = { code, severity, message }`, do mais grave ao informativo e, na mesma gravidade, na ordem de RN-30; ambos vêm de `financialHealth` (núcleo), que compara os outros blocos, e `message` é a frase de `alertMessage` (`server/finances/health-text.ts`), um fato sem recomendação. Códigos: `cash_below_obligations` (alta), `liquidity_unknown`, `outflow_exceeds_inflow`, `high_card_usage`, `installments_weigh_on_inflow`, `loan_incomplete` (médias), `card_bill_due` e `month_uncategorized` (informativas). `resources = { accounts, creditCards, loans, transactions }`, cada um `ResourceState`: o estado agregado entre as conexões do ambiente (`no_connection` sem conexão; senão alguma `not_authorized` > alguma `failed` > alguma `ok` > `pending`). Os textos dos alertas não vão para log.
- A data de hoje das regras é a data civil de São Paulo (`civilDateInSaoPaulo(now)`).
- Só entram contas de conexões do ambiente configurado (`PLUGGY_ENVIRONMENT`): sandbox e produção não se misturam.
- 401 `nao_autenticado` sem sessão, respondido pelo `proxy.ts` antes da rota (o handler mantém a defesa com `nao-autenticado`, que a rota real não alcança); 503 `banco-indisponivel` quando o banco falha. Outros métodos respondem 405. Toda resposta leva `Cache-Control: no-store`, e o log traz só a classe do erro.

### Open Finance: estado das contas na conexão (SPEC-113)

`ConnectionDto` (em `GET /api/open-finance/conexoes` e na resposta do `POST`) ganha `accountsStatus` (`"ok" | "not_authorized" | "failed" | null`; nulo = ainda não tentado) e `accountsSyncedAt` (ISO ou `null`). O `POST /api/open-finance/token` passa a pedir à Pluggy os produtos `REQUESTED_PRODUCTS` (`INVESTMENTS`, `ACCOUNTS`, `CREDIT_CARDS`, `TRANSACTIONS`, `LOANS`), com e sem `itemId`. A resposta, os contadores do job e o `source_freshness` continuam refletindo só os investimentos.

A SPEC-115 acrescenta `creditCardsStatus` (`"ok" | "not_authorized" | "failed" | null`) e `creditCardsSyncedAt` (ISO ou `null`), o estado da coleta dos cartões (produto `CREDIT_CARDS`). A lista de conexões da Carteira mostra "precisa autorizar cartões" ou "cartões não atualizados na última tentativa", ao lado do estado das contas e separado por " · ", com um só botão "Reautorizar" quando contas ou cartões precisam de autorização.

A SPEC-116 acrescenta `loansStatus` (`"ok" | "not_authorized" | "failed" | null`) e `loansSyncedAt` (ISO ou `null`), o estado da coleta dos empréstimos (produto `LOANS`). A Carteira mostra "precisa autorizar empréstimos" ou "empréstimos não atualizados na última tentativa", no mesmo rótulo, e o botão "Reautorizar" continua um só por conexão.

A SPEC-117 acrescenta `transactionsStatus` (`"ok" | "not_authorized" | "failed" | null`) e `transactionsSyncedAt` (ISO ou `null`), o estado da coleta das transações (produto `TRANSACTIONS`) que alimenta o bloco `mes`. A SPEC-118 mostra na Carteira "precisa autorizar transações" ou "transações não atualizadas na última tentativa", no mesmo rótulo, e `not_authorized` também entra no botão único "Reautorizar".

### Open Finance: eventos do webhook e reprocessamento (SPEC-119)

`WebhookEventDto`, em `GET /api/open-finance/eventos` (lista, do mais novo para o mais antigo por `receivedAt`, desempate por `eventId`) e na resposta do reprocessamento:

```json
{
  "eventId": "…",
  "event": "item/updated",
  "connectorName": "Banco Exemplo",
  "receivedAt": "2026-12-13T17:05:00.000Z",
  "status": "failed",
  "attempts": 2,
  "lastError": "provider-error"
}
```

- `status` é o estado efetivo: `processing` com o *claim* há 15 min ou mais (`WEBHOOK_STUCK_AFTER_SECONDS = 900`) sai como `failed` com `lastError: "processing-timeout"`. A regra é de leitura: o `GET` não escreve.
- `lastError` é `null` fora de `failed`; senão, um de `rate-limited`, `provider-error`, `item-not-found`, `item-rejected`, `sync-failed` ou `processing-timeout`. Nunca a mensagem da exceção.
- Só entram eventos cujo `item_id` pertence a uma conexão do usuário no ambiente configurado; o DTO não traz `itemId`, `claimToken`, `connectionId` nem nada do payload.
- O reprocessamento valida, nesta ordem, sessão, `eventId` (UUID), credenciais da Pluggy e dono/ambiente; depois reivindica o evento num `UPDATE` atômico (`claimWebhookEventForReprocess`, novo `claim_token`, `attempts + 1`) e chama `processWebhookEvent`, a mesma função do webhook. Dois pedidos simultâneos: um 200 e o outro 409. Toda resposta leva `Cache-Control: no-store`.

O `POST /api/open-finance/webhook` mantém as respostas (`synced`, `ignored`, `duplicate`, 503 `aquisicao-falhou`), mas a falha deixa de apagar o evento: grava `failed` com o código. Uma nova entrega da Pluggy reivindica o evento `failed` ou `processing` com o *claim* vencido (300 s), somando uma tentativa.

## Chave de API (SPEC-95, ADR 0012)

Uma requisição com `Authorization: Bearer <valor>` a uma rota `/api/*` não pública é uma requisição com chave: o cookie nunca vale nela. Rotas liberadas: `GET` em `/api/hoje`, `/api/posicoes`, `/api/evolucao`, `/api/plano/fechamentos` e `/api/plano/fechamentos/:competence`, e `POST /api/plano/simular` (SPEC-96, ADR 0013), que calcula e não grava, também para as chaves já criadas. Ordem da checagem no `proxy.ts`:

| Resposta | Quando |
| --- | --- |
| 429 `muitas-tentativas`, com `Retry-After` em segundos | o IP já teve 10 respostas 401 `chave-invalida` nos últimos 60 segundos; vale mesmo com chave válida |
| 401 `chave-invalida` | chave inexistente, revogada, malformada ou vazia (mesma mensagem) |
| 403 `chave-sem-permissao` | par de método e rota fora da lista (inclusive `HEAD`, `OPTIONS` e qualquer `POST`, `PUT`, `PATCH` ou `DELETE` que não seja a simulação), sem executar o handler |
| 503 `indisponivel` | banco fora do ar; a resposta e o log não trazem a chave nem o hash |

O uso aceito grava `lastUsedAt`, no máximo uma vez a cada 60 segundos por chave. A chave não abre telas: uma página com `Bearer` e sem sessão redireciona para `/entrar`.

## Interfaces futuras

O servidor MCP (`npm run --silent ankyra:mcp`, README, ADR 0013) e o bot usam estas mesmas rotas com a chave de API de escopo limitado (Épico 8); a CLI de leitura (`npm run --silent ankyra -- hoje`, README) já a usa. Nenhuma delas calcula regra por conta própria.

### Servidor MCP (SPEC-96)

Cliente fino por stdio: cada ferramenta faz uma requisição com a chave e devolve o JSON da API sem reformular. Só leitura e simulação, todas com `readOnlyHint`.

| Ferramenta | Argumentos | Chamada |
| --- | --- | --- |
| `get_today` | nenhum | `GET /api/hoje` |
| `get_positions` | nenhum | `GET /api/posicoes` |
| `get_evolution` | nenhum | `GET /api/evolucao` |
| `list_month_closes` | nenhum | `GET /api/plano/fechamentos` |
| `get_month_close` | `competence` (`AAAA-MM`) | `GET /api/plano/fechamentos/:competence` |
| `simulate_plan` | `contributionCents` (inteiro de 0 a 99999999999999), `mode?` | `POST /api/plano/simular` |

Argumentos inválidos voltam como erro da ferramenta, sem requisição. Erro da API no envelope `{ "erro" }` volta com o código e a mensagem (e `bloqueios` no 409 `plano-bloqueado`); no 401 e no 429 o texto manda não repetir a chamada. Qualquer outra falha (corpo que não é JSON, rede, redirecionamento, 15 segundos sem resposta) volta como uma frase fixa, sem o corpo nem a exceção.

### Aprender (`/api/aprender`, SPEC-78)

As lições vêm de `content/aprender/*.md`; o `slug` é o nome do arquivo sem `.md`. Toda resposta tem `Cache-Control: no-store`.

`GET /api/aprender` (200): as lições em ordem de `order`. `readAt` é o instante da marcação (ISO 8601) ou `null`. `readCount` só conta lições que existem nos arquivos.

```json
{
  "lessons": [
    {
      "slug": "01-o-desafio-do-investidor-brasileiro",
      "order": 1,
      "title": "O desafio do investidor brasileiro",
      "summary": "…",
      "read": true,
      "readAt": "2026-11-26T14:00:00.000Z"
    }
  ],
  "readCount": 1,
  "total": 8
}
```

`POST /api/aprender/:licao/lida`, com `{ "read": true }` ou `{ "read": false }` (200): `{ "slug", "read", "readAt" }`. Marcar uma lição já lida mantém o `readAt` original; desmarcar uma não lida responde 200 com `read: false`.

Erros: 401 `nao-autenticado` (o `proxy.ts` barra antes, com `nao_autenticado`); 404 `licao-inexistente`, sem gravar; 400 `json-invalido`; 422 `dados-invalidos` para corpo sem `read` booleano ou com chave a mais; 503 `banco-indisponivel`. O log leva só a classe do erro.

A página `/aprender/<slug>` de uma lição inexistente responde 404: o `proxy.ts` confere o slug antes de a resposta começar. Uma página fixa nova abaixo de `/aprender` precisa ser liberada lá.

### `POST /api/jobs/series-mensais`

Atualiza as séries mensais de retorno (`monthly_returns`) das fontes `cdi`, `ptax`, `anbima` e `yahoo` e os indicadores do termômetro (`market_indicators`) das fontes `ptax` e `ipca`, nessa ordem: `cdi`, `ptax`, `anbima`, `yahoo`, `ipca`. Lê a janela de 12 competências fechadas e busca só o que falta. Cada fonte grava numa transação e registra o próprio frescor; a falha de uma não derruba as outras. O mês corrente nunca é gravado.

- `ptax` grava o retorno `USD` em `monthly_returns` e o nível da PTAX (`USD_BRL`) em `market_indicators`, na mesma transação. Busca as competências em que falta um ou outro e grava cada um só onde falta: um retorno já gravado (inclusive `seed`) não é regravado. O `cobreAte` continua medido pelos retornos `USD`.
- `ipca` grava o IPCA em 12 meses (`IPCA_12M`, SGS 13522) em `market_indicators`, como vem, nas competências em que falta. O `cobreAte` é o último dia da maior competência gravada. O IPCA do mês anterior costuma sair depois do dia 6: até lá, a fonte responde com sucesso sem aquele mês, e a próxima execução tenta de novo.

Resposta de 200 (todas as fontes bem): `fim` é a última competência fechada, e `fontes` traz, por fonte, `gravadas` (competências gravadas nesta execução) e `cobreAte`. Fonte com falha aparece só como `{ "fonte": "...", "ok": false }`. Falha de fonte (`MarketDataError`) responde 502 `fonte-indisponivel`; falha inesperada responde 500 `erro-interno`, e a inesperada vence a de fonte.

```json
{
  "fim": "2026-10",
  "fontes": [
    {
      "fonte": "cdi",
      "ok": true,
      "gravadas": ["2026-10"],
      "cobreAte": "2026-10-31"
    },
    { "fonte": "ptax", "ok": true, "gravadas": [], "cobreAte": "2026-10-31" },
    {
      "fonte": "anbima",
      "ok": true,
      "gravadas": ["2026-09", "2026-10"],
      "cobreAte": "2026-10-31"
    },
    {
      "fonte": "yahoo",
      "ok": true,
      "gravadas": ["2026-10"],
      "cobreAte": "2026-10-31"
    },
    { "fonte": "ipca", "ok": true, "gravadas": [], "cobreAte": "2026-09-30" }
  ]
}
```
