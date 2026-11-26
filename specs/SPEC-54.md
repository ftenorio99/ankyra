# SPEC-54: adiciona a tela Evolução com gráfico e referências dos testes

**Issue:** #54 · **PRD:** F7 (RF-40 a RF-43; item 27 do fatiamento, M5) · **Fonte do escopo:** `docs/stories/5.3.tela-evolucao-com-grafico-e-referencias.story.md` · **Classe:** implementacao-simples · **Tamanho:** M
**Status:** aprovada · **Atualizada em:** 2026-11-26

## Contexto
A F7 compara a estratégia com a régua: mês da janela e data do julgamento (RF-40, RN-18), gráfico em base 100 com cota teórica, cota real, CDI e LCI 92% (RF-41, RN-16, RN-17), resultados de referência dos testes (RF-42) e o combinado da v1 (RF-43). A #52 (SPEC-52) e a #53 (SPEC-53) entregaram `buildEvolution` e `GET /api/evolucao` com a janela e as quatro séries. Hoje a tela `/evolucao` mostra só valores de exemplo (`EXAMPLE_WINDOW`) e "—" nas referências. Esta issue liga a tela aos dados reais, desenha o gráfico em SVG e preenche as referências com a tabela de `docs/metodologia/carteira-ancora-v1.md`.

## Objetivo
A tela `/evolucao` mostra, para o usuário da sessão, o mês real da janela e o julgamento em nov 2029, o gráfico em base 100 quando houver ao menos um mês fechado, as referências dos testes por período e com ou sem imposto, os piores momentos do teste e o combinado da v1, sem valores de exemplo e sem nenhuma ação.

## Comportamento esperado
A página é um componente de servidor que monta a vista com `buildEvolution` (o mesmo do handler de `GET /api/evolucao`) para o usuário da sessão, como a tela Sinais faz com `loadSessionSignal`. A tela só lê (RN-20): nenhum botão, formulário de envio nem ação de compra ou venda.

**Abertura (RF-40, RN-18):**
- Link "← Hoje", rótulo "Evolução" e a conclusão `Mês N de 36.` + `Julgamento em <mês seguinte a window.end>.`, com `N = window.month`. Com `window.end = "2029-10"`, o texto é "Julgamento em nov 2029." O mês do julgamento sai de `addMonths(window.end, 1)` formatado por `formatCompetence`, não de texto fixo.
- Barra de progresso com largura `N / 36` e `aria-label` "Mês N de 36 da janela".
- Com `window = null` (antes do início da janela, só com relógio injetado em teste): a conclusão é "A janela começa em nov 2026.", sem barra, sem gráfico.
- O rótulo "valores de exemplo" não aparece mais (recomendação 6 da triagem).

**Gráfico (RF-41, RN-16, RN-17):**

| Situação da vista | O que aparece |
|---|---|
| `through = null` (só o ponto-base, o caso de hoje) | a frase "O gráfico aparece quando houver o primeiro mês fechado.", sem SVG |
| `through ≠ null` (dois pontos ou mais) | o gráfico com as linhas teórica, CDI e LCI 92%, e a linha real conforme a linha abaixo |
| `real` não nulo em dois pontos ou mais | a linha "Real", do ponto-base até o último ponto com `real` não nulo, e o aviso da cota real abaixo do gráfico |
| `real` nulo em todos os pontos, ou não nulo só no ponto-base | sem a linha "Real", sem o rótulo dela e sem o aviso da cota real |
| `real` nulo a partir de um mês (a cota real fica atrás das outras séries) | a linha "Real" para no último ponto não nulo; nada é desenhado nos meses nulos (nem zero nem repetição) |
| erro `IncompleteSeriesError` ao montar a vista | a abertura com o mês da janela calculado do relógio e, no lugar do gráfico, a frase "Faltam retornos de um mês. O gráfico volta depois da próxima atualização dos dados."; as outras seções aparecem normalmente |
| qualquer outro erro (banco) | o erro sobe para `app/(app)/error.tsx` ("Não foi possível abrir esta tela.") |

- Linhas, sem preenchimento: teórica em `--ink` contínua de 2px; real em `--ink` tracejada (`4 3`) de 1,5px; CDI em `--mute` contínua de 1,5px; LCI 92% em `--mute` tracejada (`4 3`) de 1,5px. A cor e o traço diferenciam, e o rótulo direto no fim de cada linha nomeia: "Teórica", "Real", "CDI", "LCI 92%" (13px, `--mute`, `tabular-nums`). Não há legenda separada (resposta 2 da triagem).
- Eixos mínimos: uma linha de referência fina (`--line`) no valor 100 com o rótulo "100" à esquerda; no eixo horizontal, só o primeiro e o último mês (`formatCompetence`, ex.: "out 2026" e "dez 2026").
- Escala vertical: de `min` a `max` de todos os valores desenhados (inclusive o 100), com 5% de folga em cima e embaixo. Se `min = max` (todas as séries planas), a escala vai de `min − 1` a `max + 1`.
- Escala horizontal: os pontos igualmente espaçados, do primeiro ao último mês de `points`.
- Rótulos no fim das linhas: cada um na altura do último valor da sua linha; se dois rótulos ficarem a menos de 14 unidades do `viewBox` um do outro, os de baixo são empurrados para baixo até a distância mínima, e o conjunto é deslocado para cima se passar da borda inferior. Ordem de cima para baixo igual à dos últimos valores.
- SVG com `viewBox="0 0 360 200"`, `width: 100%`, `height: auto`, margem direita reservada para os rótulos; sem rolagem horizontal de 360 px a desktop.
- Equivalente em texto (DESIGN.md): o SVG tem `aria-hidden="true"`, e logo depois vem uma tabela visualmente oculta (classe `visuallyHidden` em `screen.module.css`) com legenda "Séries em base 100, por mês" e as colunas Mês, Cota teórica, Cota real, CDI e LCI 92%, uma linha por ponto, valores com uma casa decimal e vírgula (`101,7`), e "—" onde `real` é nulo. Sem linha "Real" desenhada, a coluna "Cota real" continua com "—".
- Aviso da cota real (recomendação 7 da triagem), em `--mute`, só quando a linha "Real" aparece: "A cota real parte dos fechamentos: resgate ou aporte diferente do plano aparece como retorno."
- Depois do fim da janela (pontos além de `2029-10`), o gráfico segue até `through` e a abertura mostra "Mês 36 de 36." (SPEC-52).

**O que os testes mostraram (RF-42):**
- Dois seletores (`Selector`, grupos de rádio): "Período" com "Desde 2012" e "Desde mai 2022"; "Imposto" com "Após IR e taxas" e "Bruto". Padrão: "Desde 2012" e "Após IR e taxas". Trocar um seletor atualiza as três linhas na hora, sem recarregar a página e sem chamada à rede.
- Três linhas (`ListRow`), com o valor no formato `12,7% a.a.`:

  | Período | Imposto | Carteira Âncora | LCI/LCA | CDI |
  |---|---|---|---|---|
  | Desde 2012 | Bruto | 12,7% a.a. | 9,2% a.a. | 10,0% a.a. |
  | Desde 2012 | Após IR e taxas | 11,3% a.a. | 9,2% a.a. | 8,8% a.a. |
  | Desde mai 2022 | Bruto | 13,5% a.a. | 12,1% a.a. | 13,2% a.a. |
  | Desde mai 2022 | Após IR e taxas | 11,8% a.a. | 12,1% a.a. | 11,3% a.a. |

- A LCI/LCA tem o mesmo valor nos dois modos de imposto (recomendação 4 da triagem; RN-15, isenta).
- Nota abaixo das linhas, conforme o período: "De jan 2012 a out 2026, com R$ 100 mil iniciais e R$ 5 mil por mês." ou "De mai 2022 a out 2026, com R$ 100 mil iniciais e R$ 5 mil por mês.", seguida do aviso obrigatório "Resultados de testes históricos. O que vale é o acompanhamento a partir de nov/2026."

**Nos piores momentos do teste** (recomendação 3 da triagem), sem seletores: "Pior mês" `−4,9%` (sinal de menos tipográfico) e "Pior janela de 12 meses" `+3,3%`.

**Combinado da v1 (RF-43, RN-18;** recomendação 8 da triagem**):**
- Linhas: "Régua" → "LCI/LCA líquida (92% do CDI) e CDI"; "Janela" → "36 meses, de nov/2026 a out/2029"; "Julgamento" → "nov 2029" (o mesmo cálculo da abertura).
- Texto: "Até o julgamento, o acompanhamento é informativo. Resultado de poucos meses não muda a v1."
- "Sinais de que a hipótese falhou, para abrir uma v2:" e a lista: "A carteira fica abaixo da LCI/LCA líquida na janela de 36 meses." e "Em estresse local, o bloco Mundo deixa de compensar o bloco Brasil."
- "Não mexer nas regras durante a janela. Mudança de regra é uma nova versão."

**Sessão:** sem sessão, o proxy já manda para `/entrar`; se a sessão expirar entre o proxy e a página, o carregador redireciona para `/entrar` (como `session-signal.ts`).

## Critérios de aceite
| ID | Critério | Verificação |
|---|---|---|
| CA1 | Abertura: com a vista `window = { month: 3, of: 36, start: "2026-11", end: "2029-10" }`, o `h1` é "Mês 3 de 36. Julgamento em nov 2029." e a barra tem `aria-label` "Mês 3 de 36 da janela" e largura `8.333…%`; com `window = null`, o `h1` é "A janela começa em nov 2026.", sem barra e sem SVG; o texto "valores de exemplo" não aparece em nenhum dos dois | unitário — `evolucao/page.test.tsx` (RN-18) |
| CA2 | Sem mês fechado: com `through = null` e só o ponto-base, a tela mostra "O gráfico aparece quando houver o primeiro mês fechado." e não tem `svg` | unitário — `page.test.tsx` (RN-16) |
| CA3 | Quatro séries: com os três pontos do exemplo da SPEC-53 (base, 2026-11, 2026-12, todos com `real`), o gráfico tem quatro linhas de série (`path` ou `polyline`, além da linha de referência do 100) e os rótulos "Teórica", "Real", "CDI" e "LCI 92%"; nenhum elemento de legenda separado; os rótulos do eixo horizontal são "out 2026" e "dez 2026" e há o rótulo "100" | unitário — `evolution-chart.test.tsx` (RN-16, RN-17) |
| CA4 | Estilo das linhas: a teórica usa `var(--ink)` sem tracejado, a real `var(--ink)` com `stroke-dasharray` `4 3`, o CDI `var(--mute)` sem tracejado e a LCI 92% `var(--mute)` com `4 3`; nenhuma usa outra cor | unitário — `evolution-chart.test.tsx` |
| CA5 | Cota real ausente: com `real = null` em todos os pontos, ou não nulo só no base, o gráfico tem três linhas, sem o rótulo "Real" e sem o aviso da cota real; com `real` presente, o aviso "A cota real parte dos fechamentos: resgate ou aporte diferente do plano aparece como retorno." aparece | unitário — `evolution-chart.test.tsx` e `page.test.tsx` (RN-17) |
| CA6 | Cota real atrás: com quatro pontos e `real` não nulo só nos três primeiros, a linha real tem três vértices e as outras quatro; nenhum vértice da linha real fica no último mês | unitário — `evolution-chart.test.tsx` (RN-17) |
| CA7 | Escala: com todas as séries iguais a 100 em dois pontos, o gráfico desenha sem `NaN` nem `Infinity` em nenhum atributo; com valores entre 98 e 104, nenhum vértice sai do `viewBox` | unitário — `evolution-chart.test.tsx` |
| CA8 | Rótulos que se tocam: com teórica e CDI terminando no mesmo valor, os dois rótulos ficam a pelo menos 14 unidades de distância vertical, dentro do `viewBox`, e a ordem de cima para baixo segue os últimos valores | unitário — `evolution-chart.test.tsx` |
| CA9 | Equivalente em texto: o SVG tem `aria-hidden="true"` e a tabela "Séries em base 100, por mês" tem uma linha por ponto, com valores de uma casa decimal e vírgula (`101,1` para `101.05`) e "—" onde `real` é nulo | unitário — `evolution-chart.test.tsx` |
| CA10 | Série incompleta: quando o carregador sinaliza `IncompleteSeriesError`, a tela mostra a abertura e "Faltam retornos de um mês. O gráfico volta depois da próxima atualização dos dados.", sem SVG, e as seções de referências e do combinado continuam visíveis | unitário — `page.test.tsx` e `session-evolution.test.ts` |
| CA11 | Referências: no padrão, as linhas são Carteira Âncora 11,3% a.a., LCI/LCA 9,2% a.a. e CDI 8,8% a.a., com a nota "De jan 2012 a out 2026…"; marcando cada combinação dos dois seletores, as três linhas e a nota seguem a tabela de "Comportamento esperado", e a LCI/LCA não muda ao trocar o imposto | unitário — `backtest-results-section.test.tsx` |
| CA12 | Os valores brutos da Carteira Âncora no app (12,7 e 13,5) são iguais à TIR da fixture de referência arredondada a uma casa (`simulate` + `irr` do núcleo sobre `dados_v1.csv`, de 2012-01 e de 2022-05 até 2026-10) | unitário — `backtest-results.test.ts` (resposta 3 da triagem) |
| CA13 | Piores momentos e combinado: a seção "Nos piores momentos do teste" mostra "−4,9%" (U+2212) e "+3,3%"; o "Combinado da v1" mostra "LCI/LCA líquida (92% do CDI) e CDI", "36 meses, de nov/2026 a out/2029", "nov 2029", o texto do acompanhamento informativo, os dois sinais de hipótese falha e a regra de não mexer | unitário — `page.test.tsx` (RN-18) |
| CA14 | Só leitura: a tela não tem `button` nem `form`, além dos rádios dos seletores, e não tem as palavras "Comprar" nem "Vender" | unitário — `page.test.tsx` (RN-20) |
| CA15 | Ponta a ponta com dados reais: logado, com os retornos da fixture semeados (até 2026-10), `/evolucao` mostra "Mês N de 36. Julgamento em nov 2029." com o `N` do relógio do dia, a frase do gráfico sem mês fechado, sem "valores de exemplo", e trocar "Período" para "Desde mai 2022" e "Imposto" para "Bruto" mostra Carteira Âncora 13,5% a.a. sem recarregar a página | e2e — `tests/e2e/evolution.spec.ts` |
| CA16 | Sessão ausente: sem cookie de sessão, abrir `/evolucao` leva a `/entrar` e nenhum valor das referências nem o mês da janela aparece | e2e — `tests/e2e/evolution.spec.ts` |
| CA17 | Temas e largura: nos temas claro e escuro, `/evolucao` não tem rolagem horizontal em 360 px, 768 px e 1280 px, e passa no teste de acessibilidade existente | e2e — `responsive.spec.ts` e `accessibility.spec.ts`, que já incluem `/evolucao` |
| CA18 | Documentação: `docs/produto/linguagem-e-avisos.md` ganha a linha "Tela Evolução, gráfico com a cota real" com o aviso da cota real; o glossário ganha a tabela "Tela Evolução (SPEC-54)" com os nomes novos; a story 5.3 tem `**Issue:** #54`, os critérios marcados (a CA1 anotada como atendida pelo rótulo direto no fim de cada linha, resposta 2, e a CA5 pela teórica de `buildEvolution`, coberta pela SPEC-18 e pela SPEC-52), os arquivos alterados e as evidências; o smoke deixa de esperar "valores de exemplo" em `/evolucao` | revisão — leitura dos arquivos e `make e2e` |
| CA19 | `make lint`, `make test` e `make e2e` verdes; `EXAMPLE_WINDOW` sai de `apps/web/src/example-data/` sem outro uso restante; sem migração nova e sem mudança em `config/` ou em `packages/core/src/` | `make lint`, `make test`, `make e2e` e `git diff origin/main...HEAD --stat` |

**Casos adversariais não aplicáveis:** ID de outro usuário na URL ou na API — a tela não recebe id; lê só os fechamentos do usuário da sessão, já testado na SPEC-53 (CA10 e CA11); entrada vazia ou inválida — não há campo digitado, só rádios com opções fixas; duplo envio — a tela não cria nem altera dados; abuso de limite — a tela não tem regra com limite de tamanho, quantidade ou frequência.

## Fora de escopo
- Cálculo das séries e da cota real (SPEC-52 e SPEC-53): `buildEvolution`, `realQuota` e `GET /api/evolucao` não mudam.
- Termômetros na tela Sinais (stories 5.4 e 5.7).
- Calcular no app os resultados após IR e taxas, o CDI líquido ou a LCI/LCA (resposta 3 da triagem: valores fixos).
- Tooltip, zoom, seleção de intervalo ou interação com o gráfico.
- Mudar a tela Hoje ou a rota `GET /api/evolucao`.

## Desenho técnico
**Arquivos e módulos:**
- `apps/web/src/server/evolution/session-evolution.ts` (novo): `loadSessionEvolution(now)` — exige sessão (redireciona para `/entrar`), lê retornos, Selic e fechamentos ativos do usuário em paralelo, como `deps.ts`, e chama `buildEvolution`. Em `IncompleteSeriesError`, devolve `{ status: "incomplete", window }` com a janela calculada de `now`; no sucesso, `{ status: "ready", view }`. Outros erros sobem.
- `apps/web/src/server/evolution/evolution.ts`: exporta `evolutionWindow(now)` (a janela que `buildEvolution` já calcula, extraída para uma função usada pelos dois), sem mudar o resultado de `buildEvolution`.
- `apps/web/src/server/evolution/session-evolution.test.ts` (novo): CA10 (com o banco e a sessão simulados por `vi.mock`, como os testes de `session-signal`).
- `apps/web/src/app/(app)/evolucao/page.tsx`: componente de servidor assíncrono com abertura, gráfico ou frase, referências, piores momentos e combinado; deixa de usar `EXAMPLE_WINDOW` e `ExampleNotice`.
- `apps/web/src/app/(app)/evolucao/evolution-chart.tsx` (novo): `EvolutionChart`, SVG puro, sem estado, com a tabela visualmente oculta; a geometria (escalas, vértices, rótulos) fica em funções puras do mesmo arquivo ou de `evolution-chart-geometry.ts`, testáveis sem DOM.
- `apps/web/src/app/(app)/evolucao/evolution-chart.module.css` (novo): estilos das linhas e dos rótulos com `var(--ink)`, `var(--mute)`, `var(--line)`.
- `apps/web/src/app/(app)/evolucao/backtest-results.ts` (novo): `BACKTEST_RESULTS`, a tabela fixa da metodologia, e `WORST_MOMENTS`.
- `apps/web/src/app/(app)/evolucao/backtest-results-section.tsx` (novo, `"use client"`): `BacktestResultsSection` com os dois `Selector` e as três linhas.
- `apps/web/src/app/(app)/screen.module.css`: classe `visuallyHidden`.
- Testes: `evolucao/page.test.tsx` (reescrito, com `vi.mock` de `session-evolution`), `evolution-chart.test.tsx`, `backtest-results-section.test.tsx` (CA11) e `backtest-results.test.ts` (CA12), todos novos menos o primeiro.
- `apps/web/src/example-data/portfolio.ts`: remove `EXAMPLE_WINDOW`.
- `tests/e2e/evolution.spec.ts` (novo, no mesmo modo dos `signals.spec.ts`): CA15 e CA16, usando `seedMonthlyReturns` e `removeMonthlyReturns`. `tests/e2e/smoke.spec.ts`: `/evolucao` entra na lista das telas sem rótulo de exemplo.
- `docs/produto/linguagem-e-avisos.md`, `docs/dominio/glossario.md`, `docs/stories/5.3.tela-evolucao-com-grafico-e-referencias.story.md`.

**Dados:** nenhuma migração nem leitura nova; o carregador lê as mesmas tabelas de `GET /api/evolucao` (`monthly_returns`, `selic_target`, `month_closes` do usuário da sessão).

**Interfaces:**
```ts
// apps/web/src/server/evolution/session-evolution.ts
export type SessionEvolution =
  | { status: "ready"; view: EvolutionView }
  | { status: "incomplete"; window: EvolutionView["window"] };
export function loadSessionEvolution(now?: Date): Promise<SessionEvolution>;

// apps/web/src/server/evolution/evolution.ts
export function evolutionWindow(now: Date): EvolutionView["window"];

// apps/web/src/app/(app)/evolucao/evolution-chart.tsx
export function EvolutionChart(props: { points: EvolutionPoint[] }): JSX.Element;
// só é renderizado com points.length >= 2

// apps/web/src/app/(app)/evolucao/backtest-results.ts
export type BacktestPeriod = "since2012" | "sinceMay2022";
export type TaxMode = "net" | "gross";
export const BACKTEST_RESULTS: Record<BacktestPeriod, {
  label: string;          // "Desde 2012"
  range: string;          // "De jan 2012 a out 2026"
  start: Competence;      // "2012-01", usado no CA12
  portfolio: Record<TaxMode, number>; // 11.3 / 12.7
  cdi: Record<TaxMode, number>;       // 8.8 / 10.0
  lci: number;                        // 9.2, igual nos dois modos
}>;
export const WORST_MOMENTS: { month: number; twelveMonths: number }; // −4.9 e 3.3

// apps/web/src/app/(app)/evolucao/backtest-results-section.tsx
export function BacktestResultsSection(): JSX.Element;
```

**Decisões:**
- A página monta a vista no servidor com `buildEvolution`, num carregador `loadSessionEvolution`, como Hoje e Sinais — mesma montagem do handler, sem ida e volta HTTP. Alternativa descartada: o componente cliente chamar `GET /api/evolucao`, que exige estado de carregamento e duplica a sessão.
- Gráfico como componente próprio da tela em `app/(app)/evolucao/`, não em `components/` — só esta tela tem gráfico de linhas, e `signal-opening.tsx` segue o mesmo padrão. Alternativa descartada: um `LineChart` genérico em `components/`, sem segundo uso que o justifique.
- Quatro séries com três tons: cor e traço (`--ink` e `--mute`, contínua e tracejada) mais o rótulo direto — o documento de telas limita as cores a `--ink`, `--mute` e `--dim`, e o `--dim` claro (`#B8BCC0` sobre branco) fica abaixo do contraste de 3:1 para gráficos. Alternativa descartada: usar `--dim` numa das linhas.
- Equivalente em texto como tabela visualmente oculta com todos os pontos — leitores de tela leem os números do gráfico, e a tela visível continua minimalista. Alternativa descartada: só um `aria-label` com os últimos valores, que perde a série.
- Seletores com padrão "Desde 2012" e "Após IR e taxas" — a régua de julgamento é a LCI/LCA líquida, e a comparação justa é depois dos impostos. Alternativa descartada: padrão "Bruto", que repete o 12,7% da tela atual.
- Os valores de referência ficam fixos em `backtest-results.ts`, copiados da tabela da metodologia, com um teste dos brutos contra a TIR da fixture — resposta 3 da triagem. Alternativa descartada: calcular a partir da fixture, sem o modo com imposto.
- Rótulo direto no fim de cada linha, sem legenda separada — resposta 2 da triagem. Alternativa descartada: legenda separada.
- Série incompleta tratada na própria tela, com a frase no lugar do gráfico e o resto da tela visível — as referências e o combinado não dependem dos retornos. Alternativa descartada: deixar o erro subir para `error.tsx`, que esconde a tela inteira.
- Gráfico só com ao menos um mês fechado além do ponto-base, e a frase antes disso (recomendação da triagem) — o ponto-base sozinho não forma linha. Alternativa descartada: desenhar o eixo com um ponto isolado.
- Julgamento em nov 2029, o mês seguinte ao fim da janela (`end = 2029-10`) (recomendação da triagem) — é o que dizem o documento de telas e a tela atual, e a RN-18 fecha a janela em out/2029. Alternativa descartada: mostrar out 2029.
- Seção "Nos piores momentos do teste" com pior mês −4,9% e pior janela de 12 meses +3,3%, sem seletores (recomendação da triagem) — está no documento de telas, na tela atual e na metodologia, e os valores não são separados por período. Alternativa descartada: remover a seção.
- LCI/LCA com o mesmo valor nos dois modos de imposto (recomendação da triagem) — a tabela da metodologia traz um só e a RN-15 diz que LCI e LCA são isentas. Alternativa descartada: esconder a linha no modo sem imposto.
- Cota real sem valores: a linha e o rótulo dela não aparecem, e a linha para onde os valores param (recomendação da triagem) — a SPEC-53 define `null` onde a cota não é calculável e manda não inventar valor. Alternativa descartada: repetir o último valor ou desenhar zero.
- Retirar o aviso "valores de exemplo" da tela (recomendação da triagem) — a `linguagem-e-avisos.md` o exige só com dados de exemplo. Alternativa descartada: manter o aviso até o primeiro mês fechado.
- Aviso da cota real junto do gráfico, só quando a linha dela aparece, com a linha nova na `linguagem-e-avisos.md` (recomendação da triagem) — a SPEC-53 deixou esse aviso para esta issue. Alternativa descartada: não avisar.
- Combinado da v1 com régua "LCI/LCA líquida (92% do CDI) e CDI", janela de nov/2026 a out/2029, julgamento, os dois sinais de hipótese falha e a regra de não mexer (recomendação da triagem) — é o "Como a v1 é julgada" da metodologia, que cobre o "quando revisar" da RF-43. Alternativa descartada: manter o texto atual e acrescentar só a data do julgamento.
- Nomes em inglês (registrados no glossário): `loadSessionEvolution`, `SessionEvolution`, `evolutionWindow`, `EvolutionChart`, `BACKTEST_RESULTS`, `BacktestPeriod` (`since2012`, `sinceMay2022`), `TaxMode` (`net`, `gross`), `WORST_MOMENTS`, `BacktestResultsSection`. Alternativa descartada: `ReferenceResults`, que se confunde com o script de referência da SPEC-18.

**Fontes da documentação:**
- next 16.4.6 (faixa `^16.4.6`) — sem doc consultada: a página usa só componente de servidor assíncrono, `headers()` e `redirect()`, no mesmo padrão de `session-signal.ts` e `sinais/page.tsx`; "não verificada" nesta sessão.
- react 19 (faixa `^19.3.1`) — `useState` no componente cliente dos seletores, como `Selector.test.tsx`; "não verificada".
- SVG — sem biblioteca de gráficos (regra da story); elementos `svg`, `path`/`polyline`, `line` e `text` do padrão.
- gh 2.105.0 — o desenho não usa o `gh`; nenhuma ajuda consultada.

**ADR:** nenhum.

## Testes
- `evolucao/page.test.tsx` (jsdom, com `vi.mock("../../../server/evolution/session-evolution")`): CA1, CA2, CA5 (aviso), CA10, CA13 e CA14, com vistas montadas no teste; nomes citando RN-16, RN-17, RN-18 e RN-20 onde couber (ex.: `"RN-18: mês da janela e julgamento em nov 2029"`).
- `evolucao/evolution-chart.test.tsx` (jsdom): CA3 a CA9, com os pontos do exemplo da SPEC-53 e variações; confere atributos `d`/`points`, `stroke`, `stroke-dasharray`, posições dos rótulos e a tabela oculta.
- `evolucao/backtest-results-section.test.tsx` (jsdom, `userEvent`): CA11, nas quatro combinações.
- `evolucao/backtest-results.test.ts`: CA12, com `simulate`, `irr` e `loadMethodology` do núcleo sobre a fixture lida pelos carregadores de `packages/core/test/fixtures/reference.ts`.
- `server/evolution/session-evolution.test.ts`: CA10 (o carregador devolve `incomplete` com a janela de `now`) e o redirecionamento sem sessão.
- `tests/e2e/evolution.spec.ts`: CA15 e CA16; `responsive.spec.ts` e `accessibility.spec.ts` existentes cobrem o CA17; `smoke.spec.ts` ajustado (CA18).
- Comandos: `make test`, `make lint` e `make e2e`.

## Passos de produção
nenhum.

## Riscos e dúvidas
- Hoje (2026-11-25) não há mês fechado na janela: a tela real mostra só a frase no lugar do gráfico, e o gráfico com as quatro séries só se verifica com vistas montadas nos testes de componente. O e2e não injeta relógio nem retornos de nov/2026.
- O teste do CA12 importa os carregadores de fixture de `packages/core/test/`. Se o `tsconfig` ou o lint do `apps/web` recusarem o caminho, o implementador lê o CSV no próprio teste, sem mudar a fixture; os valores do núcleo continuam conferidos em `packages/core/test/tracking.test.ts`.
- Com muitos meses (até 38 pontos depois da janela), as linhas ficam densas em 360 px; a spec não pede reduzir pontos.

## Histórico
- 2026-11-25: criação.
- 2026-11-26: aprovada.
