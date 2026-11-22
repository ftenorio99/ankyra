# SPEC-22: adiciona as expectativas da Selic do Focus

**Issue:** #22 · **PRD:** F8, RF-34, RN-20 (item 13 do fatiamento; story `docs/stories/3.3.focus-selic.story.md`, criada com esta spec) · **Classe:** implementacao-complexa · **Tamanho:** M
**Status:** aprovada · **Atualizada em:** 2026-11-22

## Contexto
A F8 (RF-34) pede as expectativas do Focus para a próxima reunião do Copom e para cerca de 12 meses, só como contexto (RN-20). A #21 entregou o molde dos jobs de dados (`POST /api/jobs/selic`, `JOBS_SECRET`, `source_freshness`, `/api/saude`). Esta issue cria o cliente do Olinda (BCB), a tabela `focus_selic` e o job `POST /api/jobs/focus`, e deixa pronta a leitura da "próxima reunião" e da "oitava à frente". A exibição na tela Sinais é o item 28 do fatiamento e não entra aqui.

## Objetivo
`POST /api/jobs/focus`, autenticado por `JOBS_SECRET`, grava em `focus_selic` todas as reuniões da pesquisa Focus mais recente, registra o frescor da fonte `focus`, e `readFocusSelicOutlook` devolve a próxima reunião e a oitava à frente dessa pesquisa.

## Comportamento esperado

### Cliente do Olinda (`fetchFocusSelic`)
1. **Requisição.** `GET https://olinda.bcb.gov.br/olinda/servico/Expectativas/versao/v1/odata/ExpectativasMercadoSelic` com os parâmetros de `docs/arquitetura/fontes-de-dados.md`: `$filter=baseCalculo eq 0`, `$orderby=Data desc`, `$top=40`, `$format=json`, `$select=Data,Reuniao,Mediana` (codificados na URL com `URLSearchParams`), cabeçalhos `User-Agent: BROWSER_USER_AGENT` e `Accept: application/json`.
2. **Tentativas.** Mesma política do cliente SGS: até 3 tentativas, esperas de 1 s e 2 s entre elas, tempo limite de 30 s por tentativa. 5xx, falha de rede e tempo esgotado tentam de novo; qualquer outro status diferente de 200 (inclusive 404) falha na hora como `http <status>`; erro de esquema falha na hora, sem nova tentativa.
3. **Esquema.** O corpo inteiro é validado com Zod: objeto com `value`, lista de `{ Data, Reuniao, Mediana }` (campos extras são ignorados).
   - `Data`: texto `AAAA-MM-DD` com data de calendário que existe.
   - `Reuniao`: texto no formato `R<n>/<aaaa>`, com `n` de 1 a 8 e ano de quatro dígitos (`R8/2026`). `R0/2026`, `R9/2026`, `r1/2027`, `R1/27` e texto vazio são recusados.
   - `Mediana`: número JSON finito, de 0 a 9999,9999, com no máximo quatro casas decimais (`Number(x.toFixed(4)) === x`). Vira texto com exatamente quatro casas por `toFixed(4)` (`13.75` → `"13.7500"`). Número negativo, texto (`"13.75"`) ou cinco casas são recusados.
   - `value` vazio é erro de esquema (`detalhe=value: empty`).
4. **Pesquisa mais recente.** Das linhas válidas, ficam só as de maior `Data`. Se essa pesquisa repetir uma `Reuniao`, é erro de esquema (`detalhe=<índice>.Reuniao: duplicate`). As linhas de pesquisas anteriores na mesma página são descartadas.
5. **Erros e log.** Toda falha lança `OlindaError` com `kind` `http` (com `status`), `network`, `timeout` ou `schema` (com `detail`). A mensagem do erro e as linhas de log têm só o recurso, a tentativa, o tipo, o status e o detalhe (caminho e código do Zod), no formato `olinda recurso=ExpectativasMercadoSelic tentativa=<n> tipo=<kind> [status=<s>] [detalhe=<d>]`. Nunca o corpo da resposta nem medianas.

### Ordem das reuniões e leitura
- `parseMeeting("R8/2026")` → `{ number: 8, year: 2026 }`; formato inválido lança `RangeError`.
- `compareMeetings` ordena por ano e depois por número: `R8/2026` < `R1/2027` < `R2/2027`.
- `pickFocusOutlook(rows)` ordena as reuniões de uma pesquisa e devolve `next` (a primeira) e `eighthAhead` (a oitava, posição 8 contando a próxima como 1). Com exatamente 8 reuniões, a oitava é a última. Com menos de 8, `eighthAhead` é `null`. Lista vazia → `null`. Não cruza com o calendário do Copom: a próxima é a primeira reunião listada na pesquisa.
- `readFocusSelicOutlook(db)` lê as linhas da maior `survey_date` de `focus_selic` e aplica `pickFocusOutlook`. Tabela vazia → `null`.

### Carga (`loadFocusSelic`)
Numa transação só: upsert de cada reunião da pesquisa por (`survey_date`, `meeting`), atualizando `median`, e remoção das linhas da **mesma** `survey_date` cuja reunião não veio na resposta. Linhas de outras datas de pesquisa não são tocadas: o histórico das pesquisas anteriores fica na tabela. Se a busca falhar, nada é gravado.

### `POST /api/jobs/focus`
Passos 1 e 2 idênticos aos de `POST /api/jobs/selic` (SPEC-21): 503 `jobs-nao-configurados` sem segredo de 32 caracteres ou mais e 401 `nao-autorizado` sem `Authorization: Bearer <JOBS_SECRET>` exato, os dois sem tocar no banco nem na rede. Depois:

3. **Carga.** Chama `loadFocusSelic({ db })`.
4. **Sucesso.** `coversUntil` = maior `survey_date` de `focus_selic` depois da carga. Grava a linha `focus` de `source_freshness` com `recordSuccess` (`last_success_at` = `last_attempt_at` = agora, `covers_until` = `coversUntil`, `error` = `null`). Lê `readFocusSelicOutlook` e responde **200**:
   ```json
   { "fonte": "focus", "dataPesquisa": "2026-11-13", "reunioes": 16, "cobreAte": "2026-11-13",
     "proximaReuniao": { "reuniao": "R8/2026", "mediana": "13.7500" },
     "oitavaReuniao": { "reuniao": "R7/2027", "mediana": "13.0000" } }
   ```
   - `dataPesquisa` e `reunioes`: a pesquisa recebida nesta execução e o número de reuniões dela.
   - `cobreAte`, `proximaReuniao` e `oitavaReuniao`: a pesquisa mais recente **da tabela** depois da carga (normalmente a mesma; difere se o Olinda devolver uma pesquisa mais antiga que a já gravada). `oitavaReuniao` é `null` quando a pesquisa tem menos de 8 reuniões.
5. **Falha da fonte** (`OlindaError`). Nada é gravado em `focus_selic`. `recordFailure` grava só `last_attempt_at` e `error` (`http <status>`, `network`, `timeout` ou `schema`), mantendo `last_success_at` e `covers_until`. Responde **502** `{ "erro": { "codigo": "fonte-indisponivel", "mensagem": "Não foi possível atualizar o Focus agora. O último dado continua valendo." } }`.
6. **Falha inesperada** (qualquer outro erro, inclusive do banco). Tenta gravar `error = "unexpected"` como no passo 5; se essa gravação falhar, segue sem ela. Responde **500** `{ "erro": { "codigo": "erro-interno", "mensagem": "Erro interno ao atualizar o Focus." } }`. O log leva só o código e o nome da classe do erro.

**Idempotência.** Duas execuções com a mesma resposta do Olinda deixam `focus_selic` com as mesmas linhas e valores e as duas respostas iguais; em `source_freshness` mudam só `last_success_at` e `last_attempt_at`.

**RN-20.** O job grava só em `focus_selic` e na linha `focus` de `source_freshness`. Nada do Focus é lido por `packages/core`, pelo plano, pelos pesos ou pelo estado do sinal.

**Saúde.** `GET /api/saude` não muda: a linha `focus` já aparece e passa a ter dados depois do primeiro job.

### Documentação de operação
A seção "Jobs de dados" de `docs/operations/ambiente-local.md` passa a citar os dois jobs: o `curl` de `/api/jobs/focus`, o que significam 200/401/502/503 para ele, a frequência prevista (semanal, segunda às 10h em `America/Sao_Paulo`, `visao-geral.md`) e a linha de `crontab` `0 10 * * 1 curl -fsS -X POST -H "Authorization: Bearer $(cat ~/.ankyra-jobs-secret)" http://localhost:3000/api/jobs/focus > /dev/null`.

## Critérios de aceite
| ID | Critério | Verificação |
|---|---|---|
| CA1 | A migração versionada cria `focus_selic` com `survey_date` (`date`, não nulo), `meeting` (`text`, não nulo), `median` (`numeric(8,4)`, não nulo) e chave primária composta (`survey_date`, `meeting`) | integração: caso novo em `apps/web/src/db/schema.test.ts` consultando `information_schema` |
| CA2 | `parseMeeting` aceita `R1/2027` e `R8/2026` e lança `RangeError` para `R0/2026`, `R9/2026`, `r1/2027`, `R1/27` e `""`; `compareMeetings` ordena `[R2/2027, R8/2026, R1/2027]` como `[R8/2026, R1/2027, R2/2027]` | unitário |
| CA3 | Com `fetch` falso devolvendo a resposta gravada do Olinda, `fetchFocusSelic` chama a URL com os cinco parâmetros do passo 1 e devolve só as reuniões da maior `Data`, com `median` em texto de quatro casas (`13.75` → `"13.7500"`, `11.125` → `"11.1250"`) | unitário |
| CA4 | Erro de esquema, com `fetch` chamado uma vez só e `OlindaError` `schema`: corpo sem `value`; `value` vazio; `Data` `2026-02-30`; `Reuniao` `R9/2026`; `Mediana` em texto; `Mediana` negativa; `Mediana` com cinco casas; reunião repetida na pesquisa mais recente | unitário, um caso por situação |
| CA5 | Tentativas: `503, 503, 200` → sucesso com esperas de 1000 e 2000 ms; três `503` → `OlindaError` `http` 503 depois de 3 chamadas; `400` e `404` → `http` com o status depois de 1 chamada; três falhas de rede → `network`; tempo esgotado em todas → `timeout` | unitário, com `sleep` falso |
| CA6 | Nenhuma linha de log nem mensagem de `OlindaError` contém medianas nem trechos do corpo (o teste usa uma mediana marcadora numa resposta com erro de esquema e confere que ela não aparece) | unitário, com `log` injetado |
| CA7 | `pickFocusOutlook`: 16 reuniões fora de ordem (de `R8/2026` a `R7/2028`) → `next` `R8/2026` e `eighthAhead` `R7/2027`; exatamente 8 → `eighthAhead` é a última; 7 → `eighthAhead: null`; lista vazia → `null` | unitário, um caso por situação |
| CA8 | Com a tabela vazia e a resposta gravada, o job responde 200 com o corpo do passo 4 (`dataPesquisa`, `reunioes`, `cobreAte`, `proximaReuniao`, `oitavaReuniao`); `focus_selic` fica com as reuniões da pesquisa mais recente; a linha `focus` tem `last_success_at` = `last_attempt_at` = instante do relógio injetado, `covers_until` = data da pesquisa e `error` nulo | integração |
| CA9 | Rodar o job duas vezes com a mesma resposta: mesmas linhas e valores em `focus_selic`, corpos iguais, `covers_until` igual e só `last_success_at` e `last_attempt_at` com o segundo instante | integração |
| CA10 | Com a pesquisa de `2026-11-12` gravada e o Olinda devolvendo a de `2026-11-13`, as duas pesquisas ficam na tabela, `cobreAte` é `2026-11-13` e `proximaReuniao` sai da pesquisa de `2026-11-13` | integração |
| CA11 | Revisão da mesma pesquisa: com a pesquisa de `2026-11-13` gravada e uma nova resposta da mesma data com uma mediana diferente e uma reunião a menos, a mediana é atualizada, a reunião ausente sai da tabela e as linhas de `2026-11-12` ficam intactas | integração |
| CA12 | Pesquisa mais antiga que a gravada: com `2026-11-13` gravada e o Olinda devolvendo `2026-11-12`, as linhas de `2026-11-12` são gravadas, `cobreAte` continua `2026-11-13`, `proximaReuniao` e `oitavaReuniao` saem de `2026-11-13` e `dataPesquisa` é `2026-11-12` | integração |
| CA13 | Falha da fonte: com três `503`, o job responde 502 `fonte-indisponivel`, `focus_selic` fica como estava e a linha `focus` mantém `last_success_at` e `covers_until` anteriores, com `last_attempt_at` novo e `error` = `http 503`; repetir com falha de rede e com corpo fora do esquema grava `network` e `schema` | integração |
| CA14 | Uma falha seguida de um sucesso volta `error` a nulo e atualiza `last_success_at` e `covers_until` | integração |
| CA15 | Uma falha que não é `OlindaError` (`load` injetado lança `Error("detalhe-marcador")`) dá 500 `erro-interno`, grava `error = "unexpected"`, e nem a resposta nem o log contêm `detalhe-marcador` | integração, com `log` injetado |
| CA16 | Rota: sem `JOBS_SECRET`, com ele vazio ou com 31 caracteres → 503 `jobs-nao-configurados`; com o segredo configurado e sem cabeçalho, com `Basic <segredo>`, com `Bearer <segredo>x` ou com outro segredo do mesmo tamanho → 401 `nao-autorizado`; em todos, o `fetch` não é chamado e nada é gravado. Os testes da rota da Selic continuam passando sem mudança | integração por `handleFocusJob`, um caso por situação |
| CA17 | RN-20: depois do job do Focus, `selic_target`, a linha `selic` de `source_freshness` e `preferences` estão idênticas às de antes; o teste cita `RN-20` no nome | integração |
| CA18 | Depois de um job com sucesso, `GET /api/saude` traz a fonte `focus` com `cobreAte` = data da pesquisa e `comErro: false`; depois de uma falha, `comErro: true` sem o texto do erro | integração por `handleHealth` |
| CA19 | Nenhum teste faz chamada real à rede; `make lint` e `make test` verdes; `docs/operations/ambiente-local.md` com o `curl`, os status e o `crontab` do Focus; `docs/arquitetura/modelo-de-dados.md` com `focus_selic` em inglês e `numeric(8,4)`; `docs/arquitetura/fontes-de-dados.md` com o formato da `Mediana`; glossário e story 3.3 atualizados | `make lint`, `make test`; manual — leitura dos documentos |

## Fora de escopo
- Exibir o Focus na tela Sinais e em `GET /api/sinais`: item 28 do fatiamento.
- Calendário do Copom e o cruzamento das reuniões com datas: #23.
- Agendamento real no servidor: item 43. Aqui só a documentação e o exemplo de `crontab`.
- Outras expectativas do Focus (IPCA, câmbio) e o termômetro: item 31.
- Limpeza de pesquisas antigas de `focus_selic`: o volume é pequeno (cerca de 16 linhas por pesquisa gravada).
- Extrair um laço de tentativas comum ao SGS e ao Olinda: o cliente SGS fica como está.

## Desenho técnico
**Arquivos e módulos:**
- `packages/market-data/src/focus.ts` (novo): `OlindaError`, `fetchFocusSelic`, `parseMeeting`, `compareMeetings`, `pickFocusOutlook` e os tipos. `packages/market-data/src/index.ts` passa a exportá-lo.
- `packages/market-data/test/focus.test.ts` (novo) e `packages/market-data/test/fixtures/olinda-focus-selic.json` (novo): resposta real gravada uma vez pela URL do passo 1 durante a implementação, com 40 linhas (a pesquisa mais recente e parte da anterior).
- `apps/web/src/db/schema.ts`: tabela `focusSelic`.
- `apps/web/drizzle/0003_focus_selic.sql` e `apps/web/drizzle/meta/*`: gerados por `npm run db:generate -w @ankyra/web -- --name focus_selic`.
- `apps/web/src/server/market-data/focus-selic.ts` (novo): `loadFocusSelic`, `readFocusSelicOutlook`.
- `apps/web/src/server/market-data/focus-job.ts` (novo): `runFocusJob`.
- `apps/web/src/server/market-data/freshness.ts`: `freshnessErrorCode` passa a tratar `OlindaError` como trata `SgsError` (`http <status>`, `network`, `timeout`, `schema`; `http` sem status → `unexpected`).
- `apps/web/src/app/api/jobs/job-auth.ts` (novo): `rejectJobRequest(request, env): Response | null`, com os passos 1 e 2 que hoje estão em `selic/handler.ts`. `selic/handler.ts` passa a usá-lo, sem mudar respostas.
- `apps/web/src/app/api/jobs/focus/handler.ts` e `route.ts` (novos): `handleFocusJob(request, deps)` e o `POST` que passa as dependências padrão.
- Testes ao lado de cada arquivo novo (`*.test.ts`), caso novo em `apps/web/src/db/schema.test.ts`, casos novos em `freshness.test.ts` e em `apps/web/src/app/api/saude/route.test.ts`.
- Documentos: `docs/operations/ambiente-local.md`, `docs/arquitetura/modelo-de-dados.md`, `docs/arquitetura/fontes-de-dados.md`, `docs/dominio/glossario.md`, `docs/stories/3.3.focus-selic.story.md` (nova, no modelo `_modelo.story.md`).
- Sem mudança em `proxy.ts` (`/api/jobs` já é público), em `/api/saude` (código) e em `packages/core`.

**Dados:** tabela nova `focus_selic`:

| Coluna | Tipo | Observação |
|---|---|---|
| `survey_date` | `date`, não nulo | `data_pesquisa`; a `Data` do Olinda |
| `meeting` | `text`, não nulo | `reuniao`; `R8/2026` |
| `median` | `numeric(8,4)`, não nulo | `mediana`, em % ao ano |
| PK | (`survey_date`, `meeting`) | |

No Drizzle: `date(…, { mode: "string" })`, `numeric(…, { precision: 8, scale: 4 })` e `primaryKey({ columns: [table.surveyDate, table.meeting] })`. A mediana trafega como texto do cliente ao banco, como a Selic. Sem `CHECK` no formato da reunião: a validação fica no cliente. Sem dado pessoal. Sem seed.

**Interfaces:**
```ts
// packages/market-data/src/focus.ts
type OlindaErrorKind = "http" | "network" | "timeout" | "schema";
class OlindaError extends Error { readonly kind: OlindaErrorKind; readonly status?: number; readonly detail?: string }
type FocusSelicRow = { surveyDate: string; meeting: string; median: string };   // median com 4 casas
type FocusSurvey = { surveyDate: string; rows: FocusSelicRow[] };                // só a pesquisa mais recente
type FocusMeetingExpectation = { meeting: string; median: string };
type FocusOutlook = { surveyDate: string; next: FocusMeetingExpectation; eighthAhead: FocusMeetingExpectation | null };
function fetchFocusSelic(options?: SgsFetchOptions): Promise<FocusSurvey>;      // mesmas opções do SGS: fetch, sleep, log, timeoutMs
function parseMeeting(meeting: string): { number: number; year: number };
function compareMeetings(a: string, b: string): number;
function pickFocusOutlook(rows: readonly FocusSelicRow[]): FocusOutlook | null; // rows de uma pesquisa só

// apps/web/src/server/market-data/focus-selic.ts
function loadFocusSelic(input: { db: Database } & SgsFetchOptions): Promise<{ survey: FocusSurvey }>;
function readFocusSelicOutlook(db: Database): Promise<FocusOutlook | null>;

// apps/web/src/server/market-data/focus-job.ts
type FocusJobResult =
  | { ok: true; surveyDate: string; meetings: number; coversUntil: string; outlook: FocusOutlook }
  | { ok: false; reason: "source" | "unexpected" };
function runFocusJob(input: {
  db: Database; now: Date;
  load?: typeof loadFocusSelic;
  log?: (line: string) => void;
} & SgsFetchOptions): Promise<FocusJobResult>;

// apps/web/src/app/api/jobs/job-auth.ts
function rejectJobRequest(request: Request, env: Record<string, string | undefined>): Response | null;

// apps/web/src/app/api/jobs/focus/handler.ts e route.ts
function handleFocusJob(request: Request, deps: FocusJobDeps): Promise<Response>;  // deps como SelicJobDeps, com load?: typeof loadFocusSelic
export async function POST(request: Request): Promise<Response>;
```
A rota mapeia `FocusJobResult` para 200/502/500 com os corpos do "Comportamento esperado". `SgsFetchOptions` é reaproveitado como tipo das opções do cliente do Olinda (os campos são genéricos); o nome não muda nesta issue.

**Nomes em inglês** (entram no glossário na implementação):

| Português | Inglês no código |
|---|---|
| tabela `focus_selic` (`data_pesquisa`, `reuniao`, `mediana`) | `focus_selic` (`survey_date`, `meeting`, `median`); `focusSelic` no Drizzle |
| linha do Focus / pesquisa Focus | `FocusSelicRow` / `FocusSurvey` |
| expectativa de uma reunião | `FocusMeetingExpectation` |
| próxima reunião / oitava à frente | `next` / `eighthAhead` (`FocusOutlook`) |
| erro do Olinda | `OlindaError` |
| busca, carga e leitura do Focus | `fetchFocusSelic`, `loadFocusSelic`, `readFocusSelicOutlook` |
| ordem das reuniões | `parseMeeting`, `compareMeetings`, `pickFocusOutlook` |
| job do Focus | `runFocusJob`, `FocusJobResult`, `handleFocusJob` |

`Data`, `Reuniao`, `Mediana` e `baseCalculo` ficam como estão na URL e no esquema do Olinda, porque são o contrato do provedor. As chaves JSON da resposta (`fonte`, `dataPesquisa`, `reunioes`, `cobreAte`, `proximaReuniao`, `oitavaReuniao`, `reuniao`, `mediana`) ficam em português, como os demais contratos de `docs/arquitetura/api.md`.

**Decisões:**
- Gravar todas as reuniões da pesquisa mais recente, com chave (`survey_date`, `meeting`) e upsert idempotente (recomendação da triagem) — o modelo de dados já define essa chave, e a tela do item 28 pode escolher outras reuniões sem migração. Alternativa descartada: gravar só as duas reuniões usadas pela tela.
- Na mesma transação, apagar as reuniões da mesma `survey_date` que não vieram na resposta — sem isso, uma revisão do Banco Central que tira uma reunião deixaria linha órfã, e a oitava à frente sairia errada. Alternativa descartada: só upsert, que acumula reuniões que a fonte não lista mais.
- "Próxima" e "oitava à frente": ordenar as reuniões da pesquisa mais recente por (ano, número) e tomar a primeira e a oitava (recomendação da triagem) — `fontes-de-dados.md` manda usar essas posições e o Olinda só lista reuniões futuras. Alternativa descartada: cruzar com o calendário do Copom (#23), que criaria dependência nova.
- Rota `POST /api/jobs/focus` com `Authorization: Bearer $JOBS_SECRET`, idempotente, e linha `focus` em `source_freshness` com `covers_until` = data da pesquisa (recomendação da triagem) — `api.md` prevê a rota e a #21 definiu o molde. Alternativa descartada: um job único para todas as fontes. Ajuste desta spec: `covers_until` é a maior `survey_date` da tabela depois da carga, como a Selic usa a maior data gravada, para não recuar se o Olinda devolver uma pesquisa mais antiga.
- Falha da fonte mantém o último sucesso e `covers_until` e grava só a tentativa e o código curto do erro (recomendação da triagem) — RN-23 e o mesmo contrato da Selic. Alternativa descartada: apagar o dado antigo na falha.
- `median` em `numeric(8,4)`, e não `numeric(6,2)` como está no modelo de dados — a resposta real do Olinda traz medianas como `11.1250` e `11.125`, e duas casas perderiam precisão. Oito dígitos com quatro casas mantêm a mesma faixa inteira da Selic. Alternativa descartada: arredondar para duas casas.
- A `Mediana` chega como número JSON e vira texto por `toFixed(4)` depois de conferir que tem no máximo quatro casas — com até quatro casas e menos de 10.000, o `double` volta ao decimal exato. Alternativa descartada: ler o corpo como texto e extrair os números com expressão regular, mais frágil que o esquema Zod.
- Cliente do Olinda com laço de tentativas próprio, na mesma política do SGS, e erro próprio (`OlindaError`) — o laço do SGS está preso à série e à janela do `SgsError`, e mexer nele arrisca os testes da #20. Alternativa descartada: generalizar o cliente SGS agora.
- `$top=40`, como em `fontes-de-dados.md` — uma pesquisa tem cerca de 16 reuniões, então a mais recente vem inteira. Alternativa descartada: buscar só a data mais recente com uma segunda chamada, que dobra as requisições.
- Extrair `rejectJobRequest` para os dois handlers — evita copiar a regra de segredo e autorização, que é sensível. Alternativa descartada: duplicar os passos 1 e 2 em `focus/handler.ts`.

**Fontes da documentação:**
- drizzle-orm 0.45.4 — tipos locais: `node_modules/drizzle-orm/pg-core/primary-keys.d.ts` (`primaryKey({ columns: [...] })`; a forma com argumentos soltos está obsoleta); `numeric` com `precision`/`scale`, `date` modo `string` e `onConflictDoUpdate` como na SPEC-20.
- drizzle-kit 0.31.11 — flag `--name`, conferida na SPEC-20.
- zod 4.6.7 — versão do lockfile; `z.object`, `z.array`, `z.number`, `z.string().regex` e `safeParse` como no cliente SGS (`packages/market-data/src/sgs.ts`); sem doc local.
- API Olinda (Expectativas, `ExpectativasMercadoSelic`) — resposta real consultada em 2026-11-22 pela URL do passo 1: `Data` em `AAAA-MM-DD`, `Reuniao` em `R<n>/<aaaa>`, `Mediana` como número com até quatro casas, a pesquisa de `2026-11-13` com 16 reuniões (`R8/2026` a `R7/2028`).
- Node 26 `Number.prototype.toFixed`, `URLSearchParams`, `AbortSignal.timeout` — não verificada (API estável do runtime).
- gh 2.105.0 — nenhum comando do `gh` no desenho técnico.

**ADR:** nenhum.

## Testes
- `packages/market-data/test/focus.test.ts`: CA2 a CA7, com `fetch`, `sleep` e `log` falsos e a resposta gravada em `test/fixtures/olinda-focus-selic.json`; respostas montadas no teste para os casos de borda.
- `apps/web/src/db/schema.test.ts`: CA1.
- `apps/web/src/server/market-data/focus-job.test.ts`: CA8 a CA15 e CA17, no banco `ankyra_test`, limpando `focus_selic` e a linha `focus` de `source_freshness` antes de cada caso, com relógio fixo. O nome do teste de CA17 cita `RN-20`.
- `apps/web/src/server/market-data/freshness.test.ts`: casos de `freshnessErrorCode` com `OlindaError`.
- `apps/web/src/app/api/jobs/focus/handler.test.ts`: CA16 e o mapeamento 200/502/500 por `handleFocusJob`; `apps/web/src/app/api/jobs/selic/*.test.ts` sem mudança.
- `apps/web/src/app/api/saude/route.test.ts`: CA18.
- CA19: `make db-up`, `make test`, `make lint` e leitura dos documentos, com o resultado registrado na story. Sem tela, então sem `make e2e`.

## Passos de produção
- Aplicar a migração `0003_focus_selic` no banco de produção (a do deploy, como as demais).
- `JOBS_SECRET` já está previsto pela #21; nenhum segredo novo. Até o item 43, o job do Focus em produção só roda se o usuário o disparar.

## Riscos e dúvidas
- Se o Olinda passar a listar a reunião do próprio dia depois de ela acontecer, a "próxima" sairia uma reunião já realizada. O item 28 pode cruzar com o calendário do Copom (#23) ao exibir.
- Se uma pesquisa passar de 40 reuniões, a página viria cortada e a pesquisa ficaria incompleta. Hoje são cerca de 16.
- O modelo de dados diz `numeric(6,2)` para a mediana; a implementação atualiza o documento para `numeric(8,4)` (decisão acima).

## Histórico
- 2026-11-22: criação.
- 2026-11-22: aprovada.
