# SPEC-58: adiciona o termômetro de câmbio e inflação

**Issue:** #58 · **PRD:** F8 (RF-36, RN-20; item 31 do fatiamento, M5) · **Fonte do escopo:** `docs/stories/5.7.termometro-de-cambio-e-inflacao.story.md` · **Classe:** implementacao-complexa · **Tamanho:** M
**Status:** aprovada · **Atualizada em:** 2026-11-25

## Contexto
A RF-36 pede um termômetro de câmbio e inflação, e a RN-20 diz que termômetros nunca operam: são contexto e não alteram pesos, estado nem ordens. A story 5.7 coloca esse termômetro na tela Sinais, que já mostra o Focus (#55). Hoje o dado não está no banco: o job `series-mensais` busca a PTAX de fim de mês (SGS 3696), mas grava só o retorno mensal do dólar em `monthly_returns`, e o IPCA em 12 meses (SGS 13522) não é coletado. `docs/arquitetura/fontes-de-dados.md` já lista as duas séries como as do termômetro.

## Objetivo
A tela Sinais mostra a cotação do dólar (PTAX de fim de mês) e o IPCA em 12 meses, cada um com o mês a que o dado se refere, lidos de uma tabela nova que o job `series-mensais` mantém, sem que nenhum dos dois mude o sinal, os pesos ou o plano.

## Comportamento esperado

**Coleta (job `POST /api/jobs/series-mensais`).**
- A fonte `ptax` continua gravando o retorno `USD` em `monthly_returns` e passa a gravar também o nível da PTAX de cada competência da janela em `market_indicators` (indicador `USD_BRL`), na mesma transação.
- As competências que a fonte `ptax` busca passam a ser as da janela de 12 competências fechadas em que falta o retorno `USD` **ou** o nível `USD_BRL`. Com a carga histórica (`source = seed`) o retorno já existe, e o nível falta: a primeira execução depois do deploy grava os 12 níveis. A fonte grava o retorno `USD` só nas competências em que ele falta e o nível só nas competências em que ele falta: um retorno `USD` já gravado (inclusive `seed`) não é regravado.
- Nova fonte `ipca`, a quinta e última da ordem (`cdi`, `ptax`, `anbima`, `yahoo`, `ipca`): busca a SGS 13522 nas competências da janela em que falta `IPCA_12M` e grava cada ponto, como vem, em `market_indicators`. Registra o próprio frescor em `source_freshness` (`source = ipca`), com `covers_until` igual ao último dia da maior competência gravada de `IPCA_12M`, ou nulo sem nenhuma.
- O mês corrente (em `America/Sao_Paulo`) nunca é gravado, em nenhuma das duas séries. Um ponto do mês corrente que a SGS devolver é descartado.
- O IPCA do mês anterior costuma sair depois do dia 6. Quando ainda não saiu, a fonte `ipca` grava o que veio, responde com sucesso e `gravadas` sem aquele mês, e a próxima execução tenta de novo.
- Falha da fonte `ipca` segue a regra das outras fontes: não derruba as demais, grava só a tentativa e o código do erro, e a resposta segue a regra de status atual (falha de fonte → 502 `fonte-indisponivel`; inesperada → 500 `erro-interno`).

**Validação da SGS.** O IPCA em 12 meses é percentual e pode ser negativo: vale a mesma faixa do CDI (maior que −100). A PTAX continua precisando ser maior que zero.

**Tela Sinais.** Nova seção **"Câmbio e inflação"**, logo depois de "O que o mercado espera":

| Situação | Linha "Dólar, PTAX de fim de mês" | Linha "IPCA em 12 meses" |
|---|---|---|
| Com dado | valor em reais com duas casas (ex.: `R$ 5,44`) e a nota `Dado de outubro de 2026.` | percentual com vírgula e ao menos duas casas (ex.: `4,68%`, `−0,25%`) e a nota `Dado de setembro de 2026.` |
| Sem dado gravado | `sem dado gravado`, sem nota | `sem dado gravado`, sem nota |

- Cada linha usa a **maior competência gravada** do seu indicador, por mais antiga que seja: o dado antigo continua visível com o mês dele (criticidade "seção informativa mostra a data do último dado"). Os dois indicadores são independentes: um pode estar num mês e o outro em outro, ou um ter dado e o outro não.
- A seção termina com a frase: `Câmbio e inflação são só contexto. Não mudam a carteira.`
- Arredondamento do dólar: meio para cima na terceira casa, sobre o texto, sem ponto flutuante: `5.4350` → `R$ 5,44`; `5.4349` → `R$ 5,43`; `5.9950` → `R$ 6,00`.
- IPCA: o texto gravado com vírgula, sem zeros à direita além da segunda casa e com o sinal de menos tipográfico: `4.6800` → `4,68%`; `-0.2500` → `−0,25%`; `0.0000` → `0,00%`; `10.1250` → `10,125%`.
- A página lê só o banco: nenhuma chamada externa na requisição.
- O termômetro não entra em nenhum outro campo da vista da Sinais nem na vista do Plano (RN-20).

## Critérios de aceite
| ID | Critério | Verificação |
|---|---|---|
| CA1 | `fetchSgsMonthly(13522, …)` aceita `-0.25` e `0` e lança `SgsError` `schema` para `-100`, `-150` e texto não numérico; a PTAX (3696) continua lançando `schema` para `0`; o CDI não muda. | unitário (`packages/market-data`) |
| CA2 | A tabela `market_indicators` existe com PK (`competence`, `indicator`), `value numeric(10,4)` e `CHECK` do formato `AAAA-MM`; a migração `0008` aplica no banco de teste, e uma competência `2026-13` é recusada pelo banco. | unitário (`schema.test.ts` / teste de integração com banco) |
| CA3 | Com `monthly_returns` já tendo `USD` em toda a janela e sem nenhum `USD_BRL`, uma execução do job grava os 12 níveis `USD_BRL` da janela (de `fim − 11` a `fim`), com o texto da SGS, e nenhum do mês corrente; as linhas `USD` de `monthly_returns` ficam iguais (valor e `source = seed`). | unitário (job com banco e `fetch` simulado) |
| CA4 | Sem `IPCA_12M` gravado, uma execução grava as competências da janela que a SGS devolveu, descarta o ponto do mês corrente, registra `source_freshness` `ipca` com `covers_until` = último dia da maior competência gravada e devolve `gravadas` com essas competências. | unitário |
| CA5 | Borda do IPCA não publicado: com a SGS sem o ponto de `fim`, a fonte `ipca` responde `ok: true`, `gravadas` sem `fim`, `covers_until` no mês anterior a `fim`; a segunda execução pede de novo só a competência que falta. Uma segunda execução com tudo gravado não chama a SGS para o IPCA e devolve `gravadas: []`. | unitário |
| CA6 | Falha da SGS na fonte `ipca` grava em `source_freshness` só `last_attempt_at` e o código do erro, mantém o último sucesso, não impede as outras quatro fontes de gravar e faz a rota responder 502 `fonte-indisponivel`. Falha no upsert da fonte `ptax` não deixa nem o retorno `USD` nem o nível `USD_BRL` gravados (mesma transação). | unitário (job e rota) |
| CA7 | A resposta de `POST /api/jobs/series-mensais` traz `ipca` como quinta entrada de `fontes`, com `gravadas` e `cobreAte`; `GET /api/saude` lista `ipca` depois de `yahoo`. | unitário (testes das rotas) |
| CA8 | `readLatestIndicators` devolve, por indicador, a maior competência gravada e o valor em texto, e `null` para o indicador sem linha; com `USD_BRL` em `2026-10` e `IPCA_12M` só em `2025-03`, devolve os dois com as competências deles. | unitário (com banco) |
| CA9 | `usdBrlText` e `ipcaText` produzem exatamente os exemplos de "Comportamento esperado" (os três do dólar e os quatro do IPCA). | unitário |
| CA10 | Com os dois indicadores gravados, a Sinais mostra a seção "Câmbio e inflação" depois de "O que o mercado espera", com as duas linhas, os valores, a nota `Dado de <mês por extenso> de <ano>.` de cada uma e a frase de contexto, nos temas claro e escuro. | unitário (`page.test.tsx`) e e2e |
| CA11 | Sem nenhum indicador gravado, as duas linhas dizem `sem dado gravado`, a página responde sem erro e o resto da tela não muda; com só o IPCA gravado, só a linha do dólar diz `sem dado gravado`. | unitário e e2e (caso sem nenhum) |
| CA12 | Dado antigo continua visível: com `IPCA_12M` só em `2025-03` e a data de hoje em novembro de 2026, a linha mostra o valor e `Dado de março de 2025.` | unitário |
| CA13 | RN-20: nos estados dentro e fora do sinal, gravar `USD_BRL` e `IPCA_12M` não muda a vista da Sinais além do campo do termômetro nem a vista do Plano (estado, pesos, simulação, ordens). O teste cita `RN-20` no nome. | unitário (`session-signal.test.ts`) |
| CA14 | RN-20 na coleta: a execução das fontes `ptax` e `ipca` não altera `selic_target`, `preferences`, `positions` nem `month_closes`, e a fonte `ipca` não escreve em `monthly_returns`. O teste cita `RN-20` no nome. | unitário |
| CA15 | Abrir a Sinais não faz chamada externa: com `fetch` espionado, `loadSessionSignal` não o chama. | unitário |
| CA16 | Sem sessão, `/sinais` redireciona para `/entrar` e o texto "Câmbio e inflação" não aparece. | e2e |
| CA17 | `make lint`, `make test` e `make e2e` verdes; `docs/arquitetura/api.md`, `modelo-de-dados.md` e `fontes-de-dados.md`, o glossário e a story 5.7 atualizados. | manual (comandos e diff no PR) |

**Casos adversariais não aplicáveis:** ID de outro usuário na URL ou na API — os indicadores não têm dono e o fluxo não recebe ID; entrada vazia ou inválida — o fluxo da tela só lê, sem dado digitado; duplo envio — o fluxo não cria nem altera dados; abuso de limite — o fluxo não tem regra com limite.

## Fora de escopo
- Expectativas do Focus para câmbio e IPCA (story 5.4 cobre só a Selic).
- Gráfico ou histórico dos dois indicadores; a tela mostra só o último dado.
- Qualquer recomendação, alerta ou mudança de plano a partir do termômetro.
- Agendamento automático do job no servidor (story 8.2).
- Mudar o `covers_until` da fonte `ptax`, que continua medido pelos retornos `USD`.

## Desenho técnico
**Arquivos e módulos:**
- `packages/market-data/src/bcb-monthly.ts`: constante `IPCA_12M_SERIES = 13522`; a faixa de validação passa a ser por tipo de série (percentual: CDI e IPCA, maior que −100; nível: PTAX, maior que zero). Exportar pelo `index.ts`.
- `apps/web/src/db/schema.ts` e `apps/web/drizzle/0008_market_indicators.sql` (gerada com `db:generate`, com o snapshot em `drizzle/meta`): tabela nova.
- `apps/web/src/server/market-data/market-indicators.ts` (novo): `MarketIndicator`, `missingIndicatorCompetences`, `upsertMarketIndicators`, `indicatorCoversUntil`, `readLatestIndicators`.
- `apps/web/src/server/market-data/monthly-series-job.ts`: fonte `ipca`; a fonte `ptax` grava também os níveis; a união das competências em falta.
- `apps/web/src/server/market-data/monthly-returns.ts`: `MonthlySource` ganha `ipca` só no job (o tipo das linhas de `monthly_returns` continua sem `ipca`; se precisar, separar `JobSource` de `MonthlySource`).
- `apps/web/src/server/market-data/freshness.ts`: `ipca` no fim de `DATA_SOURCES`.
- `apps/web/src/app/api/jobs/series-mensais/route.ts`: só se a lista de fontes estiver fixa ali.
- `apps/web/src/server/signal/signal-view.ts` e `session-signal.ts`: campo `thermometer` e leitura com `readLatestIndicators`, no mesmo `Promise.all`.
- `apps/web/src/app/(app)/sinais/page.tsx` e `signal-text.ts`: a seção e as funções `usdBrlText`, `ipcaText`, `indicatorMonthText`.
- Testes ao lado de cada arquivo; `tests/e2e/signals.spec.ts` e `tests/e2e/helpers/indicators.ts` (novo, só contra `ankyra_e2e`, como `helpers/focus.ts`).
- Documentação: `docs/arquitetura/api.md` (fonte `ipca` no job), `modelo-de-dados.md` (tabela nova e `ipca` em `source_freshness`), `fontes-de-dados.md` (o que a fonte grava), `docs/dominio/glossario.md` (seção nova), a story 5.7.

**Dados:** tabela `market_indicators`:

| Coluna | Tipo | Observação |
|---|---|---|
| `competence` | text, PK composta | `CHECK` `^[0-9]{4}-(0[1-9]|1[0-2])$`, como `monthly_returns` |
| `indicator` | text, PK composta | `USD_BRL` (PTAX de fim de mês, R$ por US$) ou `IPCA_12M` (% acumulado em 12 meses); lista no código, sem `CHECK` |
| `value` | numeric(10,4) | texto do começo ao fim, sem ponto flutuante |
| `source` | text | `ptax` ou `ipca` |

Upsert por (`competence`, `indicator`). Migração só aditiva; nenhuma tabela existente muda.

**Interfaces:**
- `readLatestIndicators(db): Promise<{ usdBrl: IndicatorPoint | null; ipca12m: IndicatorPoint | null }>`, com `IndicatorPoint = { competence: Competence; value: string }`.
- `SignalView` ganha `thermometer: { usdBrl: IndicatorPoint | null; ipca12m: IndicatorPoint | null }`; `SignalViewInput` ganha `indicators` do mesmo formato. `buildSignalView` só repassa o valor.
- `usdBrlText(value: string): string`, `ipcaText(value: string): string`, `indicatorMonthText(competence: string): string` (`Dado de outubro de 2026.`, com `competenceInFull`).
- Resposta do job: `fontes[4] = { "fonte": "ipca", "ok": true, "gravadas": [...], "cobreAte": "2026-09-30" }`.

**Nomes em inglês (glossário):** tabela de indicadores de mercado → `market_indicators` / `marketIndicators`; indicador → `MarketIndicator` (`USD_BRL`, `IPCA_12M`); ponto de um indicador → `IndicatorPoint`; termômetro (na vista) → `thermometer`; série do IPCA em 12 meses → `IPCA_12M_SERIES`; fonte → `ipca`.

**Decisões:**
- Números exibidos: dólar pela PTAX de venda de fim de mês, em reais (SGS 3696), e IPCA acumulado em 12 meses (SGS 13522) (recomendação da triagem) — são as duas séries que `fontes-de-dados.md` indica para o termômetro. Alternativa descartada: variação mensal do dólar ou expectativas do Focus para câmbio e IPCA.
- Coleta no job `series-mensais`, com a fonte nova `ipca` e os níveis da PTAX gravados em tabela nova (recomendação da triagem) — a story manda ler dados já gravados, e o job já busca a PTAX e já exclui o mês corrente. Alternativa descartada: um job separado só para os termômetros.
- Uma tabela genérica `market_indicators` (competência, indicador) em vez de colunas novas em `monthly_returns` — `monthly_returns` guarda frações em `double precision` que entram no cálculo, e misturar níveis e percentuais exibidos ali arriscaria que um termômetro chegasse ao cálculo (RN-20). Alternativa descartada: uma tabela por indicador, que duplicaria código sem ganho.
- Valor em `numeric(10,4)` trafegando como texto, como `selic_target` e `focus_selic` — o valor só é exibido, e o texto evita erro de arredondamento. Alternativa descartada: `double precision`.
- Lugar na tela: seção própria "Câmbio e inflação", depois de "O que o mercado espera", com a frase de que não muda a carteira (recomendação da triagem) — `docs/ux/telas-e-navegacao.md` pede a mesma estrutura da seção do Focus, sempre com essa frase. Alternativa descartada: os dois números dentro de "O que o mercado espera".
- Data de cada número: o mês a que o dado se refere, e o número continua visível mesmo antigo; sem dado de um dos dois, só aquele diz que não há dado (recomendação da triagem) — a tabela de criticidade de `fontes-de-dados.md` manda a seção informativa mostrar a data do último dado. Alternativa descartada: mostrar o dia em que o job rodou ou esconder dado antigo.
- Dólar com duas casas, arredondado meio para cima — leitura mais simples num termômetro. Alternativa descartada: as quatro casas da PTAX.
- Falha da fonte `ipca` responde 502, como as outras fontes — mantém a regra única de status da rota. Alternativa descartada: tratar o IPCA como fonte que não afeta o status, o que esconderia a falha de quem monitora o job.

**Fontes da documentação:**
- drizzle-orm 0.45.4 (lockfile) — sem API nova: a tabela segue os padrões já usados em `schema.ts` (`pgTable`, `numeric`, `primaryKey`, `check`) e o upsert de `monthly-returns.ts`; não consultada.
- drizzle-kit ^0.31.11 — só o `db:generate` já usado pelas migrações 0000 a 0007; não consultada.
- API SGS do Banco Central — formato de `docs/arquitetura/fontes-de-dados.md` e do cliente `sgs.ts`; data dos pontos da série 13522 no dia 1º "não verificada" (ver riscos).
- gh — a spec não cita comando do `gh`.

**ADR:** nenhum.

**Interface:** `docs/design.md` e `DESIGN.md` existentes valem como estão; a seção reaproveita `Section`, `ListRow` (com `footnote`) e as classes de `screen.module.css`, sem estilo novo.

## Testes
- `packages/market-data/src/bcb-monthly.test.ts`: CA1.
- `apps/web/src/db/schema.test.ts`: CA2.
- `apps/web/src/server/market-data/market-indicators.test.ts`: CA8.
- `apps/web/src/server/market-data/monthly-series-job.test.ts`: CA3, CA4, CA5, CA6 (job), CA14.
- `apps/web/src/app/api/jobs/series-mensais/route.test.ts` e `apps/web/src/app/api/saude/route.test.ts`: CA6 (rota) e CA7.
- `apps/web/src/app/(app)/sinais/signal-text.test.ts`: CA9; `page.test.tsx`: CA10, CA11, CA12.
- `apps/web/src/server/signal/session-signal.test.ts`: CA13 e CA15.
- `tests/e2e/signals.spec.ts`: CA10 (dois temas, com os dois indicadores semeados pelo helper), CA11 (sem nenhum indicador) e CA16 (sem sessão).
- Comandos: `make lint`, `make test`, `make e2e` (CA17).

## Passos de produção
- Aplicar a migração `0008_market_indicators` no banco de produção (`db:migrate`), antes ou junto do deploy.
- Disparar uma vez `POST /api/jobs/series-mensais` em produção depois do deploy, para gravar os 12 níveis da PTAX e o IPCA da janela. Até o agendamento (story 8.2), repetir depois do dia 10 de cada mês para pegar o IPCA do mês anterior.

## Riscos e dúvidas
- A série 13522 pode vir datada fora do dia 1º; a validação atual lança `schema` nesse caso. A implementação confere com uma chamada à SGS em dev; se vier em outro dia, para e reporta na issue em vez de afrouxar a validação.
- O IPCA pode ficar um mês atrás do câmbio por causa do calendário de divulgação; a nota de cada linha deixa isso visível.

## Histórico
- 2026-11-25: criação.
- 2026-11-25: aprovada.
