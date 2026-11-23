# SPEC-45: adiciona a tela Carteira com blocos expansíveis e a divisão do risco

**Issue:** #45 · **PRD:** F2 (RF-10, RF-12, RF-13) · **Classe:** implementacao-simples · **Tamanho:** M
**Status:** aprovada · **Atualizada em:** 2026-11-23

## Contexto
A F2 pede ver os blocos da carteira com valor, peso, alvo e desvio (RF-10, RN-02, RN-11), as posições fora da estratégia (RF-12) e a divisão do risco (RF-13, RN-19). A #44 gravou as posições reais e ligou só a seção "Posições" da Carteira; blocos e risco ainda vêm de `apps/web/src/example-data/portfolio.ts`, e a seção "Fora da estratégia" da Carteira ficou para esta issue. O núcleo já soma por classe (`groupByClass`), calcula o desvio por bloco (`deviations`), o sinal dos juros (`cycleState`) e os pesos efetivos (`effectiveWeights`). A divisão do risco com os pesos atuais do usuário é a #57.

## Objetivo
A tela `/carteira` passa a mostrar os blocos, os ativos, o desvio e a seção "Fora da estratégia" a partir das posições gravadas e do sinal dos juros real, e a divisão do risco com os valores de referência da v1, sem nenhum dado de exemplo.

## Comportamento esperado

**Mês do sinal.** `fim` = mês anterior ao mês de hoje em `America/Sao_Paulo` (RN-03). O estado é `cycleState(série, fim)` e vale para o mês corrente (RN-04). Os alvos são `effectiveWeights(metodologia, estado)` (RN-05).

**Situações da tela:**

| Situação | Abertura | Blocos | Risco | Fora da estratégia |
|---|---|---|---|---|
| Sem nenhuma posição gravada | "R$ 0,00" e a chamada "Informe suas posições para começar →" (link para `/carteira/posicoes`) | quatro blocos com "R$ 0,00", sem barra e sem a linha de peso/alvo/desvio; abertos mostram o papel e "Nenhum ativo neste bloco." | igual às outras situações | não aparece |
| Só posições fora da estratégia (soma das classes = 0) | igual à linha anterior | igual à linha anterior | igual | aparece |
| Com posições em classe | total das classes e "4 blocos. Toque em um para ver os ativos." | ver "Blocos" abaixo | igual | aparece se houver |

**Abertura.** O valor grande é a soma das posições **com classe** (`groupByClass().byClass`); as posições fora da estratégia não entram no total nem nos pesos (RN-13), e aparecem só na seção própria.

**Blocos (RF-10).** Ordem fixa: Âncora, Inflação, Brasil, Mundo (RN-02, `getBlocks`). Cada bloco, fechado:
- nome e valor (`formatBRL`);
- `AllocationBar` com peso atual e alvo;
- a linha `"<atual> · alvo <alvo> · <desvio>"`, com atual e alvo em `formatPercent` (uma casa decimal, sem casa quando inteira, como hoje: "38,1% · alvo 40%") e o desvio:
  - `"−1,9 pp"` ou `"+3,3 pp"` (uma casa, sinal tipográfico de menos `−`), quando `|desvio| ≥ 0,5 pp`;
  - `"no alvo"`, quando `|desvio| < 0,5 pp` (RN-11; `Deviation.onTarget`). O limite 0,5 pp é **exclusivo**: desvio de exatamente 0,5 pp ou −0,5 pp mostra o número, não "no alvo".

Aberto (`ExpandableBlock`): o papel do bloco em uma frase (os mesmos textos de hoje em `example-data/portfolio.ts`, movidos para a tela) e uma `ListRow` por posição com classe do bloco, na ordem em que o repositório devolve: rótulo `"<código> · <descrição>"` (só o código quando a descrição é vazia) e valor `"<R$> · <peso>"`, com o peso da posição sobre o total das classes. Bloco sem posição: "Nenhum ativo neste bloco.". Um bloco aberto por vez, como hoje.

**Sinal fora.** O bloco Brasil mostra alvo 0% (a linha fica `"<atual> · alvo 0% · <desvio>"`, com o desvio contra 0) e, abaixo dela, a frase "Fora pela regra dos juros. O valor fica na Âncora." A Âncora mostra o alvo somado (60% na v1).

**Sinal indisponível.** Quando a série da Selic gravada não cobre o último dia de `fim` (inclui série vazia; mesmo critério do bloqueio "Juros desatualizados" de RN-23), a tela usa os alvos-base (`effectiveWeights(m, "inside")`) e mostra, no topo da seção "Blocos", a nota "Sinal dos juros indisponível. Os alvos mostrados são os da metodologia, sem a regra dos juros." A tela não bloqueia nem esconde os alvos.

**De onde vem o risco (RF-13, RN-19 primeira versão).** Frase-resumo "Com os pesos-alvo, de onde vem a oscilação da carteira." e três linhas com barra: "Âncora e Inflação" 6%, "Brasil" 43%, "Mundo" 52%; depois a linha "Volatilidade estimada" "3,7% a.a.". Abaixo, a nota "Valores de referência da v1, com os pesos-alvo." O aviso "Brasil ou Mundo responde por mais de 70% do risco. É sinal de revisão." aparece só quando a parte de Brasil ou de Mundo é **maior** que 70% (70% exatos não avisa); com os valores de referência da v1 ele não aparece. Esta seção não depende das posições nem do sinal.

**Posições.** Fica como a #44 deixou.

**Fora da estratégia (RF-12).** Depois de "Posições", a Carteira reaproveita `OutsideStrategyList` da #44, sem `onMap`: cada "Mapear" leva a `/carteira/posicoes`. Sem posição de classe nula, a seção não aparece.

**Rótulo de exemplo.** A Carteira deixa de mostrar `ExampleNotice` ("valores de exemplo").

## Critérios de aceite
| ID | Critério | Verificação |
|---|---|---|
| CA1 | RN-02, RN-11: `summarizePortfolio` com a carteira de exemplo de `docs/dominio/vetores-de-teste.md` e os pesos-alvo devolve, por bloco, o valor em centavos e o desvio da tabela de RN-11 dos vetores, arredondado a uma casa (Âncora 38,1% e −1,9 pp; Inflação 20,1% e `onTarget = true`; Brasil 18,4% e −1,6 pp; Mundo 23,3% e +3,3 pp), e o total das classes | unitário (`packages/core`) |
| CA2 | RN-13: posições com `assetClass = null` não entram em `totalCents`, nos valores dos blocos nem nos pesos; com só posições fora da estratégia (ou lista vazia), `totalCents = 0` e `deviations = null`, sem lançar erro | unitário (`packages/core`) |
| CA3 | `summarizePortfolio` devolve o peso de cada posição com classe sobre o total das classes (ex.: 12.000.000 de 47.200.000 → 0,254…) e `null` para as fora da estratégia e quando o total é 0 | unitário (`packages/core`) |
| CA4 | RN-11, limite: desvio de bloco de −0,49 pp mostra "no alvo"; de exatamente +0,5 pp e −0,5 pp mostra "+0,5 pp" e "−0,5 pp" | unitário (`packages/core` para `onTarget`, componente para o texto) |
| CA5 | Com posições gravadas e sinal dentro, a Carteira mostra o total das classes, "4 blocos. Toque em um para ver os ativos.", a linha "atual · alvo · desvio" de cada bloco com os valores calculados e, ao abrir um bloco, o papel e as posições com código, descrição, valor e peso; abrir outro bloco fecha o anterior | unitário (`page.test.tsx`, com repositório e série falsos) |
| CA6 | RN-04, RN-05: com a série da Selic indicando sinal fora em `fim`, o bloco Brasil mostra "alvo 0%" e a frase "Fora pela regra dos juros. O valor fica na Âncora.", e a Âncora mostra "alvo 60%" | unitário (`page.test.tsx`) |
| CA7 | Com a série vazia, ou com o último ponto antes do último dia de `fim`, a Carteira mostra a nota "Sinal dos juros indisponível…" e os alvos-base (Âncora 40%, Brasil 20%); com o último ponto exatamente no último dia de `fim`, a nota não aparece | unitário (`page.test.tsx`) |
| CA8 | Sem posição gravada: "R$ 0,00", a chamada "Informe suas posições para começar →" com link para `/carteira/posicoes`, quatro blocos com "R$ 0,00" e nenhuma barra nem linha de desvio; com só posições fora da estratégia, o mesmo nos blocos e a seção "Fora da estratégia" visível | unitário (`page.test.tsx`) |
| CA9 | RN-19: a seção "De onde vem o risco" mostra 6%, 43% e 52% para Âncora e Inflação, Brasil e Mundo, "3,7% a.a." e a nota "Valores de referência da v1, com os pesos-alvo.", sem o aviso de 70% | unitário (`page.test.tsx`) |
| CA10 | RN-19, limite: `riskConcentration` devolve os blocos com parte **maior** que 0,70 (`brazil` com 0,71 entra; `world` com 0,70 não entra); com os valores de referência devolve lista vazia | unitário (`packages/core`) |
| CA11 | RF-12: com posição de classe nula gravada, a Carteira mostra a seção "Fora da estratégia" com código, valor, o detalhe "Sem classe pela regra" ou "Fora da estratégia, por você" e "Mapear" apontando para `/carteira/posicoes`; sem ela, a seção não existe | unitário (`page.test.tsx`) |
| CA12 | A Carteira não mostra mais "valores de exemplo" nem importa `EXAMPLE_BLOCKS`/`EXAMPLE_TOTAL_CENTS` | unitário (`page.test.tsx`) e revisão do diff |
| CA13 | Ponta a ponta: depois de gravar `BOVA11` R$ 1.000 e `LFTS11` R$ 3.000 em `/carteira/posicoes`, a Carteira mostra "R$ 4.000,00", o bloco Brasil com "25%" e, aberto, a linha `BOVA11` com "R$ 1.000,00 · 25%", nos temas claro e escuro | e2e (`tests/e2e/portfolio.spec.ts`) |

## Fora de escopo
- Divisão do risco com os pesos atuais e a covariância calculada (#57).
- Sinais reais na tela Sinais (#49) e o aviso de mudança da Selic dentro do mês (RN-21).
- Botão "Sincronizar" do Open Finance (F11).
- Mapear direto na Carteira: "Mapear" só leva ao editor de posições.
- Aviso de posições antigas (RN-14) e de posições pendentes na Carteira: é da tela Hoje (RN-23).

## Desenho técnico
**Arquivos e módulos:**
- `packages/core/src/portfolio.ts` (novo): `summarizePortfolio`, `riskConcentration`, `REFERENCE_RISK_V1`. Exportados em `packages/core/src/index.ts`.
- `packages/core/src/portfolio.test.ts` (novo): CA1 a CA4 e CA10, com nomes citando RN-02, RN-11, RN-13 e RN-19.
- `apps/web/src/server/market-data/selic-target.ts`: nova `readSelicSeries(db)`.
- `apps/web/src/server/portfolio/session-portfolio.ts` (novo): `loadSessionPortfolio()`, que junta posições da sessão, série da Selic, metodologia e relógio, e devolve os dados prontos para a tela.
- `apps/web/src/app/(app)/carteira/page.tsx`: lê `loadSessionPortfolio`, tira `ExampleNotice` e os dados de exemplo, monta abertura, risco e "Fora da estratégia".
- `apps/web/src/app/(app)/carteira/portfolio-blocks.tsx`: troca `ExampleBlock` por um tipo próprio (`PortfolioBlockView`), com o texto do desvio, "no alvo", a frase do sinal fora e o estado sem posição.
- `apps/web/src/app/(app)/carteira/block-roles.ts` (novo): os quatro papéis de bloco (texto de interface).
- `apps/web/src/app/(app)/carteira/page.test.tsx`: reescrito para CA5 a CA9, CA11 e CA12.
- `apps/web/src/example-data/portfolio.ts`: remover `EXAMPLE_BLOCKS` e `EXAMPLE_TOTAL_CENTS` se mais nenhuma tela os usar (conferir com `grep`); senão, ficam.
- `tests/e2e/portfolio.spec.ts` (novo): CA13.
- `docs/stories/4.2.carteira-blocos-e-risco.story.md` (novo, a partir de `_modelo.story.md`) e `docs/dominio/glossario.md` (termos abaixo).

**Dados:** sem migração. Leitura de `selic_target` (já existe) e de `positions` (#44).

**Interfaces:**
- `summarizePortfolio(positions: readonly Position[], weights: Readonly<Record<AssetClass, number>>, methodology: Methodology): PortfolioSummary`, com
  `PortfolioSummary = { totalCents: Cents; blockValues: Record<BlockId, Cents>; deviations: Deviations | null; positionWeights: readonly (number | null)[] }`. `positionWeights[i]` corresponde a `positions[i]`. Usa `groupByClass` e `deviations` por dentro; `deviations = null` quando `totalCents = 0`.
- `REFERENCE_RISK_V1: Readonly<{ shares: Record<RiskGroup, number>; volatility: number }>`, com `RiskGroup = "anchorInflation" | "brazil" | "world"` e os valores 0,06 / 0,43 / 0,52 e 0,037 (RN-19, `docs/metodologia/carteira-ancora-v1.md`).
- `riskConcentration(shares: Readonly<Record<RiskGroup, number>>): readonly ("brazil" | "world")[]` — os grupos com parte > 0,70.
- `readSelicSeries(db: Database): Promise<SelicSeries>` — todos os pontos em ordem crescente de data, com `value` convertido de `numeric` para `number`.
- `loadSessionPortfolio(now?: Date)` — devolve `{ positions: PositionDto[]; updatedAt; summary: PortfolioSummary; weights; signal: "inside" | "outside" | "unavailable" }`. `fim = addMonths(competenceFromDate(civilDateInSaoPaulo(now)), -1)`; `unavailable` quando a série está vazia ou o último ponto é anterior a `lastDay(fim)`.

**Termos novos no glossário:** resumo da carteira → `PortfolioSummary` / `summarizePortfolio`; valor do bloco → `blockValues`; peso da posição → `positionWeights`; grupo de risco → `RiskGroup` (`anchorInflation`, `brazil`, `world`); divisão do risco de referência → `REFERENCE_RISK_V1`; concentração de risco → `riskConcentration`; sinal indisponível → `"unavailable"`.

**Decisões:**
- Conteúdo e comportamento seguem a seção "2. Carteira" de `docs/ux/telas-e-navegacao.md`: bloco fechado com nome, valor, barra e "atual · alvo · desvio"; aberto com o papel e os ativos; um aberto por vez; "no alvo" com `|desvio| < 0,5 pp` (recomendação da triagem). Alternativa descartada: manter o componente de exemplo sem mudar os textos.
- Com o sinal fora, o Brasil mostra alvo 0% e a frase "Fora pela regra dos juros. O valor fica na Âncora.", com os pesos de `effectiveWeights` (recomendação da triagem). Alternativa descartada: mostrar sempre os alvos-base.
- Sinal indisponível: alvos-base e uma nota, sem bloquear a tela (recomendação da triagem). Esta spec define "indisponível" como a série não cobrir o último dia de `fim`, o mesmo critério do bloqueio "Juros desatualizados" (RN-23), para a Carteira e a tela Hoje nunca discordarem do estado. Alternativa descartada: esconder os alvos; e calcular o sinal com uma série desatualizada.
- Sem posições: blocos com R$ 0 e a chamada "Informe suas posições para começar →", sem barras (recomendação da triagem). Alternativa descartada: manter os dados de exemplo.
- Divisão do risco com os valores de referência da v1 (6%, 43%, 52%; 3,7% a.a.), marcados "com os pesos-alvo", e o aviso de 70% (recomendação da triagem). Os valores ficam como constante no núcleo (`REFERENCE_RISK_V1`), ao lado da regra do aviso, porque não estão em `config/metodologia-v1.json` e esse arquivo não pode mudar. Alternativa descartada: calcular com os pesos atuais (é a #57).
- Soma por bloco, peso da posição e desvio no `packages/core`, com testes que citam RN-02, RN-11 e RN-13; a web só lê e formata (recomendação da triagem). `summarizePortfolio` reaproveita `groupByClass` e `deviations` em vez de duplicar a conta. Alternativa descartada: calcular na tela.
- Total e pesos só com as posições com classe — RN-13 já tira as de classe nula de `atual`, e assim os pesos dos quatro blocos somam 100%. Alternativa descartada: somar as fora da estratégia no total, o que faria os blocos não fecharem 100%.
- Ler a série inteira da Selic (cerca de 6 mil linhas desde 2010) a cada render da Carteira. É uma consulta simples por chave primária; otimizar fica para quando medir lento. Alternativa descartada: guardar o estado do sinal numa tabela, o que exige um job e uma migração fora do tamanho desta issue.

**Fontes da documentação:**
- next ^16.4.6 e react ^19.3.1 — não consultadas: a issue não usa API nova (página de servidor assíncrona e componente cliente com `useState`, como hoje).
- drizzle-orm — não consultada: `readSelicSeries` repete o padrão de `select().from(selicTarget).orderBy(...)` já usado em `selic-job.ts`.
- `gh` — não citado no desenho técnico.

**ADR:** nenhum.

## Testes
- `make test`: `packages/core/src/portfolio.test.ts` (CA1–CA4, CA10, com a carteira dos vetores); `apps/web/src/app/(app)/carteira/page.test.tsx` (CA5–CA9, CA11, CA12), com `loadSessionPortfolio` falso ou com repositório e série falsos e `now` fixo; um teste de `loadSessionPortfolio` para o critério de `unavailable` (último ponto no dia `lastDay(fim)` → disponível; um dia antes → indisponível; série vazia → indisponível) e para `fim` na virada do ano (hoje em janeiro → `fim` em dezembro do ano anterior).
- `make e2e`: `tests/e2e/portfolio.spec.ts` (CA13), nos dois temas, como `positions.spec.ts`.
- `make lint` verde.

## Passos de produção
nenhum.

## Riscos e dúvidas
- O banco de e2e pode não ter série da Selic; aí o CA13 roda com o sinal indisponível, o que não muda o valor nem o peso conferidos (a nota aparece, o Brasil continua com alvo 20%).
- `formatPercent` arredonda a uma casa; os números da linha do bloco podem não somar exatamente o desvio mostrado (38,1% − 40% = −1,9 pp, mas 38,14% − 40% = −1,86 → "−1,9 pp"). O desvio mostrado vem de `deviationPp`, não da subtração dos números arredondados.

## Histórico
- 2026-11-22: criação.
- 2026-11-23: aprovada.
