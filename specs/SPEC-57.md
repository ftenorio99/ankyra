# SPEC-57: adiciona a divisão do risco com os pesos atuais

**Issue:** #57 · **PRD:** F2 (RF-13, RN-19; item 30 do fatiamento, M5) · **Fonte do escopo:** `docs/stories/5.6.divisao-do-risco-com-pesos-atuais.story.md` · **Classe:** implementacao-simples · **Tamanho:** M
**Status:** aprovada · **Atualizada em:** 2026-11-25

## Contexto
A RF-13 pede mostrar de onde vem a oscilação da carteira (RN-19). A #45 (SPEC-45) entregou a primeira versão da RN-19: a seção "De onde vem o risco" da tela `/carteira` mostra os valores de referência da v1 (6%, 43%, 52%; 3,7% a.a.), marcados "com os pesos-alvo" (`REFERENCE_RISK_V1` em `packages/core/src/portfolio.ts`). A RN-19 deixa o cálculo com os pesos atuais do usuário para uma story posterior: a story 5.6, que esta issue entrega. Os retornos mensais por classe já estão em `monthly_returns` (#25, SPEC-52) e as posições, em `positions` (#44).

## Objetivo
A seção "De onde vem o risco" da Carteira passa a mostrar a divisão do risco e a volatilidade calculadas com os pesos atuais da carteira do usuário e a covariância dos retornos mensais desde jan/2012, dizendo com quais pesos foi calculada, e volta aos valores de referência da v1 quando não dá para calcular.

## Comportamento esperado

**Pesos atuais (RN-13).** Peso de cada classe = valor das posições da classe ÷ total das posições **com classe**. As posições fora da estratégia (classe nula) não entram no total nem nos pesos. O sinal dos juros não muda esses pesos: eles são o que a carteira tem, não o alvo.

**Janela da covariância (RN-19).**
- `fim` = mês anterior ao mês de hoje em `America/Sao_Paulo` (RN-03), o mesmo `fim` da Carteira.
- Entram só as competências em que as **seis** classes têm retorno gravado. Competência com alguma classe faltando é tratada como ausente.
- A janela começa em `2012-01` (inclusivo) e termina na **maior** competência presente que seja ≤ `fim` (inclusivo). Competências antes de `2012-01` ou depois de `fim` são ignoradas. Assim, o mês final incompleto fica de fora sem impedir o cálculo.
- Se `2012-01` não estiver presente, ou se faltar qualquer competência entre `2012-01` e o fim da janela (buraco no meio), não há cálculo: vale a situação "sem retornos" abaixo.
- A janela precisa de ao menos 2 competências (covariância amostral, divisor `n − 1`); com menos, também é "sem retornos".
- Uma série parada (último mês completo bem antes de `fim`, sem buraco) é aceita: a janela termina nesse mês, e a nota da tela mostra o mês final.

**Cálculo (RN-19).** `Σ` = covariância amostral dos retornos mensais da janela (divisor `n − 1`), na ordem de `ASSET_CLASSES`. Para os pesos `w`:
- variância mensal da carteira `v = wᵀ Σ w`; volatilidade anual = `√v × √12`;
- parte da classe `i` = `w[i] × (Σw)[i] / v`; as seis partes somam 1 (100%);
- partes por grupo, como na SPEC-45: `anchorInflation` = Âncora + Inflação (`CDI` + `IMAB5`), `brazil` = classes do bloco Brasil da metodologia, `world` = `GLOBAL` (blocos de `getBlocks`);
- contribuição absoluta do grupo = parte × volatilidade anual; as três somam a volatilidade (é a leitura da CA2 da story, pela resposta A da triagem).
- Uma parte pode ser **negativa** (classe que reduz a oscilação, por covariância negativa com o resto). O valor fica como sai da conta, sem truncar; as partes continuam somando 100%.
- Se `v ≤ 0` (carteira sem oscilação na janela), não há cálculo: vale a situação "sem retornos" abaixo.
- O cálculo usa a precisão total. O arredondamento para duas casas vale só para a exibição (ver "Formato").

**Situações da seção "De onde vem o risco":**

| Situação | Frase-resumo | Linhas e volatilidade | Nota | Aviso de 70% |
|---|---|---|---|---|
| Com os pesos atuais (há posição com classe e a janela vale) | "Com os pesos atuais da sua carteira, de onde vem a oscilação." | as três partes calculadas e a volatilidade calculada | "Calculado com os pesos atuais e os retornos mensais de jan 2012 a `<mês final>`." (mês final com `formatCompetence`, ex.: "out 2026") | sobre as partes calculadas |
| Sem posição com classe (nenhuma posição, ou só fora da estratégia) | "Com os pesos-alvo, de onde vem a oscilação da carteira." (a de hoje) | 6%, 43%, 52% e "3,7% a.a." (as de hoje) | "Valores de referência da v1, com os pesos-alvo." e, logo depois, "Informe suas posições para ver a divisão com os pesos da sua carteira." | sobre os valores de referência (não aparece) |
| Há posição com classe, mas sem retornos (janela não vale, ou `v ≤ 0`) | a de hoje | as de hoje | "Valores de referência da v1, com os pesos-alvo." e, logo depois, "Faltam retornos mensais desde jan 2012 para calcular com os pesos da sua carteira." | sobre os valores de referência (não aparece) |

A seção nunca mostra erro nem bloqueia a tela. Quando as duas faltas acontecem juntas (sem posição e sem retornos), vale a frase "Informe suas posições…".

**Formato das linhas com os pesos atuais.** Rótulos e ordem como hoje ("Âncora e Inflação", "Brasil", "Mundo"). Cada parte em `formatPercent(parte × 100)` com **duas casas decimais** (ex.: "42,46%"), sem casas a mais quando o valor é inteiro (ex.: "102%"); a volatilidade no mesmo formato + " a.a." (ex.: "3,69% a.a."). Valor que arredonda para 0,00, positivo ou negativo, mostra "0%" (nunca "−0%"). Parte negativa que não arredonda para zero mostra o sinal tipográfico ("−1,30%"). A largura da barra é a parte limitada a [0%, 100%]: parte negativa tem barra vazia; parte acima de 100% tem barra cheia. O `aria-label` da barra mostra o mesmo texto da linha. As linhas de referência (6%, 43%, 52%) seguem o formato de hoje, com a RN-19 como está.

**Aviso de 70% (RN-19).** "Brasil ou Mundo responde por mais de 70% do risco. É sinal de revisão." aparece quando a parte de Brasil ou de Mundo **calculada** é maior que 0,70 (`riskConcentration`, limite exclusivo da SPEC-45: 0,70 exato não avisa). O aviso não depende do texto arredondado: 0,7004 aparece como "70,04%" e avisa, e 0,70 exato não avisa.

**O resto da Carteira** (abertura, blocos, sinal dos juros, posições, fora da estratégia) fica como a #45 deixou.

## Critérios de aceite
| ID | Critério | Verificação |
|---|---|---|
| CA1 | RN-19, vetor com os pesos-alvo: com os retornos de `packages/core/test/fixtures/dados_v1.csv` (178 meses, `2012-01` a `2026-10`) e os pesos-alvo da v1, `riskBreakdown` devolve as partes `anchorInflation` 0,05619, `brazil` 0,42456 e `world` 0,51925 (tolerância ±0,00005) e volatilidade 0,03695 a.a. (±0,00005). A RN-19 cita 6%, 43%, 52% e 3,7% como referência para esses pesos; a fórmula não dá esses valores, e a RN-19 não muda nesta issue (ver "Riscos e dúvidas") | unitário (`packages/core`) |
| CA2 | RN-19: as seis partes por classe somam 1 e as contribuições absolutas dos três grupos (parte × volatilidade) somam a volatilidade, com tolerância 1e-9, no vetor da CA1 e com a carteira de exemplo dos vetores (180.000 / 95.000 / 40.000 / 25.000 / 22.000 / 110.000) | unitário (`packages/core`) |
| CA3 | RN-19, agrupamento: `anchorInflation` é a soma das partes de `CDI` e `IMAB5`, `brazil` a de `IBOV`, `IMAB5P` e `IRFM`, e `world` a de `GLOBAL` | unitário (`packages/core`) |
| CA4 | RN-13: `currentClassWeights` divide o valor de cada classe pelo total das posições com classe, ignora as de classe nula (somam zero no total) e devolve `null` sem posição com classe ou com lista vazia; os pesos somam 1 | unitário (`packages/core`) |
| CA5 | RN-19, janela: `riskCovariance` usa de `2012-01` até a maior competência completa ≤ `fim`; competências antes de `2012-01` e depois de `fim` não entram; a última competência sem uma das classes fica fora sem impedir o cálculo (`to` é a anterior) | unitário (`packages/core` para a janela, `session-portfolio` para a montagem das competências completas a partir das linhas) |
| CA6 | RN-19, borda da janela: devolve `null` quando falta `2012-01`, quando falta uma competência no meio (ex.: `2015-06`) ou uma classe numa competência do meio, quando a janela tem só 1 competência e quando não há competência ≤ `fim` | unitário (`packages/core` e `session-portfolio`) |
| CA7 | RN-19, borda do cálculo: `riskBreakdown` devolve `null` quando `wᵀΣw ≤ 0` (ex.: covariância toda zero) e lança `RangeError` para peso negativo, não finito ou pesos cuja soma difere de 1 por mais de 1e-9 | unitário (`packages/core`) |
| CA8 | RN-19, parte negativa: com uma covariância sintética em que `CDI` e `GLOBAL` têm covariância negativa e pesos 0,05 / 0,95, a parte de `anchorInflation` sai negativa, sem truncar, e as partes somam 1 | unitário (`packages/core`) |
| CA9 | Com posições com classe e retornos completos, a Carteira mostra "Com os pesos atuais da sua carteira, de onde vem a oscilação.", as três partes e a volatilidade calculadas, com duas casas, e a nota "Calculado com os pesos atuais e os retornos mensais de jan 2012 a out 2026." (com `to = 2026-10`); não mostra "Valores de referência da v1" | unitário (`page.test.tsx`) |
| CA10 | Sem posição com classe (lista vazia e só fora da estratégia), a Carteira mostra os valores de referência (6%, 43%, 52%, "3,7% a.a."), a nota de referência e "Informe suas posições para ver a divisão com os pesos da sua carteira."; com posição com classe e sem retornos, os mesmos valores e "Faltam retornos mensais desde jan 2012 para calcular com os pesos da sua carteira." | unitário (`page.test.tsx`) |
| CA11 | Formato com duas casas: parte −0,00004 e +0,00004 mostram "0%"; parte −0,0130 mostra "−1,30%" com barra de largura 0%; parte 0,4246 mostra "42,46%"; parte 1,02 mostra "102%" com barra de 100% | unitário (`page.test.tsx` ou teste do componente da linha) |
| CA12 | RN-19, limite do aviso com os pesos atuais: parte de Brasil 0,7004 mostra o aviso; partes de 0,70 exato em Mundo e 0,69 em Brasil não mostram | unitário (`page.test.tsx`) |
| CA13 | `buildPortfolio` devolve a divisão com os pesos atuais igual a com os pesos da carteira, com o sinal dentro, fora e indisponível (o sinal não muda os pesos do risco) | unitário (`session-portfolio.test.ts`) |
| CA14 | Ponta a ponta: com os retornos de `dados_v1.csv` gravados no banco do e2e e as posições `BOVA11` R$ 1.000 e `LFTS11` R$ 3.000, a Carteira mostra "Com os pesos atuais da sua carteira…", as três partes e a volatilidade com duas casas, iguais aos valores que `riskBreakdown` devolve para essas posições (o teste calcula o esperado pelo núcleo, sem valor digitado), o aviso de 70% quando a parte de Brasil passa de 0,70, nos temas claro e escuro | e2e (`tests/e2e/portfolio.spec.ts`) |
| CA15 | Ponta a ponta, sem retornos gravados: com as mesmas posições, a Carteira mostra 6%, 43%, 52%, "3,7% a.a." e "Faltam retornos mensais desde jan 2012 para calcular com os pesos da sua carteira.", sem erro | e2e (`tests/e2e/portfolio.spec.ts`) |
| CA16 | Ponta a ponta, sessão ausente (adversarial): `/carteira` aberta sem sessão redireciona para `/entrar` e não mostra a seção "De onde vem o risco" | e2e (`tests/e2e/portfolio.spec.ts`) |
| CA17 | Soma das partes mostradas: com os pesos-alvo do vetor da CA1, as três partes arredondadas para duas casas (`anchorInflation`, `brazil`, `world`) somam entre 99,99% e 100,01%. O teste fixa esse intervalo em vez de forçar 100,00%, porque a soma arredondada pode fugir de 100% em uma casa decimal (ver "Riscos e dúvidas") | unitário (`page.test.tsx`, com o formato da CA11) |
| CA18 | Cada teste novo do núcleo cita `RN-19` (ou `RN-13`) no nome; `make lint`, `make test` e `make e2e` verdes | `make lint`, `make test`, `make e2e` |

**Casos adversariais não aplicáveis:** ID de outro usuário na URL ou na API — a tela lê só as posições da sessão, sem ID na URL, e esta issue não cria rota de API; entrada vazia ou inválida — o fluxo não recebe dado digitado (as posições são gravadas pelo editor da #44, que já cobre esse caso); duplo envio — o fluxo só lê; abuso de limite — o limite de 70% é uma regra de exibição sobre dado calculado, não um limite de tamanho, quantidade ou frequência de entrada.

## Fora de escopo
- Mudar a RN-19 em `docs/dominio/regras-de-negocio.md`, os valores de referência da v1 ou `config/metodologia-v1.json` (imutáveis; a RN-19 segue como está, por decisão do usuário). `REFERENCE_RISK_V1` continua como está.
- Mostrar a divisão com os pesos-alvo calculada a partir dos retornos gravados (a referência continua sendo a constante).
- Partes por classe na tela (só os três grupos aparecem; `classShares` fica no retorno do núcleo para os testes).
- Divisão do risco em outra tela (Hoje, Sinais) ou na API.
- Buscar ou completar retornos mensais que faltem: é dos jobs da #25.

## Desenho técnico
**Arquivos e módulos:**
- `packages/core/src/portfolio.ts`: novas `currentClassWeights`, `riskCovariance`, `riskBreakdown`, a constante `RISK_WINDOW_START` e os tipos `Covariance` e `RiskBreakdown`. Exportados em `packages/core/src/index.ts`.
- `packages/core/test/portfolio.test.ts`: CA1 a CA8, com o vetor lido por `loadReturns()` de `packages/core/test/fixtures/reference.ts` (sem alterar a fixture nem `docs/dominio/vetores-de-teste.md`).
- `apps/web/src/server/portfolio/session-portfolio.ts`: `buildPortfolio` recebe as linhas de retorno e devolve o campo `risk`; `loadSessionPortfolio` lê `readMonthlyReturns(db, RISK_WINDOW_START, fim)` (já existe em `apps/web/src/server/market-data/monthly-returns.ts`) junto com a série da Selic.
- `apps/web/src/server/portfolio/session-portfolio.test.ts` (novo, ou o teste existente de `buildPortfolio`, se houver): CA5, CA6 (montagem das competências completas) e CA13.
- `apps/web/src/app/(app)/carteira/page.tsx`: a seção "De onde vem o risco" lê `risk` e monta as três situações.
- `apps/web/src/app/(app)/carteira/risk-breakdown.tsx`: o formato das partes (duas casas, zero sem sinal, barra limitada) e a linha de cada grupo.
- `apps/web/src/app/(app)/carteira/page.test.tsx`: CA9 a CA12 e CA17; o teste da CA9 da SPEC-45 (valores de referência) passa a valer para a situação "sem posição com classe".
- `tests/e2e/helpers/monthly-returns.ts` (novo): `seedMonthlyReturns()` lê `packages/core/test/fixtures/dados_v1.csv` e grava as seis classes de cada competência em `monthly_returns` (upsert), e `removeMonthlyReturns()` apaga as mesmas chaves; como `helpers/selic.ts`, recusa rodar fora do banco `ankyra_e2e`.
- `tests/e2e/portfolio.spec.ts`: CA14 a CA16; o CA13 da SPEC-45 continua.
- `docs/dominio/glossario.md`: termos abaixo.
- `docs/stories/5.6.divisao-do-risco-com-pesos-atuais.story.md`: linha `Issue: #57`, a CA2 reescrita como "a soma das contribuições absolutas (parte × volatilidade) é igual à volatilidade da carteira, e a soma das partes é 100% (RN-19)", critérios marcados, arquivos alterados e evidências.

**Dados:** sem migração. Leitura de `monthly_returns` (#25) e de `positions` (#44).

**Interfaces:**
- `RISK_WINDOW_START: Competence = "2012-01"`.
- `currentClassWeights(positions: readonly Position[]): Record<AssetClass, number> | null` — usa `groupByClass`; `null` quando o total das classes é 0.
- `Covariance = Readonly<{ matrix: readonly (readonly number[])[]; from: Competence; to: Competence; months: number }>`, com linhas e colunas na ordem de `ASSET_CLASSES`.
- `riskCovariance(returns: MonthlyReturns, end: Competence): Covariance | null` — janela e regras de "Janela da covariância"; valor não finito lança `RangeError`. `MonthlyReturns` é o tipo de `packages/core/src/tracking.ts` (só competências com as seis classes).
- `RiskBreakdown = Readonly<{ classShares: Record<AssetClass, number>; shares: Record<RiskGroup, number>; contributions: Record<RiskGroup, number>; volatility: number }>`, com `volatility` anual em fração e `contributions[g] = shares[g] × volatility`.
- `riskBreakdown(weights: Readonly<Record<AssetClass, number>>, covariance: Covariance, methodology: Methodology): RiskBreakdown | null`.
- `SessionPortfolio.risk: { kind: "current"; breakdown: RiskBreakdown; from: Competence; to: Competence } | { kind: "reference"; reason: "no-positions" | "no-returns" }`. `buildPortfolio` recebe `returns: ReadonlyArray<{ competence; assetClass; value }>` (o retorno de `readMonthlyReturns`) e monta o `MonthlyReturns` só com as competências que têm as seis classes, como `buildEvolution` em `apps/web/src/server/evolution/evolution.ts`.

**Termos novos no glossário:** pesos atuais por classe → `currentClassWeights`; início da janela do risco → `RISK_WINDOW_START`; covariância dos retornos → `Covariance` / `riskCovariance`; divisão do risco com os pesos atuais → `RiskBreakdown` / `riskBreakdown`; parte do risco → `shares` (por grupo) e `classShares` (por classe); contribuição absoluta → `contributions`; situação da seção de risco → `risk.kind` (`"current"`, `"reference"`).

**Decisões:**
- Pesos atuais sobre o total das posições com classe, sem as fora da estratégia; o sinal dos juros não muda esses pesos (recomendação da triagem). É a regra da RN-13 e o mesmo total que a SPEC-45 usa nos blocos. Alternativa descartada: incluir as fora da estratégia no total.
- Sem como calcular (nenhuma posição com classe, ou retornos que não cobrem desde jan/2012 sem buraco), a seção mostra os valores de referência da v1, marcados "com os pesos-alvo", sem erro nem bloqueio (recomendação da triagem). Esta spec acrescenta uma frase com o motivo ("Informe suas posições…" ou "Faltam retornos mensais…"), para a pessoa saber por que não vê os seus pesos. Alternativa descartada: esconder a seção ou mostrar uma mensagem de erro.
- Janela de jan/2012 até o último mês em que as seis classes têm retorno, limitado a `fim`; mês final incompleto fora; buraco no meio cai na referência; volatilidade anual = desvio-padrão mensal × √12, com covariância amostral (recomendação da triagem). Alternativa descartada: usar só os meses disponíveis, mesmo com buracos.
- Teste de vetor com `dados_v1.csv` e os pesos-alvo, sem alterar a fixture nem `docs/dominio/vetores-de-teste.md` (recomendação da triagem); complementado por covariâncias sintéticas nas bordas (CA7, CA8). Alternativa descartada: só um vetor sintético calculado à mão, sem ligação com a referência.
- **CA1 compara com o cálculo dos pesos-alvo, não com os valores de referência da RN-19 (6%, 43%, 52%).** Os valores da RN-19 não batem com a fórmula com os pesos-alvo (Brasil 42,46%, não 43%). A RN-19 fica como está nesta issue, por decisão do usuário. Alternativa descartada: alterar a RN-19 ou a referência para 42,46%, o que mexeria num documento de regra sem pedido de v2.
- **Exibição com duas casas, cálculo com precisão total** (recomendação da spec anterior, confirmada na conversa). O núcleo guarda os valores sem arredondar; só a tela arredonda. Alternativa descartada: manter uma casa, que não distingue 42,4% de 42,46% e deixa a soma mais distante de 100%.
- Aviso de 70% sobre a divisão calculada, com o limite exclusivo de `riskConcentration` (recomendação da triagem). Alternativa descartada: avisar também em 70% exatos.
- Tela com as partes em percentual somando 100% e a volatilidade em linha própria; a CA2 da story vale sobre a contribuição absoluta (resposta A do usuário na issue). Alternativa descartada: mostrar cada grupo em pontos de volatilidade (B).
- A covariância é calculada a cada render da Carteira (cerca de 1.070 linhas lidas e uma matriz 6×6), sem cache. É barato, e guardar o resultado exigiria tabela e job. Alternativa descartada: guardar a covariância numa tabela atualizada pelo job dos retornos.
- Parte negativa mostrada com o sinal e barra vazia, em vez de truncar em 0: truncar faria as partes deixarem de somar 100% e esconderia que a classe reduz a oscilação. Alternativa descartada: mostrar `max(0, parte)`.
- A montagem do `MonthlyReturns` a partir das linhas fica no servidor, como em `buildEvolution`; a regra da janela (início, buraco, fim) fica no núcleo, onde é testada com a fixture. Alternativa descartada: o núcleo receber as linhas cruas, o que duplicaria o agrupamento que a web já faz.

**Fontes da documentação:**
- next ^16.4.6 e react ^19.3.1 — não consultadas: a issue não usa API nova (página de servidor assíncrona, como hoje).
- drizzle-orm — não consultada: reaproveita `readMonthlyReturns`, sem consulta nova.
- pg (helper do e2e) — não consultada: repete o padrão de `tests/e2e/helpers/selic.ts` (`Client`, `query` com parâmetros).
- `gh` — não citado no desenho técnico.

**ADR:** nenhum.

## Testes
- `make test`:
  - `packages/core/test/portfolio.test.ts` — CA1 a CA8, com nomes citando RN-19 e RN-13; o vetor da CA1 e da CA2 lê `dados_v1.csv` por `loadReturns()`; as bordas usam competências e covariâncias sintéticas.
  - `apps/web/src/server/portfolio/session-portfolio.test.ts` — montagem das competências completas (CA5, CA6), `kind`/`reason` de cada situação e CA13, com `now` fixo.
  - `apps/web/src/app/(app)/carteira/page.test.tsx` — CA9 a CA12 e CA17, com `loadSessionPortfolio` falso devolvendo `risk` montado à mão.
- `make e2e`: `tests/e2e/portfolio.spec.ts` — CA14 (com `seedMonthlyReturns` antes e `removeMonthlyReturns` e limpeza das posições depois, para os outros testes partirem da base vazia), CA15 (sem semente) e CA16 (contexto sem sessão).
- `make lint` verde.

## Passos de produção
nenhum. A divisão com os pesos atuais aparece em produção quando `monthly_returns` tiver a história desde jan/2012 (semente da #25); sem ela, a seção mostra os valores de referência (CA10).

## Riscos e dúvidas
- Se a base de produção não tiver os retornos desde jan/2012, todos veem os valores de referência com a frase "Faltam retornos mensais…". É o comportamento definido, não um erro.
- **Divergência na RN-19:** o texto da RN-19 dá 6%, 43% e 52% como referência com os pesos-alvo, mas a fórmula dá 5,62%, 42,46% e 51,93% (volatilidade 3,69% a.a.). A RN-19 não muda nesta issue. Vale revisar o texto da regra numa issue própria, se o usuário quiser que os números batam.
- **Soma das partes com duas casas:** 5,62 + 42,46 + 51,93 dá 100,01%, e a arredondada de 51,925 pode ser 51,92, que daria 100,00%. A CA17 aceita 99,99% a 100,01%. Se o usuário preferir soma exata na tela, é outra decisão (método do maior resto).
- A CA1 depende de a covariância da fixture reproduzir a conta feita na triagem e conferida nesta spec: 0,05619 / 0,42456 / 0,51925 e 0,03695 a.a.
- A CA14 depende de o e2e gravar 178 × 6 linhas em `monthly_returns`; se outro teste do e2e passar a ler essa tabela, a limpeza no fim do teste evita interferência.

## Histórico
- 2026-11-24: criação.
- 2026-11-25: aprovada.
- 2026-11-25: mudança (alterar) — a CA1 comparava o cálculo com os pesos atuais aos valores de referência da RN-19, que valem para os pesos-alvo; a fórmula dá 42,46% para o Brasil, não 43%, e a implementação escalonou por isso. A tela passa a mostrar duas casas (o cálculo segue com precisão total), e a CA17 testa a soma das partes mostradas. A RN-19 não muda. CAs: incluídos CA17 (soma das partes com duas casas); removidos nenhum; alterados CA1 (vetor com os pesos-alvo, sem a comparação com 43%), CA9, CA11 (formato com duas casas), CA12 (aviso sobre a parte calculada) e CA14 (valores do núcleo, com duas casas). Implementação afetada: `packages/core/test/portfolio.test.ts` (asserção da CA1), `apps/web/src/app/(app)/carteira/risk-breakdown.tsx` e `page.test.tsx` (formato), `tests/e2e/portfolio.spec.ts` (CA14).
- 2026-11-25: aprovada (nova aprovação, depois do ajuste acima).
