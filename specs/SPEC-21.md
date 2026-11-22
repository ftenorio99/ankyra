# SPEC-21: adiciona o job diário da Selic, o frescor e a rota de saúde

**Issue:** #21 · **PRD:** F6, RF-63 (item 12 do fatiamento; story `docs/stories/3.2.job-selic-frescor-e-saude.story.md`, criada com esta spec) · **Classe:** implementacao-complexa · **Tamanho:** M
**Status:** aprovada · **Atualizada em:** 2026-11-22

## Contexto
A F6 (RF-63) pede a Selic atualizada uma vez por dia, sem intervenção. A #20 entregou o cliente SGS, a tabela `selic_target` e a carga `loadSelicTarget`, mas nada a dispara. Esta issue cria a rota do job diário, registra o frescor de cada fonte (último sucesso, última tentativa, até quando a série cobre e se houve erro) e estende `GET /api/saude` para mostrar esse frescor. O frescor é o que torna verificável o bloqueio "juros desatualizados" (RN-23). O agendamento no servidor fica no item 43 do fatiamento, e o aviso de mudança da Selic na tela, no item 44.

## Objetivo
`POST /api/jobs/selic`, autenticado por `JOBS_SECRET`, atualiza `selic_target`, grava o frescor da fonte `selic` em `source_freshness` e diz se a Selic mudou. `GET /api/saude` mostra o frescor de cada fonte sem dado pessoal nem texto de erro interno.

## Comportamento esperado

### `POST /api/jobs/selic`
Os passos rodam nesta ordem. A rota não lê sessão: ela já é pública no `proxy.ts` (`/api/jobs`) e se protege sozinha.

1. **Segredo configurado.** `JOBS_SECRET` é lido do ambiente a cada requisição. Ausente, vazio ou com menos de 32 caracteres conta como "não configurado": a rota responde **503** `{ "erro": { "codigo": "jobs-nao-configurados", "mensagem": "Os jobs não estão configurados neste servidor." } }`, sem tocar no banco nem na rede.
2. **Autorização.** O cabeçalho precisa ser exatamente `Authorization: Bearer <JOBS_SECRET>`. Sem o cabeçalho, com outro esquema (`Basic …`), sem o prefixo `Bearer ` ou com valor diferente: **401** `{ "erro": { "codigo": "nao-autorizado", "mensagem": "Acesso negado." } }`, sem tocar no banco nem na rede. A comparação é em tempo constante: os dois valores passam por SHA-256 e os resumos são comparados com `crypto.timingSafeEqual`, de modo que tamanhos diferentes não encurtam a comparação. Nem o segredo nem o cabeçalho recebido aparecem em log ou resposta.
3. **Data de hoje.** `today` é a data civil (`AAAA-MM-DD`) do instante atual em `America/Sao_Paulo`. Ex.: `2026-11-23T02:30:00Z` → `2026-11-22`; `2026-11-23T03:00:00Z` → `2026-11-23`.
4. **Último ponto antes da carga.** Lê o ponto de maior `date` em `selic_target` (`previous`, ou `null` se a tabela estiver vazia).
5. **Carga.** Chama `loadSelicTarget({ db, today })` da #20, que busca de 2010-01-01 até `today` e faz o upsert numa transação.
6. **Sucesso da carga.** Calcula `coversUntil` = maior `date` em `selic_target` depois da carga (ou `null` se a tabela continuar vazia) e grava a linha `selic` de `source_freshness` com `last_success_at` = `last_attempt_at` = agora, `covers_until` = `coversUntil` e `error` = `null`. Responde **200**:
   ```json
   { "fonte": "selic", "pontos": 6247, "cobreAte": "2026-11-21", "cargaInicial": false,
     "mudanca": { "data": "2026-11-06", "valorAnterior": "15.00", "valorNovo": "14.75" } }
   ```
   - `pontos`: o `points` devolvido por `loadSelicTarget`. `cobreAte`: `coversUntil`.
   - `cargaInicial`: `true` quando `previous` era `null`.
   - `mudanca` (RN-21): entre os pontos carregados com `date` **estritamente posterior** a `previous.date`, o primeiro, em ordem de data, cujo `value` é diferente de `previous.value` (comparação do texto normalizado com duas casas, como o banco devolve). `data` é a data desse ponto, `valorAnterior` é `previous.value` e `valorNovo` é o valor dele. Sem ponto posterior, ou com todos iguais, `mudanca` é `null`. Com `cargaInicial: true`, `mudanca` é sempre `null`. Revisão de valor numa data igual ou anterior a `previous.date` não conta como mudança.
7. **Falha da fonte** (`loadSelicTarget` lança `SgsError`). Nada é gravado em `selic_target` (a #20 garante). Grava na linha `selic` só `last_attempt_at` = agora e `error` = o código curto do erro (tabela abaixo), mantendo `last_success_at` e `covers_until` como estavam. Responde **502** `{ "erro": { "codigo": "fonte-indisponivel", "mensagem": "Não foi possível atualizar a Selic agora. O último dado continua valendo." } }`.
8. **Falha inesperada** (qualquer outro erro, inclusive do banco nos passos 4 a 6). Tenta gravar `last_attempt_at` e `error = "unexpected"` como no passo 7; se essa gravação também falhar, segue sem ela. Responde **500** `{ "erro": { "codigo": "erro-interno", "mensagem": "Erro interno ao atualizar a Selic." } }`. O log registra só o nome da classe do erro, sem mensagem nem pilha que possam conter dados.

| Erro | `error` gravado |
|---|---|
| `SgsError` `http` com status | `http <status>` (ex.: `http 503`) |
| `SgsError` `network` / `timeout` / `schema` | `network` / `timeout` / `schema` |
| outro erro | `unexpected` |

O texto gravado em `error` vem só dessa tabela: nunca a mensagem do erro, o corpo da resposta ou valores da série.

**Idempotência.** Rodar o job duas vezes seguidas com as mesmas respostas do SGS deixa `selic_target` com as mesmas linhas e valores, mantém `covers_until` e `error`, muda só `last_success_at` e `last_attempt_at`, e a segunda resposta traz `cargaInicial: false` e `mudanca: null`. Duas execuções simultâneas não duplicam linhas (o upsert da #20 e o upsert da linha de frescor são por chave primária).

**Outros métodos.** `GET` e os demais métodos em `/api/jobs/selic` respondem 405 (comportamento padrão do Next para método não exportado).

### `GET /api/saude`
Sem autenticação, como hoje. A rota é dinâmica (lê o banco a cada requisição; nada é pré-renderizado no build).

- **Banco disponível:** responde **200** com `ok: true` e `fontes`, uma entrada por fonte do modelo de dados, sempre nesta ordem e sempre todas: `selic`, `cdi`, `ptax`, `focus`, `anbima`, `yahoo`.
  ```json
  { "ok": true,
    "fontes": [
      { "fonte": "selic", "ultimoSucessoEm": "2026-11-21T23:00:04.120Z", "ultimaTentativaEm": "2026-11-22T23:00:03.900Z",
        "cobreAte": "2026-11-21", "comErro": true },
      { "fonte": "cdi", "ultimoSucessoEm": null, "ultimaTentativaEm": null, "cobreAte": null, "comErro": false }
    ] }
  ```
  - Timestamps em ISO 8601 UTC (`Date.toISOString()`); `cobreAte` em `AAAA-MM-DD`.
  - `comErro` é `true` quando `error` não é nulo. O texto de `error` nunca sai na resposta.
  - Fonte sem linha em `source_freshness` aparece com os três campos `null` e `comErro: false` ("nunca atualizada").
  - Linha de fonte fora da lista (não deveria existir) é ignorada.
  - Dado desatualizado ou com erro **não** muda o status: continua 200.
- **Banco indisponível** (a leitura de `source_freshness` falha): responde **503** `{ "ok": false, "erro": { "codigo": "banco-indisponivel", "mensagem": "O banco de dados não está respondendo." } }`. O log registra só o nome da classe do erro.
- A resposta leva `Cache-Control: no-store`.

### Documentação de operação
`docs/operations/ambiente-local.md` ganha a seção "Jobs de dados": como gerar o `JOBS_SECRET` (`openssl rand -base64 32`), como disparar o job em dev (`curl -X POST -H "Authorization: Bearer $JOBS_SECRET" http://localhost:3000/api/jobs/selic`), o que significam 200/401/502/503, como ler o frescor em `/api/saude`, e a frequência prevista (diária, 20h em `America/Sao_Paulo`, `visao-geral.md`) com um exemplo de linha de `crontab` do host. A linha `npm run dados:atualizar` da tabela de comandos continua marcada como futura. O agendamento real no servidor é do item 43.

## Critérios de aceite
| ID | Critério | Verificação |
|---|---|---|
| CA1 | A migração versionada cria `source_freshness` com `source` (`text`, PK), `last_success_at` e `last_attempt_at` (`timestamptz`, nulos), `covers_until` (`date`, nulo) e `error` (`text`, nulo) | integração: caso novo em `apps/web/src/db/schema.test.ts` consultando `information_schema` |
| CA2 | Com `JOBS_SECRET` ausente, vazio ou com 31 caracteres, o job responde 503 `jobs-nao-configurados` e não chama o `fetch` nem grava nada em `source_freshness` | integração, um caso por situação |
| CA3 | Com o segredo configurado: sem cabeçalho, com `Basic <segredo>`, com `Bearer` sem valor, com `Bearer <segredo>x` e com `Bearer <outro segredo do mesmo tamanho>` o job responde 401 `nao-autorizado`, sem chamar o `fetch` nem gravar nada | integração, um caso por situação |
| CA4 | `isAuthorizedJobRequest` compara por SHA-256 e `crypto.timingSafeEqual`: aceita só `Bearer <segredo>` exato e devolve `false` (sem lançar) para valores de tamanho diferente | unitário |
| CA5 | `civilDateInSaoPaulo` devolve `2026-11-22` para `2026-11-23T02:30:00Z` e `2026-11-23` para `2026-11-23T03:00:00Z` (limite da meia-noite local) | unitário |
| CA6 | Com a tabela vazia e `fetch` injetado com as respostas gravadas da #20, o job responde 200 com `cargaInicial: true`, `mudanca: null`, `pontos` igual ao número de pontos das respostas e `cobreAte` igual à última data; `selic_target` fica com esses pontos e a linha `selic` tem `last_success_at` = `last_attempt_at` = instante do relógio injetado, `covers_until` = última data e `error` nulo | integração |
| CA7 | O `fetch` recebe `dataFinal` igual à data civil de `America/Sao_Paulo` do relógio injetado (com o relógio em `2026-11-23T02:30:00Z`, a última janela termina em `22/11/2026`) | integração |
| CA8 | Rodar o job duas vezes com as mesmas respostas: mesmo número de linhas e valores em `selic_target`, mesmo `covers_until`, `error` nulo, `last_success_at` e `last_attempt_at` iguais ao segundo instante, e a segunda resposta com `cargaInicial: false` e `mudanca: null` | integração |
| CA9 | RN-21: com `previous` = (`2026-11-05`, `15.00`) gravado e respostas com `2026-11-05` `15.00`, `2026-11-06` `14.75`, `2026-11-07` `14.75`, a resposta traz `mudanca` = `{ data: "2026-11-06", valorAnterior: "15.00", valorNovo: "14.75" }`; o teste cita `RN-21` no nome | integração |
| CA10 | RN-21, bordas: (a) pontos posteriores todos com o mesmo valor → `mudanca: null`; (b) nenhum ponto posterior a `previous.date` → `mudanca: null`; (c) o SGS revisa o valor de uma data anterior a `previous.date` e não há ponto posterior diferente → `mudanca: null` (a revisão é gravada pelo upsert); (d) `15` no SGS contra `15.00` gravado não é mudança | integração, um caso por borda |
| CA11 | Com o `fetch` falhando (três 503), o job responde 502 `fonte-indisponivel`; `selic_target` fica como estava; a linha `selic` mantém `last_success_at` e `covers_until` anteriores, tem `last_attempt_at` = instante novo e `error` = `http 503`. Repetir com falha de rede e com corpo fora do esquema grava `network` e `schema` | integração |
| CA12 | Uma falha seguida de um sucesso limpa `error` (volta a nulo) e atualiza `last_success_at` e `covers_until` | integração |
| CA13 | Uma falha que não é `SgsError` (o `loadSelicTarget` injetado lança `Error("detalhe-marcador")`) dá 500 `erro-interno`, grava `error = "unexpected"`, e nem a resposta nem as linhas de `log` contêm `detalhe-marcador` | integração, com `log` injetado |
| CA14 | Nenhuma resposta, linha de `log` nem valor gravado em `error` contém o segredo, o cabeçalho `Authorization` recebido ou valores da série (o teste usa marcadores e confere que não aparecem) | integração |
| CA15 | `GET /api/saude` com `source_freshness` vazia responde 200 com `ok: true` e as seis fontes na ordem `selic`, `cdi`, `ptax`, `focus`, `anbima`, `yahoo`, todas com os campos `null` e `comErro: false`, e cabeçalho `Cache-Control: no-store` | integração |
| CA16 | `GET /api/saude` com a linha `selic` com erro gravado responde 200, `selic` com os timestamps em ISO UTC, `cobreAte` em `AAAA-MM-DD` e `comErro: true`, e o texto do erro não aparece no corpo; uma linha de fonte desconhecida (`teste`) não aparece | integração |
| CA17 | `GET /api/saude` com a leitura do banco falhando (leitor injetado que lança) responde 503 `{ ok: false, erro: { codigo: "banco-indisponivel", … } }` | unitário, com leitor injetado |
| CA18 | `GET /api/saude` é dinâmica: `npm run build -w @ankyra/web` termina sem consultar o banco e sem marcar `/api/saude` como estática (`○`) na saída do build | manual — rodar o build sem Postgres no ar e conferir a saída; registrar na story |
| CA19 | `docs/operations/ambiente-local.md` tem a seção "Jobs de dados" descrita em "Documentação de operação", com o `curl`, os status e o exemplo de `crontab` | manual — leitura do arquivo |
| CA20 | Nenhum teste faz chamada real à rede; `make lint` e `make test` verdes; glossário e story 3.2 atualizados com os nomes, o checklist e os arquivos alterados; `docs/arquitetura/modelo-de-dados.md` e `api.md` citam `source_freshness` e o formato novo de `/api/saude` | `make lint`, `make test`; manual — leitura dos documentos |

## Fora de escopo
- Agendamento real no servidor (cron do host em produção, serviço no Compose): item 43 do fatiamento. Aqui só a documentação e o exemplo.
- Aviso de mudança da Selic na tela Sinais e notificação: item 44 (F12). Aqui o job só devolve `mudanca` na resposta; nada é gravado sobre a mudança.
- Ligar o bloqueio `stale-selic` da tela Hoje ao banco (ler `selic_target` e montar a `SelicSeries`): issue que liga o plano ao banco.
- Jobs `focus`, `series-mensais` e `lembrete` e o frescor das outras fontes: #22 e #24 (as linhas aparecem em `/api/saude` como nunca atualizadas).
- Script `npm run dados:atualizar`: fica como item de documentação futura.
- Semente histórica: #25.

## Desenho técnico
**Arquivos e módulos:**
- `apps/web/src/db/schema.ts`: tabela `sourceFreshness`.
- `apps/web/drizzle/0002_source_freshness.sql` e `apps/web/drizzle/meta/*`: gerados por `npm run db:generate -w @ankyra/web -- --name source_freshness`.
- `apps/web/src/server/market-data/freshness.ts` (novo): `DATA_SOURCES`, `DataSource`, `recordSuccess`, `recordFailure`, `readFreshness`, `freshnessErrorCode`.
- `apps/web/src/server/market-data/selic-job.ts` (novo): `runSelicJob` (passos 3 a 8, sem HTTP) e `detectSelicChange` (regra do passo 6).
- `apps/web/src/server/jobs/auth.ts` (novo): `readJobsSecret`, `isAuthorizedJobRequest`.
- `apps/web/src/lib/civil-date.ts` (novo): `civilDateInSaoPaulo`.
- `apps/web/src/app/api/jobs/selic/route.ts` (novo): `POST`, que faz os passos 1 e 2 e chama `runSelicJob`.
- `apps/web/src/app/api/saude/route.ts`: passa a ler o frescor; `route.test.ts` atualizado.
- Testes novos ao lado de cada arquivo (`*.test.ts`) e um caso novo em `apps/web/src/db/schema.test.ts`.
- `docs/operations/ambiente-local.md`, `docs/arquitetura/modelo-de-dados.md` (seção `atualizacoes` → nome em inglês), `docs/arquitetura/api.md` (linha de `/api/saude`), `docs/dominio/glossario.md`, `docs/stories/3.2.job-selic-frescor-e-saude.story.md` (nova, no modelo `_modelo.story.md`).
- `.env.example`: comentário de `JOBS_SECRET` passa a dizer "Gere com: openssl rand -base64 32 (mínimo de 32 caracteres)".
- Sem mudança no `next.config.ts` e no `proxy.ts`.

**Dados:** tabela nova `source_freshness` (`atualizacoes` do modelo de dados):

| Coluna | Tipo | Observação |
|---|---|---|
| `source` | `text`, PK | `selic`, `cdi`, `ptax`, `focus`, `anbima`, `yahoo` (`fonte`) |
| `last_success_at` | `timestamptz`, nulo | `ultimo_sucesso_em` |
| `last_attempt_at` | `timestamptz`, nulo | `ultima_tentativa_em` |
| `covers_until` | `date`, nulo | `cobre_ate`; maior data gravada da série |
| `error` | `text`, nulo | `erro`; só os códigos curtos da tabela do passo 8 |

No Drizzle: `timestamp(…, { withTimezone: true })`, `date(…, { mode: "string" })`. As gravações são `INSERT … ON CONFLICT (source) DO UPDATE` só das colunas de cada caso (a falha não toca `last_success_at` nem `covers_until`). Sem `CHECK` no `source`: a lista vale no código, e as próximas fontes não precisam de migração. Sem dado pessoal. Sem seed.

**Interfaces:**
```ts
// apps/web/src/lib/civil-date.ts
function civilDateInSaoPaulo(instant: Date): string;            // AAAA-MM-DD, via Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" })

// apps/web/src/server/jobs/auth.ts
function readJobsSecret(env?: Record<string, string | undefined>): string | null;  // null se ausente, vazio ou < 32 caracteres
function isAuthorizedJobRequest(authorization: string | null, secret: string): boolean;

// apps/web/src/server/market-data/freshness.ts
const DATA_SOURCES = ["selic", "cdi", "ptax", "focus", "anbima", "yahoo"] as const;
type DataSource = (typeof DATA_SOURCES)[number];
type FreshnessRow = { source: DataSource; lastSuccessAt: Date | null; lastAttemptAt: Date | null; coversUntil: string | null; error: string | null };
function recordSuccess(db: Database, input: { source: DataSource; at: Date; coversUntil: string | null }): Promise<void>;
function recordFailure(db: Database, input: { source: DataSource; at: Date; error: string }): Promise<void>;
function readFreshness(db: Database): Promise<FreshnessRow[]>;   // uma por fonte de DATA_SOURCES, na ordem, com nulos se faltar
function freshnessErrorCode(error: unknown): string;             // tabela do passo 8

// apps/web/src/server/market-data/selic-job.ts
type SelicChange = { date: string; previousValue: string; newValue: string };
type SelicJobResult =
  | { ok: true; points: number; coversUntil: string | null; initialLoad: boolean; change: SelicChange | null }
  | { ok: false; reason: "source" | "unexpected" };
function detectSelicChange(previous: SelicTargetPoint | null, loaded: readonly SelicTargetPoint[]): SelicChange | null;
function runSelicJob(input: {
  db: Database; now: Date;
  load?: typeof loadSelicTarget;                                  // padrão: loadSelicTarget (o teste injeta fetch por aqui)
  log?: (line: string) => void;                                   // padrão: console.warn
} & SgsFetchOptions): Promise<SelicJobResult>;

// apps/web/src/app/api/jobs/selic/route.ts
export async function POST(request: Request): Promise<Response>;

// apps/web/src/app/api/saude/route.ts
export async function GET(): Promise<Response>;
```
`loadSelicTarget` hoje devolve só `{ points, lastDate }`; para `detectSelicChange` o job precisa dos pontos carregados. A implementação estende o retorno para `{ points, lastDate, loaded: SelicTargetPoint[] }` (mudança compatível; os testes da #20 continuam passando). A rota mapeia `SelicJobResult` para os status 200/502/500 e os corpos do "Comportamento esperado". Para os testes de rota, `POST` e `GET` usam funções internas com dependências injetáveis (`handleSelicJob(request, deps)` e `handleHealth(deps)`), e os exports do Next só passam as dependências padrão (`getDb()`, `new Date()`, `process.env`). A `/api/saude` chama `await connection()` antes de ler o banco.

**Nomes em inglês** (entram no glossário na implementação):

| Português | Inglês no código |
|---|---|
| tabela `atualizacoes` (`fonte`, `ultimo_sucesso_em`, `ultima_tentativa_em`, `cobre_ate`, `erro`) | `source_freshness` (`source`, `last_success_at`, `last_attempt_at`, `covers_until`, `error`); `sourceFreshness` no Drizzle |
| fontes de dados | `DATA_SOURCES`, `DataSource` |
| frescor de uma fonte | `FreshnessRow` |
| mudança da Selic detectada pelo job | `SelicChange` (`date`, `previousValue`, `newValue`) |
| job da Selic | `runSelicJob`, `SelicJobResult` |
| data civil em São Paulo | `civilDateInSaoPaulo` |

As chaves JSON das respostas (`fonte`, `cobreAte`, `mudanca`, `ultimoSucessoEm` etc.) ficam em português, como os demais contratos de `docs/arquitetura/api.md`.

**Decisões:**
- Frescor numa tabela com uma linha por fonte, colunas do modelo de dados com nomes em inglês (`source_freshness`) (recomendação da triagem) — o modelo de dados já a define e a regra de idioma pede inglês. Alternativa descartada: manter `atualizacoes` em português.
- Em sucesso grava sucesso, tentativa, `covers_until` e limpa o erro; em falha grava só tentativa e erro e responde erro (recomendação da triagem) — o dado antigo continua valendo e `covers_until` continua dizendo até onde a série cobre. Alternativa descartada: apagar o último sucesso na falha. Ajuste desta spec: `covers_until` é a maior data da tabela depois da carga, não a do último ponto buscado, para não voltar a `null` quando o SGS devolve zero pontos.
- RN-21: o job compara o último ponto gravado antes da carga com os pontos novos e devolve `mudanca` no corpo (recomendação da triagem) — `visao-geral.md` diz que o job "detecta mudança". Alternativa descartada: gravar a mudança numa tabela agora, que antecipa o item 44.
- Autenticação por `Authorization: Bearer $JOBS_SECRET`, 401 sem ele ou com valor errado, 503 sem segredo configurado, no formato de erro de `api.md`; idempotente (recomendação da triagem). Alternativa descartada: aceitar o segredo em query string, que vaza em logs de acesso.
- Segredo com menos de 32 caracteres conta como não configurado — o mesmo mínimo do `BETTER_AUTH_SECRET` em `env.ts`, e um segredo curto numa rota pública é fácil de adivinhar. Alternativa descartada: aceitar qualquer valor não vazio.
- Comparação por SHA-256 + `timingSafeEqual` — `timingSafeEqual` exige buffers do mesmo tamanho, e o resumo resolve isso sem vazar o tamanho do segredo. Alternativa descartada: comparar `===`, que não é em tempo constante.
- `JOBS_SECRET` fora do `envSchema` de `readEnv` — se entrasse como obrigatório, o app inteiro deixaria de subir sem ele. Alternativa descartada: torná-lo obrigatório no `readEnv`.
- `GET /api/saude` mantém `ok: true`, acrescenta `fontes` com indicador de erro sem o texto, responde 200 com dado velho e mostra fonte sem registro como nunca atualizada (recomendação da triagem). Alternativa descartada: 503 com dado desatualizado, que derrubaria o healthcheck por um problema de dados.
- Banco fora do ar dá 503 em `/api/saude` — sem banco o app não funciona, e é isso que um healthcheck deve acusar; continua separado de dado velho. Alternativa descartada: 200 com `fontes: null`, que esconderia a queda do banco.
- `fontes` lista sempre as seis fontes do modelo de dados — o cliente da saúde não precisa saber quais já têm job. Alternativa descartada: listar só as linhas existentes, que esconderia a fonte que nunca rodou.
- Agendamento: sem agendador no `docker-compose`; frequência e exemplo de `crontab` documentados em `docs/operations/` (recomendação da triagem); `npm run dados:atualizar` fica fora, como item de documentação. O agendamento real no servidor é o item 43. Alternativa descartada: um serviço de cron no Compose agora, que é escopo do item 43.
- Sem `transpilePackages` — a doc local do Next 16.4.6 diz que, no App Router, pacotes de workspace são transpilados automaticamente (Turbopack e webpack). Alternativa descartada: acrescentá-lo como a SPEC-20 previa, sem necessidade.
- `runSelicJob` sem HTTP e a rota fina — os testes do job rodam contra o banco de teste com `fetch` e relógio injetados, sem montar o servidor Next. Alternativa descartada: testar só pela rota, o que exigiria injetar dependências pelo ambiente.

**Fontes da documentação:**
- next 16.4.6 — doc local: `node_modules/next/dist/docs/01-app/03-api-reference/05-config/01-next-config-js/transpilePackages.md` (workspaces transpilados no App Router), `…/03-file-conventions/route.md` (`GET` dinâmico por padrão desde a 15; método não exportado), `…/04-functions/connection.md`.
- drizzle-orm 0.45.4 — doc local, como na SPEC-20 (`onConflictDoUpdate`, `timestamp` com `withTimezone`, `date` modo `string`).
- drizzle-kit 0.31.11 — flag `--name`, conferida na SPEC-20.
- Node 26 `crypto.timingSafeEqual` e `Intl.DateTimeFormat` com `timeZone` — não verificada (API estável do runtime).
- gh 2.105.0 — nenhum comando do `gh` no desenho técnico.

**ADR:** nenhum.

## Testes
- `apps/web/src/db/schema.test.ts`: CA1.
- `apps/web/src/lib/civil-date.test.ts`: CA5.
- `apps/web/src/server/jobs/auth.test.ts`: CA4 e a parte de `readJobsSecret` de CA2.
- `apps/web/src/server/market-data/selic-job.test.ts`: CA6 a CA14 no banco `ankyra_test`, limpando `selic_target` e `source_freshness` antes de cada caso, com `fetch` falso (respostas gravadas de `packages/market-data/test/fixtures/` e respostas montadas no teste para RN-21), `sleep` instantâneo, relógio fixo e `log` que guarda as linhas. Os nomes dos testes de CA9 e CA10 citam `RN-21`.
- `apps/web/src/app/api/jobs/selic/route.test.ts`: CA2, CA3 e o mapeamento de status (200, 502, 500) por `handleSelicJob` com dependências injetadas.
- `apps/web/src/app/api/saude/route.test.ts`: CA15 a CA17 por `handleHealth`.
- CA18 e CA19: manual, com o resultado registrado na story.
- Comandos: `make db-up`, `make test`, `make lint`. Sem tela, então sem `make e2e`.

## Passos de produção
- Aplicar a migração `0002_source_freshness` no banco de produção (a do deploy, como as demais).
- Definir `JOBS_SECRET` (32 caracteres ou mais) nos secrets do deploy. Até o item 43, o job em produção só roda se o usuário o disparar.

## Riscos e dúvidas
- A carga diária busca a série inteira desde 2010 (duas chamadas ao SGS e cerca de 6.200 upserts). É o desenho da #20 e cobre revisões do Banco Central; se ficar lento, uma issue futura pode buscar só os últimos dias.
- Uma conexão ao Postgres que trava (em vez de recusar) pode deixar `/api/saude` lenta até o tempo limite do `pg`; o healthcheck do Compose de produção (item 42) deve ter `timeout` próprio.
- `docs/dominio/glossario.md` tem um bloco repetido antes da seção da SPEC-20; a implementação acrescenta a seção nova sem repetir mais nada (a limpeza fica para a issue de padronização).

## Histórico
- 2026-11-22: criação.
- 2026-11-22: aprovada (label `spec-aprovada`).
