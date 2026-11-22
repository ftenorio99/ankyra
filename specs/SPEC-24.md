# SPEC-24: adiciona os retornos mensais de CDI, Anbima, Ibovespa, VT e PTAX

**Issue:** #24 · **PRD:** F7 (item 15 do fatiamento, M3; story 3.5 do épico 3, `docs/stories/3.5.retornos-mensais.story.md`, criada na implementação) · **Classe:** implementacao-complexa · **Tamanho:** G
**Status:** aprovada · **Atualizada em:** 2026-11-22

## Contexto
A Evolução (F7) e a cota teórica (RN-16) precisam do retorno mensal de cada classe da metodologia, e a classe `GLOBAL` precisa da variação do dólar. Hoje esses retornos só existem na fixture `packages/core/test/fixtures/dados_v1.csv`, que vai até 2026-10. Esta issue cria a tabela de retornos mensais, os clientes das fontes que faltam (SGS mensal, Anbima e Yahoo), o cálculo no núcleo e o job `series-mensais`, que grava as competências fechadas e o frescor das fontes `cdi`, `ptax`, `anbima` e `yahoo`, seguindo o padrão do job da Selic (#21). A carga da história desde 2012 é a #25; o agendamento real é o item 43.

## Objetivo
`POST /api/jobs/series-mensais`, autenticado por `JOBS_SECRET`, grava em `monthly_returns` o retorno das competências fechadas recentes de `CDI`, `IRFM`, `IMAB5`, `IMAB5P`, `IBOV`, `GLOBAL` e `USD`, com valores que coincidem com `dados_v1.csv`, e registra o frescor de cada fonte sem que a falha de uma derrube as outras.

## Comportamento esperado

### Termos
- `today`: data civil de `America/Sao_Paulo` do instante do job (`civilDateInSaoPaulo`, da #21).
- `current`: competência de `today`. `fim`: `current − 1`, o último mês fechado.
- **Janela:** as 12 competências de `fim − 11` a `fim`, inclusive. Com `today = 2026-11-22`: `2025-11` a `2026-10`. Com `today = 2026-12-01`: `2025-12` a `2026-11` (no dia 1º o mês anterior já conta como fechado).
- Uma competência maior ou igual a `current` **nunca** é gravada, mesmo que a fonte a devolva (candle parcial do Yahoo, ponto do mês corrente no SGS).

### Fontes e classes
| Fonte (`source`) | Classes gravadas | Origem | Cálculo do retorno de `m` |
|---|---|---|---|
| `cdi` | `CDI` | SGS 4391 (CDI acumulado no mês, %) | `valor de m / 100` |
| `ptax` | `USD` | SGS 3696 (PTAX venda, fim de mês) | `nível(m) / nível(m − 1) − 1` |
| `anbima` | `IRFM`, `IMAB5`, `IMAB5P` | CSV do IMA: linhas `IRF-M`, `IMA-B 5`, `IMA-B 5+` | `nível(fechamento de m) / nível(fechamento de m − 1) − 1` |
| `yahoo` | `IBOV`, `GLOBAL` | `^BVSP` (`close`) e `VT` (`adjclose`), candle mensal | `IBOV`: `close(m) / close(m − 1) − 1`. `GLOBAL`: `(1 + VT(m)) × (1 + USD(m)) − 1`, com `VT(m)` = `adjclose(m) / adjclose(m − 1) − 1` e `USD(m)` lido de `monthly_returns` |

Os pontos do SGS mensal vêm datados no dia 1º da competência (`01/10/2026` → `2026-10`); um ponto em outro dia é falha de esquema. A competência de um candle do Yahoo é a do seu `timestamp` convertido para data civil de `America/Sao_Paulo`.

### Regras do cálculo (núcleo)
- Um retorno por nível exige os níveis de `m − 1` **e** de `m`. Sem um dos dois, `m` não é calculado e não é gravado (sem erro). Ex.: níveis de `2026-07` e `2026-09` sem `2026-08` → nem `2026-08` nem `2026-09` saem.
- Nível precisa ser finito e maior que zero; percentual do CDI precisa ser finito e maior que −100. Fora disso o cliente recusa a resposta como falha de esquema. Retorno negativo é válido e é gravado.
- `GLOBAL(m)` só é gravado se `VT(m)` puder ser calculado e houver linha `USD` de `m` em `monthly_returns` depois do passo da fonte `ptax`. Sem `USD(m)`, `GLOBAL(m)` fica de fora sem erro, e a fonte `yahoo` continua com sucesso.

### O job, por fonte
As fontes rodam em sequência, nesta ordem: `cdi`, `ptax`, `anbima`, `yahoo` (`ptax` antes de `yahoo` por causa de `GLOBAL`). Para cada fonte, dentro do seu próprio `try`:

1. **Competências faltando:** as da janela em que falta linha em `monthly_returns` para **alguma** classe da fonte. Nenhuma faltando → a fonte não chama a rede e vai direto ao passo 4.
2. **Busca**, de `min(faltando) − 1` até `fim` (para `cdi`, a partir de `min(faltando)`, que não precisa de base):
   - SGS: `fetchSgsSeries` com `dataInicial` = dia 1º da primeira competência e `dataFinal` = `today`.
   - Anbima: o fechamento de cada competência necessária (cada faltando e a anterior a ela), uma vez por competência. **Fechamento de `c`:** tenta o último dia do mês de `c` e recua dia a dia até 10 dias antes, inclusive (11 datas no máximo), pulando sábados e domingos sem fazer requisição. A primeira data cuja resposta traz as três linhas é o fechamento. Nenhuma das datas traz as três linhas → falha de esquema (`detail` `no-close`) da fonte `anbima`.
   - Yahoo: um pedido por código, de `min(faltando) − 1` até `fim`.
3. **Gravação:** calcula pelo núcleo os retornos das competências entre `min(faltando)` e `fim` e grava todas as que saírem (inclusive as que já existiam nesse intervalo, sobrescrevendo), com upsert por (`competence`, `asset_class`) e `source` = a fonte, numa transação por fonte.
4. **Frescor (sucesso):** `recordSuccess` com `covers_until` = último dia da maior competência em que **todas** as classes da fonte têm linha em `monthly_returns` (a tabela inteira, não só a janela), ou `null` se não houver.
5. **Falha:** qualquer erro da fonte → nada é gravado em `monthly_returns` para ela (a transação não abre ou é desfeita); `recordFailure` com o código curto (tabela abaixo); o job segue para a próxima fonte. Se gravar o frescor também falhar, o job segue sem ele.

| Erro | `error` gravado |
|---|---|
| `MarketDataError` (`SgsError`, `AnbimaError`, `YahooError`) `http` com status | `http <status>` |
| `MarketDataError` `network` / `timeout` / `schema` | `network` / `timeout` / `schema` |
| qualquer outro erro (banco, bug) | `unexpected` |

O log registra só `job fonte=<fonte> resultado=falha erro=<código>` (mais `classe=<nome da classe>` para `unexpected`), nunca mensagem, corpo ou valores.

### `POST /api/jobs/series-mensais`
- Passos 1 e 2 idênticos aos de `POST /api/jobs/selic` (503 `jobs-nao-configurados`, 401 `nao-autorizado`, sem tocar no banco nem na rede), reaproveitando `readJobsSecret` e `isAuthorizedJobRequest`.
- Todas as fontes com sucesso → **200**:
  ```json
  { "fim": "2026-10",
    "fontes": [
      { "fonte": "cdi", "ok": true, "gravadas": ["2026-10"], "cobreAte": "2026-10-31" },
      { "fonte": "ptax", "ok": true, "gravadas": [], "cobreAte": "2026-10-31" },
      { "fonte": "anbima", "ok": true, "gravadas": ["2026-09", "2026-10"], "cobreAte": "2026-10-31" },
      { "fonte": "yahoo", "ok": true, "gravadas": ["2026-10"], "cobreAte": "2026-10-31" } ] }
  ```
  `gravadas`: competências gravadas nesta execução para ao menos uma classe da fonte, em ordem crescente. Fonte que falhou aparece como `{ "fonte": "ptax", "ok": false }`, sem código de erro.
- Ao menos uma fonte com falha de `MarketDataError` e nenhuma `unexpected` → **502** com o mesmo corpo mais `"erro": { "codigo": "fonte-indisponivel", "mensagem": "Não foi possível atualizar todas as séries mensais agora. O que já estava gravado continua valendo." }`.
- Ao menos uma fonte `unexpected` → **500** com o mesmo corpo mais `"erro": { "codigo": "erro-interno", "mensagem": "Erro interno ao atualizar as séries mensais." }`.
- Outros métodos: 405 (padrão do Next). As chaves JSON ficam em português, como em `api.md`.

**Idempotência:** com a janela completa, uma segunda execução não chama o `fetch`, não muda `monthly_returns`, responde 200 com `gravadas: []` em todas as fontes e só atualiza `last_success_at` e `last_attempt_at`.

### Clientes (`packages/market-data`)
Os três clientes seguem `docs/arquitetura/fontes-de-dados.md`: tempo limite de 30 s por tentativa, até 3 tentativas com espera de 1 s e 2 s, nova tentativa só em 5xx, rede e tempo limite (4xx falha na hora), `User-Agent` de navegador, validação por esquema (zod), `fetch`, `sleep`, `log` e `timeoutMs` injetáveis. O laço de tentativas sai de `sgs.ts` para um auxiliar comum, sem mudar o comportamento do SGS (os testes da #20 continuam passando sem alteração).
- **Anbima:** `POST` do formulário da doc com `Dt_Ref` = `dd/mm/aaaa` e `Dt_Ref_Ver` = `AAAAMMDD` da mesma data. Corpo decodificado como Latin-1, separador `;`. A linha de cada índice é a que tem a 1ª ou a 2ª célula, sem espaços nas pontas, exatamente igual a `IRF-M`, `IMA-B 5` ou `IMA-B 5+`; o nível é a 3ª célula, em número brasileiro (`1.234,567890` → `1234.56789`). Resposta 200 sem nenhuma das três linhas = "sem dado nessa data" (`null`); com só uma ou duas, com linha repetida ou com número inválido = falha de esquema.
- **Yahoo:** `GET` do `chart` com `interval=1mo`, `period1` = 00:00 de `America/Sao_Paulo` do dia 1º da primeira competência e `period2` = 00:00 do dia 1º de `current`, em segundos. Esquema: `chart.result[0]` com `timestamp`, `indicators.quote[0].close` e, para `adjclose`, `indicators.adjclose[0].adjclose`, todos do mesmo tamanho. O cliente devolve só competências menores que `current` (recebida como `before`); duas entradas na mesma competência fechada ou valor `null` numa competência pedida = falha de esquema.

## Critérios de aceite
| ID | Critério | Verificação |
|---|---|---|
| CA1 | A migração cria `monthly_returns` com `competence` (`text`), `asset_class` (`text`), `value` (`double precision`), `source` (`text`), todas `NOT NULL`, chave primária (`competence`, `asset_class`) e `CHECK` de `competence` no formato `AAAA-MM` com mês de 01 a 12 (inserir `2026-13` falha) | integração: caso novo em `apps/web/src/db/schema.test.ts` |
| CA2 | **Paridade:** tabela vazia, relógio em `2026-11-22T15:00:00Z` e `fetch` injetado com as respostas gravadas → 200, 84 linhas (12 competências de `2025-11` a `2026-10` × 7 classes), e cada valor coincide com `dados_v1.csv` com diferença absoluta ≤ `1e-10` em `CDI` e `USD`, ≤ `1e-8` em `IRFM`, `IMAB5`, `IMAB5P` e `IBOV` e ≤ `1e-5` em `GLOBAL` | integração, sem rede |
| CA3 | `returnsFromLevels`: níveis de três competências seguidas dão dois retornos; nível de `m − 1` ausente omite `m` (exemplo do buraco em "Regras do cálculo"); nível zero, negativo ou não finito lança `RangeError`; competência repetida lança `RangeError`; retorno negativo é devolvido | unitário (`packages/core`) |
| CA4 | `returnsFromMonthlyPercent` converte `1.07` em `0.0107` (diferença ≤ `1e-15`) e lança `RangeError` para `-100` e não finito; `globalReturnInBrl(0.05, -0.02)` = `0.029` (≤ `1e-15`) | unitário (`packages/core`) |
| CA5 | `closedWindow("2026-11-22", 12)` = `2025-11`…`2026-10`; `closedWindow("2026-12-01", 12)` = `2025-12`…`2026-11`; `closedWindow("2027-01-31", 12)` termina em `2026-12` | unitário (`packages/core`) |
| CA6 | Mês corrente: com as respostas do SGS e do Yahoo trazendo também `2026-11` (candle parcial e ponto do mês) e relógio em `2026-11-22`, nenhuma linha `2026-11` é gravada | integração |
| CA7 | Segunda execução com a janela completa: zero chamadas ao `fetch`, mesmas 84 linhas e valores, 200 com `gravadas: []` nas quatro fontes, `last_success_at` e `last_attempt_at` iguais ao segundo instante | integração |
| CA8 | Incremento: com `2025-11` a `2026-09` já gravadas para todas as classes, o job pede ao SGS a partir de `01/09/2026` (`ptax`) e `01/10/2026` (`cdi`), pede à Anbima só os fechamentos de `2026-09` e `2026-10`, e grava só `2026-10`; `gravadas` = `["2026-10"]` em cada fonte | integração |
| CA9 | Anbima, recuo: com o último dia do mês num domingo, o cliente não pede sábado nem domingo e usa a sexta; com a sexta também sem dado (feriado), usa a quinta; com dado só 11 dias antes do último dia, falha com `schema` sem pedir a 12ª data | unitário (`packages/market-data`), `fetch` falso que registra as datas pedidas |
| CA10 | Anbima, esquema: CSV em Latin-1 com `IMA-B 5+` e número `1.234,567890` → `1234.56789`; resposta com só `IRF-M` e `IMA-B 5`, com linha repetida ou com número `abc` → `AnbimaError` `schema` | unitário |
| CA11 | Yahoo: `timestamp` de `2026-10-01T03:00:00Z` vira `2026-10`; `null` numa competência pedida, duas entradas na mesma competência fechada ou tamanhos diferentes entre `timestamp` e `close` → `YahooError` `schema`; HTTP 429 falha na 1ª tentativa com `http 429` | unitário |
| CA12 | `GLOBAL` sem `USD`: com o SGS 3696 respondendo 503 três vezes e a tabela vazia, o job responde 502 `fonte-indisponivel`; `cdi`, `anbima` e `IBOV` são gravados; nenhuma linha `USD` nem `GLOBAL`; linha `ptax` de frescor com `error = "http 503"`; linha `yahoo` com `error` nulo e `covers_until` nulo | integração |
| CA13 | Falha isolada: com a Anbima falhando (rede), `cdi`, `ptax` e `yahoo` gravam e têm frescor de sucesso; `anbima` mantém `last_success_at` e `covers_until` anteriores, ganha `last_attempt_at` novo e `error = "network"`; resposta 502 com `{ "fonte": "anbima", "ok": false }` | integração |
| CA14 | Uma falha seguida de um sucesso da mesma fonte limpa `error` e atualiza `last_success_at` e `covers_until` | integração |
| CA15 | Erro inesperado numa fonte (a gravação injetada lança `Error("detalhe-marcador")` para `anbima`): as outras fontes gravam; `anbima` grava `error = "unexpected"`; resposta 500 `erro-interno`; nem a resposta nem o `log` contêm `detalhe-marcador` | integração, com `log` injetado |
| CA16 | `covers_until`: com `IBOV` gravado até `2026-10` e `GLOBAL` só até `2026-09`, a linha `yahoo` fica com `covers_until = 2026-09-30` | integração |
| CA17 | Rota: sem segredo (ausente, vazio, 31 caracteres) → 503 `jobs-nao-configurados`; com segredo e cabeçalho errado (ausente, `Basic`, valor diferente) → 401 `nao-autorizado`; nos dois casos o `fetch` não é chamado e nada é gravado | integração por `handleMonthlySeriesJob` |
| CA18 | Nenhuma resposta, linha de `log` nem valor de `error` contém o segredo, o cabeçalho `Authorization` ou valores das séries (marcadores nas respostas falsas) | integração |
| CA19 | `freshnessErrorCode` devolve os códigos da tabela para `SgsError`, `AnbimaError` e `YahooError`, e os testes do job da Selic continuam passando | unitário |
| CA20 | Nenhum teste faz chamada real à rede; as respostas gravadas ficam em `packages/market-data/test/fixtures/` com um `LEIAME.md` dizendo a data e o comando de cada gravação; `make lint` e `make test` verdes; glossário, story 3.5, `modelo-de-dados.md`, `api.md`, `visao-geral.md` e `docs/operations/ambiente-local.md` (com o `curl` do job) atualizados | `make lint`, `make test`; manual — leitura dos documentos |

## Fora de escopo
- Carga da história desde 2012 a partir de `dados_v1.csv`: #25.
- Agendamento (dias 3 e 6 de cada mês, `visao-geral.md`): item 43. Aqui só o exemplo de `curl` e de `crontab` na documentação.
- Leitura dos retornos para a Evolução e a cota teórica a partir do banco: item 25 do fatiamento.
- IPCA (13522) e o termômetro do câmbio: outras issues (F8).
- Mudança em `/api/saude`: ela já lista `cdi`, `ptax`, `anbima` e `yahoo` desde a #21.
- Retornos com mais de 12 meses de atraso: o job só olha a janela; buraco mais antigo é preenchido pela #25 ou por uma issue futura.

## Desenho técnico
**Arquivos e módulos:**
- `packages/core/src/market-returns.ts` (novo) e export em `src/index.ts`: `RETURN_SERIES`, `ReturnSeries`, `returnsFromLevels`, `returnsFromMonthlyPercent`, `globalReturnInBrl`, `closedWindow`. Teste em `packages/core/test/market-returns.test.ts`.
- `packages/market-data/src/http.ts` (novo): `MarketDataError` e o laço de tentativas comum. `sgs.ts`: `SgsError` passa a estender `MarketDataError` e usa o auxiliar.
- `packages/market-data/src/bcb-monthly.ts` (novo): `CDI_MONTHLY_SERIES = 4391`, `PTAX_MONTH_END_SERIES = 3696`, `fetchSgsMonthly` (valida dia 1º e devolve `{ competence, value }`).
- `packages/market-data/src/anbima.ts` (novo): `AnbimaError`, `fetchImaLevels`, `fetchImaMonthClose`.
- `packages/market-data/src/yahoo.ts` (novo): `YahooError`, `fetchYahooMonthly`.
- `packages/market-data/test/`: testes de cada cliente e fixtures gravadas (SGS 4391 e 3696, CSVs da Anbima por data, `^BVSP` e `VT`) com `LEIAME.md`.
- `apps/web/src/db/schema.ts`: tabela `monthlyReturns`. `apps/web/drizzle/0003_monthly_returns.sql` e `meta/*` por `npm run db:generate -w @ankyra/web -- --name monthly_returns`.
- `apps/web/src/server/market-data/monthly-returns.ts` (novo): `missingCompetences`, `upsertMonthlyReturns`, `sourceCoversUntil`.
- `apps/web/src/server/market-data/monthly-series-job.ts` (novo): `runMonthlySeriesJob`.
- `apps/web/src/server/market-data/freshness.ts`: `freshnessErrorCode` passa a reconhecer `MarketDataError`.
- `apps/web/src/app/api/jobs/series-mensais/route.ts` e `handler.ts` (novos), no molde de `jobs/selic`.
- Docs: `docs/arquitetura/modelo-de-dados.md` (`retornos_mensais` → `monthly_returns`), `api.md` (resposta do job), `visao-geral.md` (mapa de pastas: `series.ts` sai de `market-data`, `market-returns.ts` entra em `core`), `docs/operations/ambiente-local.md`, `docs/dominio/glossario.md`, `docs/stories/3.5.retornos-mensais.story.md` (nova, no modelo `_modelo.story.md`).

**Dados:** tabela nova `monthly_returns` (`retornos_mensais` do modelo de dados):

| Coluna | Tipo | Observação |
|---|---|---|
| `competence` | `text`, PK composta | `AAAA-MM`, com `CHECK (competence ~ '^[0-9]{4}-(0[1-9]\|1[0-2])$')` |
| `asset_class` | `text`, PK composta | `RETURN_SERIES`: as classes da metodologia mais `USD`; a lista vale no código, sem `CHECK` |
| `value` | `double precision` | fração (`0.0123`) |
| `source` | `text` | `cdi`, `ptax`, `anbima` ou `yahoo` (a #25 define o da semente) |

No Drizzle: `primaryKey({ columns: [...] })` e `check(...)` no terceiro argumento de `pgTable`, `doublePrecision`. Sem dado pessoal, sem seed.

**Interfaces:**
```ts
// packages/core/src/market-returns.ts
const RETURN_SERIES = [...ASSET_CLASSES, "USD"] as const;
type ReturnSeries = (typeof RETURN_SERIES)[number];
type LevelPoint = { competence: Competence; level: number };
type ReturnPoint = { competence: Competence; value: number };
function returnsFromLevels(points: readonly LevelPoint[]): ReturnPoint[];                  // ordem crescente
function returnsFromMonthlyPercent(points: readonly { competence: Competence; percent: number }[]): ReturnPoint[];
function globalReturnInBrl(vtReturn: number, usdReturn: number): number;
function closedWindow(today: CivilDate, months: number): Competence[];                      // [fim − months + 1 .. fim]

// packages/market-data
class MarketDataError extends Error { kind: "http" | "network" | "timeout" | "schema"; status?: number; detail?: string }
function fetchSgsMonthly(series: number, input: { start: Competence; end: string }, options?: SgsFetchOptions): Promise<{ competence: string; value: string }[]>;
type ImaLevels = { IRFM: number; IMAB5: number; IMAB5P: number };
function fetchImaLevels(date: string, options?: FetchOptions): Promise<ImaLevels | null>;
function fetchImaMonthClose(competence: string, options?: FetchOptions): Promise<{ date: string; levels: ImaLevels }>;
function fetchYahooMonthly(symbol: "^BVSP" | "VT", field: "close" | "adjclose",
  input: { start: string; before: string }, options?: FetchOptions): Promise<{ competence: string; value: number }[]>;

// apps/web/src/server/market-data/monthly-series-job.ts
type MonthlySource = "cdi" | "ptax" | "anbima" | "yahoo";
type SourceOutcome = { source: MonthlySource; ok: true; written: string[]; coversUntil: string | null }
                   | { source: MonthlySource; ok: false; reason: "source" | "unexpected" };
function runMonthlySeriesJob(input: { db: Database; now: Date; log?: (line: string) => void;
  upsert?: typeof upsertMonthlyReturns } & FetchOptions): Promise<{ end: string; sources: SourceOutcome[] }>;
```
`FetchOptions` é o `SgsFetchOptions` atual renomeado para servir aos três clientes (`SgsFetchOptions` continua exportado como alias). A rota mapeia o resultado para 200/502/500.

**Nomes em inglês** (entram no glossário):

| Português | Inglês no código |
|---|---|
| tabela `retornos_mensais` (`competencia`, `classe`, `retorno`, `fonte`) | `monthly_returns` (`competence`, `asset_class`, `value`, `source`); `monthlyReturns` no Drizzle |
| séries de retorno (classes + dólar) | `RETURN_SERIES`, `ReturnSeries` |
| janela de competências fechadas | `closedWindow` |
| retorno da classe Global em reais | `globalReturnInBrl` |
| fechamento do IMA no mês | `fetchImaMonthClose`, `ImaLevels` |
| job das séries mensais | `runMonthlySeriesJob`, `MonthlySource`, `SourceOutcome` |
| erro de fonte de mercado | `MarketDataError`, `AnbimaError`, `YahooError` |

**Decisões:**
- O job de atualização entra nesta issue, ligado ao frescor de `cdi`, `ptax`, `anbima` e `yahoo` (recomendação da triagem). A documentação já prevê essas fontes e a #21 deixou o padrão de job com frescor. Alternativa descartada: só as funções de carga, sem job.
- Falha de uma fonte não derruba as outras: cada fonte grava o que conseguiu e registra o próprio erro (recomendação da triagem). O épico 3 pede que falha de fonte não vire erro para o usuário, e a Evolução mostra a série até o último mês disponível. Alternativa descartada: tudo ou nada por competência. Ajuste desta spec: `GLOBAL` depende da `ptax`, e sem `USD(m)` só `GLOBAL(m)` fica de fora.
- Só competências fechadas são gravadas; o mês corrente é sempre ignorado (recomendação da triagem). Alternativa descartada: gravar o parcial e regravar depois.
- A paridade usa respostas gravadas das fontes comparadas a `dados_v1.csv`, sem rede nos testes (recomendação da triagem). Mantém os testes determinísticos (ADR 0003). Alternativa descartada: testar contra a rede real.
- A história desde 2012 fica para a #25; aqui o job olha uma janela recente (recomendação da triagem). Alternativa descartada: buscar a série inteira a cada execução.
- Janela de 12 competências e busca só do que falta. O job roda nos dias 3 e 6 e normalmente busca um mês só, sem martelar a Anbima, mas uma pausa de até um ano se recupera sozinha. Alternativa descartada: recalcular sempre os 12 meses, com até 13 fechamentos da Anbima por execução.
- O cálculo dos retornos mora em `packages/core`, e não em `packages/market-data/src/series.ts` como diz o mapa de `visao-geral.md`. A regra do projeto põe todo cálculo financeiro no núcleo puro; os clientes só devolvem níveis validados. Alternativa descartada: seguir o mapa antigo. O mapa é atualizado.
- Uma base comum `MarketDataError` com os mesmos `kind` do SGS, para o frescor tratar as três fontes com uma regra só. Alternativa descartada: um `instanceof` por classe em `freshnessErrorCode`.
- Fechamento da Anbima sem calendário de feriados: pula fim de semana e recua até 10 dias, como manda `fontes-de-dados.md`. Alternativa descartada: um calendário de feriados da B3, mais código para o mesmo resultado.
- `value` em `double precision` e retorno em fração, como já define o modelo de dados. Retorno não é dinheiro, então a ADR 0007 não se aplica. Alternativa descartada: `numeric`, que o núcleo leria como texto sem ganho.
- `CHECK` no formato de `competence` e lista de classes só no código, como em `source_freshness`, para que uma metodologia v2 não exija migração. Alternativa descartada: `CHECK` com a lista de classes.

**Fontes da documentação:**
- drizzle-orm 0.45.4: Context7 `/drizzle-team/drizzle-orm-docs` (`primaryKey` composta e `check` no terceiro argumento de `pgTable`); versão não confirmada (doc geral). `onConflictDoUpdate` e `doublePrecision` como na SPEC-20.
- drizzle-kit 0.31.11: flag `--name`, conferida na SPEC-20.
- zod 4.6.7: como em `sgs.ts` (`z.array`, `z.object`, `safeParse`).
- next 16.4.6: route handler `POST` como em `jobs/selic` (SPEC-21, doc local).
- Formatos da Anbima e do Yahoo: `docs/arquitetura/fontes-de-dados.md`; os detalhes do CSV e do JSON não foram verificados (não há contrato público). A gravação das fixtures os confirma.
- `TextDecoder("latin1")` e `Intl.DateTimeFormat` do Node 26: não verificada (API estável do runtime).
- gh 2.105.0: nenhum comando do `gh` no desenho técnico.

**ADR:** nenhum.

## Testes
- `packages/core/test/market-returns.test.ts`: CA3 a CA5.
- `packages/market-data/test/anbima.test.ts`, `yahoo.test.ts`, `bcb-monthly.test.ts`: CA9 a CA11, com `fetch` falso e `sleep` instantâneo; `sgs.test.ts` sem mudança.
- `apps/web/src/db/schema.test.ts`: CA1.
- `apps/web/src/server/market-data/monthly-series-job.test.ts`: CA2, CA6 a CA8 e CA12 a CA16 no banco `ankyra_test`, limpando `monthly_returns` e `source_freshness` antes de cada caso, com um `fetch` falso que responde pela URL (e, na Anbima, pelo `Dt_Ref` do corpo) com as fixtures gravadas, relógio fixo e `log` que guarda as linhas. O CA2 lê `packages/core/test/fixtures/dados_v1.csv` só para leitura, sem alterá-lo.
- `apps/web/src/server/market-data/freshness.test.ts`: CA19.
- `apps/web/src/app/api/jobs/series-mensais/route.test.ts`: CA17, CA18 e o mapeamento 200/502/500.
- Comandos: `make db-up`, `make test`, `make lint`. Sem tela, então sem `make e2e`.

## Passos de produção
- Aplicar a migração `0003_monthly_returns` no banco de produção (a do deploy, como as demais).
- Até o item 43, o job em produção só roda se o usuário o disparar (`JOBS_SECRET` já existe desde a #21).

## Riscos e dúvidas
- **Paridade:** se algum mês do CA2 passar da tolerância, a implementação não altera `dados_v1.csv`, não afrouxa a tolerância nem muda a regra de cálculo para "acertar". Ela para e reporta na issue o mês, a classe e a diferença. O ponto mais provável é `GLOBAL`, porque o `adjclose` do Yahoo é recalculado a cada dividendo.
- **Formato da Anbima:** o `Dt_Ref_Ver` e a posição do nome do índice no CSV vêm de `fontes-de-dados.md` sem contrato. Se a gravação mostrar outro formato, a implementação para e pergunta na issue antes de mudar o desenho, e depois atualiza `fontes-de-dados.md`.
- **Yahoo** pode exigir cookie ou bloquear o acesso sem aviso; nesse caso a fonte `yahoo` fica com erro no frescor e as outras seguem (CA13 cobre o mecanismo).
- Gravar as fixtures exige acesso de rede às três fontes uma vez, na máquina de quem implementa (como a #20 fez com o SGS).
- A #22 e a #23 estão em andamento e também mexem em `apps/web/drizzle/` e `schema.ts`: o número da migração pode precisar ser regerado no rebase.

## Histórico
- 2026-11-22: criação.
- 2026-11-22: aprovada pelo usuário (label `spec-aprovada`).
