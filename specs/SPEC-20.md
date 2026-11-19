# SPEC-20: adiciona o cliente SGS e a série da Selic desde 2010

**Issue:** #20 · **PRD:** F6 (item 11 do fatiamento; story `docs/stories/3.1.cliente-sgs-e-selic.story.md`, criada com esta spec) · **Classe:** implementacao-complexa · **Tamanho:** M
**Status:** aprovada · **Atualizada em:** 2026-11-19

## Contexto
A F6 (RF-63) pede a Selic e os demais dados atualizados sem intervenção. A meta Selic (série 432 do SGS do Banco Central) é a única fonte crítica: o sinal dos juros (RN-04) e o bloqueio "juros desatualizados" (RN-23) dependem dela, e o núcleo já a recebe como `SelicSeries` (`packages/core/src/signal.ts`). Esta issue abre o Épico 3: cria o cliente do SGS em `packages/market-data`, que as issues #21 a #25 reaproveitam, a tabela da meta Selic e a função de carga com upsert. O job diário, o frescor e `/api/saude` ficam na #21.

## Objetivo
`packages/market-data` busca qualquer série do SGS com validação, tempo limite, tentativas e janelas de até 10 anos, e `apps/web` grava a meta Selic diária de 01/01/2010 até a data informada na tabela `selic_target`, com upsert idempotente.

## Comportamento esperado

### Cliente SGS (`fetchSgsSeries`)
Recebe o código da série, a data inicial e a data final (`AAAA-MM-DD`, ambas inclusivas) e devolve os pontos em ordem crescente de data, como `{ date: "AAAA-MM-DD", value: "<texto do SGS>" }`. O valor continua texto: nada passa por `number`.

1. **Janelas.** O intervalo é dividido em janelas consecutivas, sem sobreposição e sem buraco. Cada janela vai da sua data inicial até o dia anterior ao mesmo dia e mês dez anos depois, ou até a data final, o que vier antes. A próxima começa no dia seguinte.

   | Intervalo | Janelas |
   |---|---|
   | 2010-01-01 a 2026-11-19 | 2010-01-01 a 2019-12-31; 2020-01-01 a 2026-11-19 |
   | 2010-01-01 a 2019-12-31 (exatamente 10 anos) | uma janela só |
   | 2010-01-01 a 2020-01-01 | 2010-01-01 a 2019-12-31; 2020-01-01 a 2020-01-01 |
   | 2012-02-29 a 2030-01-01 | 2012-02-29 a 2022-02-28; 2022-03-01 a 2030-01-01 |
   | 2026-11-19 a 2026-11-19 | uma janela de um dia |
   | data inicial depois da final | `RangeError`, sem chamada à rede |

   As janelas são consultadas em sequência, da mais antiga à mais nova.
2. **Requisição.** `GET https://api.bcb.gov.br/dados/serie/bcdata.sgs.{código}/dados?formato=json&dataInicial=dd/mm/aaaa&dataFinal=dd/mm/aaaa`, com cabeçalho `User-Agent` de navegador (texto fixo numa constante) e `Accept: application/json`.
3. **Tempo limite e tentativas.** Cada tentativa tem 30 s. São no máximo **três tentativas** por janela, com espera de 1 s antes da segunda e de 2 s antes da terceira.

   | Resposta da tentativa | O que acontece |
   |---|---|
   | 200 com corpo válido | pontos da janela aceitos |
   | 404 | janela sem dados: zero pontos, sem nova tentativa |
   | outro 4xx | erro `http`, sem nova tentativa |
   | 5xx, falha de rede ou tempo esgotado | nova tentativa; na terceira falha, erro `http`, `network` ou `timeout` |
   | 200 com corpo que não é JSON ou fora do esquema | erro `schema`, sem nova tentativa |

4. **Esquema.** O corpo é uma lista (pode ser vazia) de objetos `{ data, valor }`: `data` no formato `dd/mm/aaaa` e uma data de calendário real (`31/02/2020` é recusada), dentro da janela pedida; `valor` é texto numérico com ponto decimal (`^-?\d+(\.\d+)?$`). Campos a mais são ignorados. Data repetida na mesma resposta é recusada.
5. **Falha de uma janela.** Se uma janela termina em erro, a função lança `SgsError` e não devolve nenhum ponto, nem os das janelas que já tinham dado certo.
6. **Registro.** Cada tentativa que falha e cada recusa de esquema geram uma linha pelo `log` recebido (padrão `console.warn`), com a série, a janela, o número da tentativa e o tipo do erro (status HTTP ou caminho e código do problema de esquema, ex.: `3.valor: invalid_format`). A linha nunca traz o corpo da resposta nem valores da série.

### Meta Selic (`fetchSelicTarget`)
Chama `fetchSgsSeries` com a série 432 e o intervalo recebido (início padrão `2010-01-01`) e confere, além do esquema do SGS, que cada valor cabe em `numeric(6,2)`: de 0 a 9999,99, com no máximo duas casas (`^\d{1,4}(\.\d{1,2})?$`). Valor fora disso é erro `schema`, com o mesmo registro do passo 6.

### Gravação e carga (`apps/web`)
- `upsertSelicTarget(db, points)` grava os pontos em `selic_target` com `INSERT … ON CONFLICT (date) DO UPDATE SET value = excluded.value`, em lotes de até 1.000 linhas, numa transação só. Uma data que já existe com outro valor é atualizada (o Banco Central pode revisar a série). Linhas de datas fora dos pontos recebidos não são tocadas nem apagadas. Lista vazia não abre transação nem falha.
- `loadSelicTarget({ db, today, fetch?, log? })` busca a meta de `2010-01-01` até `today` (data civil `AAAA-MM-DD` em `America/Sao_Paulo`, calculada pelo chamador) e grava com `upsertSelicTarget`. Devolve `{ points, lastDate }`: quantos pontos foram gravados e a data do último (ou `null` se nenhum). Se a busca falhar, nada é gravado e o `SgsError` sobe para o chamador.

## Critérios de aceite
| ID | Critério | Verificação |
|---|---|---|
| CA1 | `splitWindows` devolve exatamente as janelas da tabela do passo 1, inclusive o limite de 10 anos exatos, o dia seguinte ao limite, o 29/02 e o intervalo de um dia | unitário |
| CA2 | Data inicial depois da final, ou data inválida (`2026-13-01`, `2026-02-30`), lança `RangeError` sem chamar o `fetch` | unitário |
| CA3 | Para 2010-01-01 a 2026-11-19, o `fetch` é chamado duas vezes, em ordem, com as URLs exatas da série pedida (`dataInicial=01/01/2010&dataFinal=31/12/2019` e `dataInicial=01/01/2020&dataFinal=19/11/2026`), com `User-Agent` e `Accept: application/json`; os pontos das duas respostas gravadas saem juntos, em ordem crescente e com o valor em texto idêntico ao da resposta | unitário, com respostas gravadas em `packages/market-data/test/fixtures/` e `fetch` injetado |
| CA4 | Duas respostas 503 seguidas de uma 200: três chamadas, esperas de 1.000 ms e 2.000 ms (pelo `sleep` injetado) e os pontos aceitos; três 503: `SgsError` com `kind = "http"` e `status = 503` | unitário |
| CA5 | Falha de rede nas três tentativas dá `SgsError` `network`; tentativa que passa do tempo limite (reduzido no teste pelo parâmetro `timeoutMs`) é abortada pelo `signal` e, na terceira vez, dá `SgsError` `timeout` | unitário |
| CA6 | 404 dá zero pontos para a janela, com uma chamada só; 400 dá `SgsError` `http` com uma chamada só | unitário |
| CA7 | Corpo que não é JSON, que não é lista, com `data` fora do formato ou inexistente (`31/02/2020`), com data fora da janela, com data repetida ou com `valor` não numérico dá `SgsError` `schema` com uma chamada só | unitário, um caso por situação |
| CA8 | Falha na segunda janela faz a função lançar sem devolver os pontos da primeira | unitário |
| CA9 | As linhas de `log` de uma falha HTTP e de uma recusa de esquema trazem série, janela, tentativa e tipo, e não contêm o corpo da resposta nem nenhum valor da série (o teste usa um valor marcador e confere que ele não aparece) | unitário, com `log` injetado |
| CA10 | `fetchSelicTarget` consulta a série 432 a partir de `2010-01-01` quando o início não é informado e recusa com `SgsError` `schema` os valores `-1.00`, `10000.00`, `14.255` e `abc` | unitário |
| CA11 | A migração versionada cria `selic_target` com `date` (`date`, PK) e `value` (`numeric(6,2)`, não nulo) | integração: teste consulta `information_schema` no banco de teste |
| CA12 | `upsertSelicTarget` grava os pontos; rodar de novo com os mesmos pontos mantém o mesmo número de linhas e os mesmos valores; rodar com um valor diferente para uma data já gravada atualiza só essa linha; linhas de outras datas continuam lá | integração |
| CA13 | Valores como `14.25`, `0.10` e `9999.99` voltam do banco exatamente como texto `14.25`, `0.10` e `9999.99` (sem passar por ponto flutuante); `10` volta como `10.00` | integração |
| CA14 | Uma lista com 2.500 pontos é gravada inteira (três lotes); lista vazia não falha e não grava nada | integração |
| CA15 | `loadSelicTarget` com `fetch` injetado e respostas gravadas grava os pontos de 2010-01-01 até `today` e devolve `{ points, lastDate }` certos; com a segunda janela falhando, lança `SgsError` e a tabela fica como estava antes | integração |
| CA16 | Nenhum teste faz chamada real à rede: todos os testes do cliente e da carga usam `fetch` injetado | `make test` com a rede bloqueada pelo sandbox; revisão do código dos testes |
| CA17 | As funções e os tipos novos saem por `packages/market-data/src/index.ts`; `make lint` e `make test` verdes; glossário e story 3.1 atualizados com os nomes, o checklist e os arquivos alterados | `make lint`, `make test`; manual — leitura de `docs/dominio/glossario.md` e da story |

## Fora de escopo
- Job diário, agendamento, tabela `atualizacoes` (frescor), `/api/saude` e o bloqueio "juros desatualizados" ligado ao banco: #21.
- Rota ou comando para disparar a carga em dev ou em produção: a #21 chama `loadSelicTarget` pela rota do job (e, com a tabela vazia, a primeira execução faz a carga desde 2010).
- `transpilePackages` no `next.config.ts` para usar `@ankyra/market-data` dentro de rotas do Next: entra na #21, junto com a primeira rota que importa o pacote.
- Ler `selic_target` e montar a `SelicSeries` para o núcleo: entra na issue que liga o plano ao banco.
- As demais séries do SGS (4391, 3696, 13522), Focus, Anbima e Yahoo: #22 e #24.
- A semente histórica a partir de `selic_meta_diaria.csv`: #25.

## Desenho técnico
**Arquivos e módulos:**
- `packages/market-data/src/sgs.ts` (novo): `splitWindows`, `fetchSgsSeries`, `SgsError`, tipos `SgsPoint`, `SgsWindow`, `SgsFetchOptions`, constante `BROWSER_USER_AGENT`.
- `packages/market-data/src/selic.ts` (novo): `fetchSelicTarget`, constantes `SELIC_TARGET_SERIES = 432` e `SELIC_HISTORY_START = "2010-01-01"`, tipo `SelicTargetPoint`.
- `packages/market-data/src/index.ts`: reexporta os dois módulos (troca o `export {}`).
- `packages/market-data/test/sgs.test.ts`, `test/selic.test.ts` (novos) e `test/fixtures/sgs-432-*.json` (respostas gravadas no formato do SGS, poucas linhas cada). O `test/index.test.ts` atual pode ficar ou ser removido.
- `packages/market-data/package.json`: dependência `zod` `^4.6.7` (a mesma faixa de `apps/web`).
- `apps/web/src/db/schema.ts`: tabela `selicTarget`.
- `apps/web/drizzle/0001_selic_target.sql` e `apps/web/drizzle/meta/*`: gerados por `npm run db:generate -w @ankyra/web -- --name selic_target`.
- `apps/web/src/server/market-data/selic-target.ts` (novo): `upsertSelicTarget`, `loadSelicTarget`.
- `apps/web/src/server/market-data/selic-target.test.ts` (novo) e um caso novo em `apps/web/src/db/schema.test.ts` (CA11).
- `apps/web/package.json`: dependência `"@ankyra/market-data": "*"` (workspace); `package-lock.json` atualizado pelo `npm install`.
- `docs/dominio/glossario.md` e `docs/stories/3.1.cliente-sgs-e-selic.story.md`.

**Dados:** tabela nova `selic_target` (`selic_meta` do modelo de dados):

| Coluna | Tipo | Observação |
|---|---|---|
| `date` | `date`, PK | dia a que a meta se refere (`data` no modelo de dados) |
| `value` | `numeric(6,2)`, não nulo | % ao ano (`valor` no modelo de dados) |

No Drizzle: `date("date", { mode: "string" }).primaryKey()` e `numeric("value", { precision: 6, scale: 2 }).notNull()` (o modo padrão do `numeric` é `string`). Sem dado pessoal (regra de integridade do modelo de dados). A migração só cria a tabela; não há seed.

**Interfaces:**
```ts
// packages/market-data/src/sgs.ts
type SgsWindow = { start: string; end: string };            // AAAA-MM-DD, inclusivas
type SgsPoint = { date: string; value: string };            // AAAA-MM-DD; texto do SGS
type SgsErrorKind = "http" | "network" | "timeout" | "schema";
class SgsError extends Error {
  kind: SgsErrorKind; series: number; window: SgsWindow; status?: number;
}
interface SgsFetchOptions {
  fetch?: typeof fetch;                    // padrão: globalThis.fetch
  sleep?: (ms: number) => Promise<void>;   // padrão: setTimeout
  log?: (line: string) => void;            // padrão: console.warn
  timeoutMs?: number;                      // padrão: 30_000
}
function splitWindows(start: string, end: string): SgsWindow[];
function fetchSgsSeries(series: number, start: string, end: string, options?: SgsFetchOptions): Promise<SgsPoint[]>;

// packages/market-data/src/selic.ts
type SelicTargetPoint = SgsPoint;
function fetchSelicTarget(input: { end: string; start?: string }, options?: SgsFetchOptions): Promise<SelicTargetPoint[]>;

// apps/web/src/server/market-data/selic-target.ts
function upsertSelicTarget(db: Database, points: readonly SelicTargetPoint[]): Promise<number>;
function loadSelicTarget(input: { db: Database; today: string } & SgsFetchOptions): Promise<{ points: number; lastDate: string | null }>;
```
O tempo limite usa `AbortSignal.timeout(timeoutMs)` passado como `signal` do `fetch`.

**Nomes em inglês** (entram no glossário na implementação):

| Português | Inglês no código |
|---|---|
| tabela `selic_meta` (`data`, `valor`) | `selic_target` (`date`, `value`); `selicTarget` no Drizzle |
| meta Selic (série 432) | `SelicTarget`; `SELIC_TARGET_SERIES` |
| janela de consulta | `SgsWindow` (`start`, `end`) |
| ponto do SGS | `SgsPoint` (`date`, `value`) |
| início da história da Selic | `SELIC_HISTORY_START` |
| carga da meta Selic | `loadSelicTarget` |

**Decisões:**
- Escopo: cliente SGS, tabela e carga com upsert; job, `atualizacoes` e `/api/saude` na #21 (recomendação da triagem) — o épico 3 e o fatiamento do PRD (itens 11 e 12) separam assim. Alternativa descartada: gravar o frescor aqui, que duplicaria a #21.
- Janelas de até 10 anos, da data inicial à final (recomendação da triagem) — `docs/arquitetura/fontes-de-dados.md` e o critério da story 3.1. Alternativa descartada: uma chamada única, porque o SGS recusa mais de 10 anos em série diária.
- Início em 01/01/2010, com a data final por parâmetro (recomendação da triagem) — é o título da issue, e o teste não depende do relógio. Alternativa descartada: ler a data de hoje dentro da função, o que tornaria o teste dependente do dia.
- `User-Agent` de navegador, 30 s por tentativa e três tentativas com espera de 1 s e 2 s; resposta fora do esquema recusada e registrada sem dado (recomendação da triagem) — `docs/arquitetura/fontes-de-dados.md` e o critério de sucesso do épico 3. Alternativa descartada: tentar de novo também a resposta fora do esquema, que repetiria uma falha que não é passageira.
- `value` em `numeric(6,2)`, lido e gravado como texto (recomendação da triagem) — segue `docs/arquitetura/modelo-de-dados.md` e evita resto de ponto flutuante. Alternativa descartada: inteiro em centésimos, que contraria o modelo de dados.
- Nomes da tabela e das colunas em inglês (`selic_target`, `date`, `value`), não `selic_meta`/`data`/`valor` como no modelo de dados — é a regra de código em inglês do `CLAUDE.md`, e a SPEC-2 já fez o mesmo com `preferencias` → `preferences`. Alternativa descartada: manter o nome em português, que abriria exceção na regra.
- O cliente fica em `packages/market-data` sem banco, e a gravação fica em `apps/web/src/server/market-data/` — o pacote continua testável só com `fetch` injetado e reaproveitável pelas #21 a #25, e o banco já mora em `apps/web/src/db`. Alternativa descartada: dar acesso ao banco ao `packages/market-data`, que o prenderia ao Drizzle e ao esquema do app.
- Busca toda antes de gravar, e gravação numa transação — uma janela com falha não deixa a tabela com um pedaço da série. Alternativa descartada: gravar janela a janela, que deixaria buracos se a segunda janela falhasse.
- 404 é "janela sem dados", não erro — o SGS responde 404 quando não há valor no intervalo (comportamento não verificado na documentação oficial; os testes fixam o contrato). Alternativa descartada: tratar 404 como erro, que faria a carga do dia falhar quando o dado de hoje ainda não saiu.
- Sem comando para rodar a carga nesta issue — a #21 a dispara pela rota do job. Alternativa descartada: um script `npm run` com `tsx`, que traria uma ferramenta nova só até a #21 sair.
- `fetch`, `sleep` e `log` injetáveis, em vez de uma biblioteca de mock de rede — basta para respostas gravadas e mantém o pacote sem dependência de teste nova. Alternativa descartada: `msw` ou `nock`.

**Fontes da documentação:**
- drizzle-orm 0.45.4 — doc local: `node_modules/drizzle-orm/pg-core/columns/numeric.d.ts` (modo `string` padrão do `numeric`) e `node_modules/drizzle-orm/pg-core/query-builders/insert.d.ts` (`onConflictDoUpdate`).
- drizzle-kit 0.31.11 — `npx drizzle-kit generate --help` (flag `--name`).
- zod 4.6.7 — `node_modules/zod/README.md`; regras de `regex` e `safeParse` não verificadas além disso.
- vitest 5.1.0 — não verificada (uso básico, já presente no projeto).
- API SGS do Banco Central — `docs/arquitetura/fontes-de-dados.md`; resposta 404 sem dados: não verificada.
- gh 2.104.0 — nenhum comando do `gh` no desenho técnico.

**ADR:** nenhum.

## Testes
- `packages/market-data/test/sgs.test.ts`: CA1 a CA9, com `fetch` falso que devolve as respostas gravadas ou os erros de cada caso, `sleep` que só registra os milissegundos e `log` que guarda as linhas.
- `packages/market-data/test/selic.test.ts`: CA10.
- `apps/web/src/db/schema.test.ts`: CA11.
- `apps/web/src/server/market-data/selic-target.test.ts`: CA12 a CA15, no banco `ankyra_test` (o `globalSetup` existente aplica a migração), limpando `selic_target` antes de cada caso.
- Comandos: `make db-up`, `make test`, `make lint`. Sem tela, então sem `make e2e`.

## Passos de produção
- Aplicar a migração `0001_selic_target` no banco de produção (a do deploy, como as demais). A carga desde 2010 acontece na primeira execução do job da #21.

## Riscos e dúvidas
- O SGS às vezes responde 200 com página HTML de erro: o desenho trata como `schema`, sem nova tentativa; se isso se mostrar passageiro na prática, a #21 pode rever a regra.
- O formato da resposta 404 do SGS não foi conferido na documentação oficial; os testes fixam o contrato descrito aqui.
- A série 432 tem um ponto por dia desde 2010 (cerca de 6.200 linhas): os lotes de 1.000 mantêm a consulta abaixo do limite de parâmetros do Postgres.

## Histórico
- 2026-11-19: criação.
- 2026-11-19: aprovada.
