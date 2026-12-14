# Glossário

Termos na forma em que aparecem na interface e no código.

| Termo                                   | Significado                                                                                                                                                                                                                                 |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Carteira Âncora**                     | A metodologia: CDI como base e régua, risco dividido entre Brasil e Mundo.                                                                                                                                                                  |
| **Ankyra**                              | O nome do aplicativo ("âncora" em grego), que até novembro de 2026 se chamava Âncora. Não confundir com a Carteira Âncora (a metodologia) nem com o bloco Âncora.                                                                           |
| **Âncora** (bloco)                      | Parte em CDI: LCI, LCA, Tesouro Selic. 40% no alvo.                                                                                                                                                                                         |
| **Inflação** (bloco)                    | Títulos atrelados ao IPCA de até 5 anos (IMA-B 5).                                                                                                                                                                                          |
| **Brasil** (bloco)                      | Ibovespa, IPCA longo (IMA-B 5+) e prefixado (IRF-M). É o bloco que entra e sai pelo sinal dos juros.                                                                                                                                        |
| **Mundo** (bloco)                       | Ações globais em reais.                                                                                                                                                                                                                     |
| **Classe**                              | Unidade da metodologia com peso próprio: `CDI`, `IMAB5`, `IBOV`, `IMAB5P`, `IRFM`, `GLOBAL`.                                                                                                                                                |
| **Veículo**                             | O ativo comprado para representar uma classe (por exemplo, BOVA11 para `IBOV`).                                                                                                                                                             |
| **Alvo**                                | Peso que a classe ou o bloco deveria ter.                                                                                                                                                                                                   |
| **Desvio**                              | Diferença entre o peso atual e o alvo, em pontos percentuais (pp).                                                                                                                                                                          |
| **Sinal dos juros**                     | Regra do ciclo da Selic: diz se o bloco Brasil está **dentro** ou **fora**.                                                                                                                                                                 |
| **Dentro / fora**                       | Estado do bloco Brasil. Fora: o valor dele fica na Âncora.                                                                                                                                                                                  |
| **Fechamento**                          | Último dia de um mês. As regras olham sempre o fechamento.                                                                                                                                                                                  |
| **Competência**                         | O mês a que um plano se refere, no formato `AAAA-MM`.                                                                                                                                                                                       |
| **Plano do mês**                        | Lista de ordens calculadas para a competência.                                                                                                                                                                                              |
| **Mês de aporte**                       | Mês em que só se compra, com o dinheiro novo, o que está abaixo do alvo.                                                                                                                                                                    |
| **Rebalanceamento integral**            | Mês em que se compra e vende para voltar exatamente aos pesos-alvo.                                                                                                                                                                         |
| **Ordem**                               | Valor em reais a comprar (positivo) ou vender (negativo) de um veículo.                                                                                                                                                                     |
| **Ordem executável**                    | Ordem depois do arredondamento e da ordem mínima.                                                                                                                                                                                           |
| **Régua**                               | O que a carteira precisa superar: LCI/LCA a 92% do CDI (isenta) e o CDI.                                                                                                                                                                    |
| **Janela de avaliação**                 | Os 36 meses em que a v1 é julgada: nov/2026 a out/2029.                                                                                                                                                                                     |
| **Base 100**                            | Série que começa em 100 para comparar evoluções.                                                                                                                                                                                            |
| **Cota teórica**                        | Evolução da metodologia aplicada à risca.                                                                                                                                                                                                   |
| **Cota real**                           | Evolução da carteira do usuário, descontados os aportes.                                                                                                                                                                                    |
| **TIR**                                 | Taxa interna de retorno: retorno anual que considera a data de cada aporte.                                                                                                                                                                 |
| **Termômetro**                          | Indicador só informativo (Focus, câmbio, inflação). Não muda a carteira.                                                                                                                                                                    |
| **Focus**                               | Pesquisa semanal do Banco Central com as expectativas do mercado.                                                                                                                                                                           |
| **Copom**                               | Comitê do Banco Central que define a meta da Selic.                                                                                                                                                                                         |
| **Divisão do risco**                    | Quanto cada bloco contribui para a oscilação da carteira.                                                                                                                                                                                   |
| **Fora da estratégia**                  | Posição do usuário que não pertence a nenhuma classe.                                                                                                                                                                                       |
| **Bloqueio**                            | Condição que impede gerar o plano, com explicação ao usuário.                                                                                                                                                                               |
| **v1, v2**                              | Versões congeladas da metodologia.                                                                                                                                                                                                          |
| **Saúde** (`/api/saude`)                | Rota de verificação que responde `{ "ok": true }`. O caminho da URL é fixado em português pela story 1.1; o restante do código segue em inglês.                                                                                             |
| **Preferências** (`preferences`)        | Uma linha por usuário: tema, aporte padrão, ordem mínima, múltiplo e versão da metodologia. Colunas em inglês: `user_id`, `theme`, `default_contribution_cents`, `min_order_cents`, `round_lot_cents`, `methodology_version`, `updated_at`. |
| **Usuário único**                       | O app tem um só usuário (RNF-05). O primeiro acesso cria o acesso; depois disso o cadastro fica fechado (ADR 0009).                                                                                                                         |
| **Sessão** (`session`)                  | Login por cookie `HttpOnly`, guardado no banco. "Sair" a encerra.                                                                                                                                                                           |
| **Limite de tentativas** (`rate_limit`) | No máximo 5 tentativas de entrada em 60 s por IP; a sexta recebe "Muitas tentativas".                                                                                                                                                       |

## Nomes em inglês no código

O código usa inglês (`CLAUDE.md`); a interface e a documentação seguem em português. As tabelas abaixo são o contrato dos nomes (SPEC-5) e valem até um nome novo ser acrescentado aqui pela spec da issue que o introduz.

### Blocos e classes

| Português | Inglês no código                                                        |
| --------- | ----------------------------------------------------------------------- |
| Âncora    | `anchor`                                                                |
| Inflação  | `inflation`                                                             |
| Brasil    | `brazil`                                                                |
| Mundo     | `world`                                                                 |
| Classes   | os códigos `CDI`, `IMAB5`, `IBOV`, `IMAB5P`, `IRFM`, `GLOBAL` não mudam |

### Chaves de `config/metodologia-v1.json`

| Português               | Inglês             |
| ----------------------- | ------------------ |
| `nome`                  | `name`             |
| `versao`                | `version`          |
| `congelada_em`          | `frozen_at`        |
| `inicio_acompanhamento` | `tracking_start`   |
| `pesos_alvo`            | `target_weights`   |
| `bloco_brasil`          | `brazil_block`     |
| `regra_ciclo_selic`     | `selic_cycle_rule` |
| `rebalanceamento`       | `rebalancing`      |
| `veiculos`              | `vehicles`         |
| `referencias`           | `benchmarks`       |
| `criterios_revisao`     | `review_criteria`  |

As chaves de `benchmarks` (`CDI`, `LCI92`) não mudam.

### Chaves de `config/copom.json`

| Português  | Inglês     |
| ---------- | ---------- |
| `fonte`    | `source`   |
| `reunioes` | `meetings` |
| `inicio`   | `start`    |
| `fim`      | `end`      |
| `pendente` | `pending`  |

### Componentes de interface

| Português                    | Inglês no código            |
| ---------------------------- | --------------------------- |
| Cabeçalho                    | `Header`                    |
| Navegação                    | `Navigation`                |
| Seção                        | `Section`                   |
| Conclusão                    | `Conclusion`                |
| Número grande                | `BigNumber`                 |
| Barra de alocação            | `AllocationBar`             |
| Linha de lista               | `ListRow`                   |
| Bloco expansível             | `ExpandableBlock`           |
| Seletor                      | `Selector`                  |
| Campo de valor               | `ValueField`                |
| Botão primário               | `PrimaryButton`             |
| Botão secundário             | `SecondaryButton`           |
| Link de ação                 | `ActionLink`                |
| Controle de tema             | `ThemeControl`              |
| Registro do service worker   | `ServiceWorkerRegistration` |
| Navegação do app             | `AppNavigation`             |
| Rótulo de valores de exemplo | `ExampleNotice`             |
| Blocos da carteira           | `PortfolioBlocks`           |

### Telas e dados de exemplo

As URLs continuam em português (`/carteira`, `/plano`, `/sinais`, `/evolucao`, `/aprender`); os nomes no código são em inglês.

| Português                             | Inglês no código                                                      |
| ------------------------------------- | --------------------------------------------------------------------- |
| Hoje                                  | `TodayPage`                                                           |
| Carteira                              | `PortfolioPage`                                                       |
| Plano                                 | `PlanPage`                                                            |
| Sinais                                | `SignalsPage`                                                         |
| Evolução                              | `EvolutionPage`                                                       |
| Aprender                              | `LearnPage`                                                           |
| Dados de exemplo                      | `example-data` (`EXAMPLE_BLOCKS`, `EXAMPLE_ORDERS`, `EXAMPLE_SIGNAL`) |
| Competência                           | `competence` (`formatCompetence`)                                     |
| Aporte                                | `contribution`                                                        |
| Ordem                                 | `order`                                                               |
| Desvio                                | `deviation`                                                           |
| Janela (36 meses)                     | `window`                                                              |
| Lição                                 | `lesson`                                                              |
| Bloco Âncora, Inflação, Brasil, Mundo | `anchor`, `inflation`, `brazil`, `world`                              |
| Só aportar / Rebalancear tudo         | `contribution` / `rebalance`                                          |
| Dentro (sinal dos juros)              | `inside`                                                              |

### Identificadores

| Português                   | Inglês               |
| --------------------------- | -------------------- |
| `blocoBrasil`               | `brazilBlock`        |
| `planoDoMes`                | `monthlyPlan`        |
| `serieSelic`                | `selicSeries`        |
| `variacaoPp`                | `changePp`           |
| `executavelCentavos`        | `executableCents`    |
| `calculadaCentavos`         | `computedCents`      |
| `aporteCentavos`            | `contributionCents`  |
| `somadoNaAncoraCentavos`    | `addedToAnchorCents` |
| `impostoEstimadoCentavos`   | `estimatedTaxCents`  |
| `salvarPosicoes`            | `replacePositions`   |
| `proximoRebalanceamento`    | `nextRebalancing`    |
| `proximaReuniao`            | `nextMeeting`        |
| `mesesDesde`                | `monthsSince`        |
| `carregarMetodologia`       | `loadMethodology`    |
| `ultimoDia`                 | `lastDay`            |
| `ultimaMudanca`             | `lastChange`         |
| `tipoPlano` / `tipoDoPlano` | `planType`           |
| `tipoIndicadoPelaRegra`     | `ruleIndicatedType`  |
| `simularPlano`              | `simulatePlan`       |
| `simularMudanca`            | `simulateChange`     |
| `pesosEfetivos`             | `effectiveWeights`   |
| `ordemMinima`               | `minimumOrder`       |
| `obterSinais`               | `getSignals`         |
| `obterHoje`                 | `getToday`           |
| `obterEvolucao`             | `getEvolution`       |
| `obterCarteira`             | `getPortfolio`       |
| `mudancaAposFechamento`     | `changeAfterClose`   |
| `mesDaJanela`               | `windowMonth`        |
| `fimDaJanela`               | `windowEnd`          |
| `foraDoCalendario`          | `outsideCalendar`    |
| `fechamentoExistente`       | `existingClose`      |
| `estadoSinal`               | `signalState`        |
| `estadoDoCiclo`             | `cycleState`         |
| `estadoAnterior`            | `previousState`      |
| `dataInicial`               | `startDate`          |
| `dataFinal`                 | `endDate`            |
| `conclusaoDoMes`            | `monthCompletion`    |
| `concluirMes`               | `completeMonth`      |
| `calendarioCopom`           | `copomCalendar`      |
| `calcularPlano`             | `computePlan`        |
| `baseCem`                   | `base100`            |
| `baseCalculo`               | `calculationBase`    |
| `atualizarDados`            | `refreshData`        |
| `agruparPorClasse`          | `groupByClass`       |
| `acimaDoAlvo`               | `aboveTarget`        |

### Núcleo: dinheiro, competência e metodologia (SPEC-14)

| Português                      | Inglês no código                                     |
| ------------------------------ | ---------------------------------------------------- |
| `Centavos` (valor em centavos) | `Cents`                                              |
| `Competencia` (`AAAA-MM`)      | `Competence`                                         |
| Data civil (`AAAA-MM-DD`)      | `CivilDate`                                          |
| Classe                         | `AssetClass` (`ASSET_CLASSES`)                       |
| Bloco                          | `BlockId` (`anchor`, `inflation`, `brazil`, `world`) |
| Metodologia                    | `Methodology`                                        |
| Erro de metodologia            | `MethodologyError`                                   |
| `somarMeses`                   | `addMonths`                                          |
| `blocos`                       | `getBlocks`                                          |
| `repartirProporcional`         | `splitProportionally`                                |
| `arredondarAoMultiplo`         | `roundToMultiple`                                    |

Arquivos de `packages/core/src`: `dinheiro.ts` → `money.ts`, `competencia.ts` → `competence.ts`, `metodologia.ts` → `methodology.ts`.

### Núcleo: sinal dos juros (SPEC-15)

| Português                                   | Inglês no código                                                |
| ------------------------------------------- | --------------------------------------------------------------- |
| Dentro / fora (estado do bloco Brasil)      | `inside` / `outside`                                            |
| Estado do sinal                             | `SignalState`                                                   |
| Ponto da série da Selic (`{ data, valor }`) | `SelicPoint` (`{ date, value }`)                                |
| Série da Selic                              | `SelicSeries`                                                   |
| Estado do ciclo, com a justificativa        | `CycleState` (`state`, `lastChange`, `changePp`, `monthsSince`) |
| Mudança da Selic (data e variação em pp)    | `SelicChange`                                                   |

Arquivo de `packages/core/src`: `sinal.ts` → `signal.ts`. As funções `cycleState`, `effectiveWeights`, `changeAfterClose` e `simulateChange` já estavam na tabela de identificadores.

### Núcleo: tipo do plano e calendário (#16)

| Português                                                          | Inglês no código                                                                                |
| ------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------- |
| Plano de aporte / de rebalanceamento integral (RN-06)              | `contribution` / `rebalance` (`PlanKind`), os mesmos valores de "Só aportar / Rebalancear tudo" |
| Motivo do rebalanceamento integral: calendário / mudança de estado | `calendar` / `state-change` (`PlanReason`)                                                      |
| Tipo do plano, com os motivos (`{ tipo, motivo }`)                 | `PlanType` (`{ type, reasons }`)                                                                |

Arquivo de `packages/core/src`: `calendario.ts` → `calendar.ts`. As funções `planType`, `nextRebalancing`, `windowMonth` e `windowEnd` já estavam na tabela de identificadores.

### Núcleo: ordens do plano (SPEC-17)

| Português                                                         | Inglês no código                                                                      |
| ----------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| Plano do mês (meta, calculadas, executáveis e explicação)         | `MonthlyPlan` (`target`, `computed`, `executable`, `explanation`)                     |
| Entrada do plano (`{ atual, aporte, pesos, tipo, preferencias }`) | `PlanInput` (`{ current, contribution, weights, kind, preferences }`)                 |
| Preferências do RN-09 (ordem mínima e múltiplo)                   | `PlanPreferences` (`minimumOrder`, `roundLot`); padrões em `DEFAULT_PLAN_PREFERENCES` |
| Falta (RN-08)                                                     | `shortfall`                                                                           |
| Explicação das ordens (RN-12)                                     | `PlanExplanation` (`aboveTarget`, `zeroedByMinimum`, `addedToAnchorCents`)            |
| Classes zeradas pela ordem mínima                                 | `zeroedByMinimum`                                                                     |
| Desvios por classe e por bloco (RN-11)                            | `deviations` → `Deviations` (`classes`, `blocks`)                                     |
| Desvio de uma classe ou bloco                                     | `Deviation` (`currentWeight`, `targetWeight`, `deviationPp`, `onTarget`)              |

Arquivo de `packages/core/src`: `plano.ts` → `plan.ts`. `computePlan`, `minimumOrder`, `aboveTarget` e `addedToAnchorCents` já estavam na tabela de identificadores.

### Núcleo: série teórica (SPEC-18)

| Português                                                                                    | Inglês no código                                                                               |
| -------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| Simular a cota teórica (`simular`)                                                           | `simulate` → `Simulation` (`months`, `cashFlows`)                                              |
| Entrada da simulação (`{ retornos, serieSelic, inicio, fim, inicial, aporte, metodologia }`) | `SimulationInput` (`{ returns, selicSeries, start, end, initial, contribution, methodology }`) |
| Retornos mensais por classe                                                                  | `MonthlyReturns`                                                                               |
| Mês da simulação (patrimônio, cota, bloco Brasil fora)                                       | `SimulationMonth` (`month`, `wealth`, `quota`, `brazilOutside`)                                |
| Patrimônio                                                                                   | `wealth`                                                                                       |
| Cota                                                                                         | `quota`                                                                                        |
| Fluxos de caixa                                                                              | `cashFlows`                                                                                    |
| TIR (`tir`)                                                                                  | `irr`                                                                                          |

Arquivo de `packages/core/src`: `acompanhamento.ts` → `tracking.ts`. `base100` já estava na tabela de identificadores.

### Núcleo: posições, bloqueios e frase do mês (SPEC-19)

| Português                                                                                         | Inglês no código                                                                       |
| ------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| Posição (`codigo`, `classe`, `mapeamento`, `valor_centavos`, `atualizado_em`)                     | `Position` (`code`, `assetClass`, `mapping`, `valueCents`, `updatedAt`)                |
| Mapeamento automático / manual / pendente                                                         | `automatic` / `manual` / `pending` (`PositionMapping`)                                 |
| Classificar a posição (`classificar`)                                                             | `classifyPosition` → `PositionClassification`                                          |
| Posições por classe e fora da estratégia                                                          | `GroupedPositions` (`byClass`, `outsideStrategy`)                                      |
| Bloqueios do plano (`bloqueios`)                                                                  | `planBlockers` → `PlanBlockersResult` (`blockers`, `warnings`)                         |
| Bloqueio: sem posições / juros desatualizados / mês já concluído                                  | `no-positions` / `stale-selic` / `month-closed` (`PlanBlocker`)                        |
| Aviso: posições antigas / posições pendentes                                                      | `stale-positions` / `pending-positions` (`PlanWarning`)                                |
| Frase da tela Hoje (chave e parâmetros)                                                           | `MonthCompletion` (`key`, `params`)                                                    |
| Chaves da frase: aporte / rebalanceamento / Brasil sai / Brasil volta / mês concluído / bloqueado | `contribution` / `rebalance` / `brazil-out` / `brazil-in` / `month-closed` / `blocked` |

Arquivos de `packages/core/src`: `posicoes.ts` → `positions.ts`, `bloqueios.ts` → `blockers.ts`. `groupByClass`, `monthCompletion`, `existingClose` e `previousState` já estavam na tabela de identificadores.

`dataInicial`, `dataFinal` e `baseCalculo` também são nomes de parâmetros e campos das APIs do Banco Central. Nas URLs e nos filtros dessas APIs (`docs/arquitetura/fontes-de-dados.md`) eles ficam em português, porque são o contrato do provedor; o inglês da tabela vale para variáveis e campos do nosso código.

### Dados de mercado: cliente SGS e meta Selic (SPEC-20)

| Português                             | Inglês no código                                           |
| ------------------------------------- | ---------------------------------------------------------- |
| tabela `selic_meta` (`data`, `valor`) | `selic_target` (`date`, `value`); `selicTarget` no Drizzle |
| meta Selic (série 432)                | `SelicTarget`; `SELIC_TARGET_SERIES`                       |
| janela de consulta                    | `SgsWindow` (`start`, `end`)                               |
| ponto do SGS                          | `SgsPoint` (`date`, `value`)                               |
| início da história da Selic           | `SELIC_HISTORY_START`                                      |
| carga da meta Selic                   | `loadSelicTarget`                                          |

Arquivos de `packages/market-data/src`: `sgs.ts` (`splitWindows`, `fetchSgsSeries`, `SgsError`, `BROWSER_USER_AGENT`) e `selic.ts` (`fetchSelicTarget`). Em `apps/web/src/server/market-data/`: `selic-target.ts` (`upsertSelicTarget`, `loadSelicTarget`). Nas URLs e nos filtros do SGS, `dataInicial` e `dataFinal` continuam em português, porque são o contrato do provedor.

### Dados de mercado: job da Selic, frescor e saúde (SPEC-21)

| Português                                                                                        | Inglês no código                                                                                                           |
| ------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------- |
| tabela `atualizacoes` (`fonte`, `ultimo_sucesso_em`, `ultima_tentativa_em`, `cobre_ate`, `erro`) | `source_freshness` (`source`, `last_success_at`, `last_attempt_at`, `covers_until`, `error`); `sourceFreshness` no Drizzle |
| fontes de dados                                                                                  | `DATA_SOURCES`, `DataSource`                                                                                               |
| frescor de uma fonte                                                                             | `FreshnessRow`                                                                                                             |
| mudança da Selic detectada pelo job                                                              | `SelicChange` (`date`, `previousValue`, `newValue`)                                                                        |
| job da Selic                                                                                     | `runSelicJob`, `SelicJobResult`                                                                                            |
| data civil em São Paulo                                                                          | `civilDateInSaoPaulo`                                                                                                      |

Arquivos em `apps/web/src`: `lib/civil-date.ts`, `server/jobs/auth.ts` (`readJobsSecret`, `isAuthorizedJobRequest`), `server/market-data/freshness.ts` (`recordSuccess`, `recordFailure`, `readFreshness`, `freshnessErrorCode`) e `server/market-data/selic-job.ts` (`runSelicJob`, `detectSelicChange`). As chaves JSON das respostas (`fonte`, `pontos`, `cobreAte`, `cargaInicial`, `mudanca`, `valorAnterior`, `valorNovo`, `ultimoSucessoEm`, `ultimaTentativaEm`, `comErro`) ficam em português, como os demais contratos de `docs/arquitetura/api.md`.

### Dados de mercado: expectativas da Selic do Focus (SPEC-22)

| Português                                                    | Inglês no código                                                            |
| ------------------------------------------------------------ | --------------------------------------------------------------------------- |
| tabela `focus_selic` (`data_pesquisa`, `reuniao`, `mediana`) | `focus_selic` (`survey_date`, `meeting`, `median`); `focusSelic` no Drizzle |
| linha do Focus / pesquisa Focus                              | `FocusSelicRow` / `FocusSurvey`                                             |
| expectativa de uma reunião                                   | `FocusMeetingExpectation`                                                   |
| próxima reunião / oitava à frente                            | `next` / `eighthAhead` (`FocusOutlook`)                                     |
| erro do Olinda                                               | `OlindaError`                                                               |
| busca, carga e leitura do Focus                              | `fetchFocusSelic`, `loadFocusSelic`, `readFocusSelicOutlook`                |
| ordem das reuniões                                           | `parseMeeting`, `compareMeetings`, `pickFocusOutlook`                       |
| job do Focus                                                 | `runFocusJob`, `FocusJobResult`, `handleFocusJob`                           |

Arquivos: `packages/market-data/src/focus.ts`; em `apps/web/src`, `server/market-data/focus-selic.ts`, `server/market-data/focus-job.ts`, `app/api/jobs/job-auth.ts` (`rejectJobRequest`) e `app/api/jobs/focus/`. `Data`, `Reuniao`, `Mediana` e `baseCalculo` ficam como estão na URL e no esquema do Olinda, porque são o contrato do provedor. As chaves JSON da resposta do job (`dataPesquisa`, `reunioes`, `proximaReuniao`, `oitavaReuniao`, `reuniao`, `mediana`) ficam em português, como os demais contratos de `docs/arquitetura/api.md`.

### Núcleo: calendário do Copom (#23)

| Português                       | Inglês no código                  |
| ------------------------------- | --------------------------------- |
| calendário do Copom             | `copomCalendar` (`CopomCalendar`) |
| reunião do Copom                | `CopomMeeting` (`start`, `end`)   |
| carga do calendário             | `loadCopomCalendar`               |
| erro de carga do calendário     | `CopomCalendarError`              |
| próxima reunião                 | `nextMeeting`                     |
| sem reunião cadastrada à frente | `NoUpcomingMeetingError`          |

Arquivo: `packages/core/src/copom.ts`. O arquivo `config/copom.json` mantém as chaves `meetings`, `start` e `end` (os nomes em inglês, da tabela acima).

### Núcleo e dados: retornos mensais (#24)

| Português                                                               | Inglês no código                                                                                |
| ----------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| tabela `retornos_mensais` (`competencia`, `classe`, `retorno`, `fonte`) | `monthly_returns` (`competence`, `asset_class`, `value`, `source`); `monthlyReturns` no Drizzle |
| séries de retorno (classes e dólar)                                     | `RETURN_SERIES`, `ReturnSeries`                                                                 |
| janela de competências fechadas                                         | `closedWindow`                                                                                  |
| retornos a partir de níveis                                             | `returnsFromLevels` (`LevelPoint`, `ReturnPoint`)                                               |
| retornos a partir de percentuais                                        | `returnsFromMonthlyPercent`                                                                     |
| retorno da classe Global em reais                                       | `globalReturnInBrl`                                                                             |
| fechamento do IMA no mês                                                | `fetchImaMonthClose`, `ImaLevels`                                                               |
| erro de fonte de mercado                                                | `MarketDataError` (base), `AnbimaError`, `YahooError`                                           |
| job das séries mensais                                                  | `runMonthlySeriesJob`, `MonthlySource`, `SourceOutcome`                                         |

Arquivos: `packages/core/src/market-returns.ts`; `packages/market-data/src/http.ts`, `bcb-monthly.ts`, `anbima.ts`, `yahoo.ts`; em `apps/web/src`, `db/schema.ts` (`monthlyReturns`), `server/market-data/monthly-returns.ts` e `monthly-series-job.ts`, e `app/api/jobs/series-mensais/`. Os nomes de `competence` e `value` seguem o modelo de dados; a chave JSON da resposta do job (`fim`, `fontes`, `gravadas`, `cobreAte`) fica em português, como os demais contratos.

### Dados de mercado: semente histórica (#25)

| Português                            | Inglês no código                                 |
| ------------------------------------ | ------------------------------------------------ |
| semente histórica                    | `seedHistory`, `SeedResult`                      |
| fonte "semente" em `monthly_returns` | `SEED_SOURCE` (`"seed"`)                         |
| arquivos da semente                  | `SEED_FILES`, `parseReturnsCsv`, `parseSelicCsv` |
| erro de formato da semente           | `SeedFormatError`                                |
| comando da semente                   | `runSeedCli` (comando `npm run dados:semente`)   |

Arquivos: em `apps/web/src`, `server/market-data/history-seed.ts` e `cli/seed-history.ts`.

### Cadastro de posições e mapeamento (SPEC-44)

| Português                                  | Inglês no código                            |
| ------------------------------------------ | ------------------------------------------- |
| Posições (tabela `posicoes`)               | `positions`                                 |
| `codigo` / `descricao`                     | `code` / `description`                      |
| `classe`                                   | `asset_class` / `assetClass`                |
| `mapeamento`                               | `mapping`                                   |
| `valor_centavos`                           | `value_cents` / `valueCents`                |
| `quantidade`                               | `quantity`                                  |
| `preco_medio_centavos`                     | `average_price_cents` / `averagePriceCents` |
| `origem` (`manual`, `csv`, `open_finance`) | `origin` (`manual`, `csv`, `open_finance`)  |
| `atualizado_em`                            | `updated_at` / `updatedAt`                  |
| escolha de classe                          | `MappingChoice`                             |
| resolver o mapeamento                      | `resolveMapping`                            |
| substituir as posições (`salvarPosicoes`)  | `replacePositions`                          |
| editor de posições                         | `PositionsEditor`                           |
| lista fora da estratégia                   | `OutsideStrategyList`                       |

Arquivos: `packages/core/src/positions.ts` (`resolveMapping`); em `apps/web/src`, `db/schema.ts` (`positions`), `server/contracts/positions.ts`, `server/positions/` (`repository.ts`, `handlers.ts`, `session-positions.ts`), `app/api/posicoes/` e `app/(app)/carteira/posicoes/`. As rotas e o envelope de erro (`erro`, `codigo`, `mensagem`, `campos`, `indice`, `campo`) ficam em português, como os demais contratos de `docs/arquitetura/api.md`.

### Carteira por bloco e risco de referência (SPEC-45)

| Português                      | Inglês                                             |
| ------------------------------ | -------------------------------------------------- |
| resumo da carteira             | `PortfolioSummary` / `summarizePortfolio`          |
| valor do bloco                 | `blockValues`                                      |
| peso da posição                | `positionWeights`                                  |
| grupo de risco                 | `RiskGroup` (`anchorInflation`, `brazil`, `world`) |
| divisão do risco de referência | `REFERENCE_RISK_V1`                                |
| concentração de risco          | `riskConcentration`                                |
| sinal indisponível             | `"unavailable"` (`PortfolioSignal`)                |

Arquivos: `packages/core/src/portfolio.ts`; em `apps/web/src`, `server/portfolio/session-portfolio.ts`, `server/market-data/selic-target.ts` (`readSelicSeries`) e `app/(app)/carteira/`.

### Simulação do plano (SPEC-46)

| Português                | Inglês                                   |
| ------------------------ | ---------------------------------------- |
| simulação do plano       | `PlanSimulation` / `buildPlanSimulation` |
| modo                     | `mode` (valores de `PlanKind`)           |
| tipo indicado pela regra | `ruleIndicatedType`                      |
| motivos da regra         | `ruleReasons`                            |
| fora do calendário       | `outsideCalendar`                        |
| ordem do plano           | `PlanOrderDto`                           |
| simulador do plano       | `PlanSimulator`                          |

Arquivos: em `apps/web/src`, `server/contracts/plan.ts`, `server/plan/` (`simulation.ts`, `preferences.ts`, `handlers.ts`, `session-plan.ts`), `app/api/plano/simular/` e `app/(app)/plano/`. Os destinos de cada classe (`B5P211`, `BOVA11`…) são texto de interface e ficam em `plan-text.ts`, fora da API.

### Fechamento do mês (SPEC-47)

| Português                | Inglês                                   |
| ------------------------ | ---------------------------------------- |
| fechamento do mês        | `MonthClose` / `month_closes`            |
| concluir o mês           | `completeMonth` / `handleCompleteMonth`  |
| reabrir o mês            | `reopenMonth` / `handleReopenMonth`      |
| fechamento ativo         | `findActive`                             |
| concluído em             | `concludedAt`                            |
| reaberto em              | `reopenedAt`                             |
| carteira antes do aporte | `valueBeforeCents`                       |
| ordens calculadas        | `computedOrders`                         |
| ordens executáveis       | `executableOrders`                       |
| justificativa do sinal   | `signal.lastChange` / `signal.changePp`  |
| lista de conferência     | `CompletionChecklist`                    |
| histórico                | `MonthCloseHistory` (`/plano/historico`) |
| visão do fechamento      | `MonthCloseView`                         |
| reabertura               | `ReopenMonth`                            |

Arquivos: em `apps/web/src`, `server/contracts/month-close.ts`, `server/plan/` (`month-close.ts`, `month-close-repository.ts`, `handlers.ts`, `session-plan.ts`), `app/api/plano/` (`concluir`, `fechamentos`), e `app/(app)/plano/` (`completion-checklist.tsx`, `reopen-month.tsx`, `month-close-view.tsx`, `historico/`). Os textos de interface ficam em `plan-text.ts`.

### Tela Hoje (SPEC-48)

| Português                                | Inglês                             |
| ---------------------------------------- | ---------------------------------- |
| tela Hoje                                | `TodayPage` (`app/(app)/page.tsx`) |
| dados da tela Hoje                       | `TodayView`                        |
| montagem dos dados da Hoje               | `buildToday`                       |
| rota da Hoje                             | `GET /api/hoje` / `handleGetToday` |
| dados da Hoje na sessão                  | `loadSessionToday`                 |
| há fechamento ativo para alvo            | `hasActiveClose`                   |
| sinal indisponível (série não cobre fim) | `unavailable` (`TodaySignalState`) |
| último dado da Selic                     | `selicLastDate`                    |
| próximo Copom                            | `nextCopom`                        |
| reunião em andamento                     | `inProgress`                       |
| próximo rebalanceamento                  | `nextRebalancing`                  |
| mês da janela                            | `window`                           |
| peso atual e alvo de um bloco            | `currentWeight` / `targetWeight`   |

Arquivos: em `apps/web/src`, `server/contracts/today.ts`, `server/today/` (`today.ts`, `handlers.ts`, `deps.ts`, `session-today.ts`, `copom-calendar.ts`), `app/api/hoje/route.ts` e `app/(app)/` (`page.tsx`, `today-text.ts`). Os textos da tela ficam em `today-text.ts`; a formatação de `formatBRLShort` e `monthAbbreviation` fica em `lib/format.ts`.

### Tela Sinais (SPEC-49)

| Português                               | Inglês                                                 |
| --------------------------------------- | ------------------------------------------------------ |
| tela Sinais                             | `SignalsPage` (`app/(app)/sinais/page.tsx`)            |
| vista da tela Sinais                    | `SignalView` / `buildSignalView`                       |
| dados da Sinais na sessão               | `loadSessionSignal`                                    |
| abertura do sinal                       | `SignalOpening`                                        |
| decisão de uma reunião                  | `MeetingDecision` / `meetingDecision`                  |
| alta, corte, manutenção, aguardando     | `rise`, `cut`, `hold`, `pending`                       |
| simulação do sinal (e se o Copom subir) | `SignalSimulation`                                     |
| valor para a Âncora                     | `amountToAnchorCents`                                  |
| série desatualizada                     | `status: "stale"` (`ready` quando a série cobre `fim`) |

Arquivos: no núcleo, `packages/core/src/signal.ts` (`meetingDecision`) e `test/meeting-decision.test.ts`. Em `apps/web/src`, `server/signal/` (`signal-view.ts`, `session-signal.ts`) e `app/(app)/sinais/` (`page.tsx`, `signal-opening.tsx`, `signal-text.ts`). O calendário do Copom é o de `server/today/copom-calendar.ts`, reusado da SPEC-48.

### Perfil e preferências (SPEC-50)

| Português                            | Inglês                                               |
| ------------------------------------ | ---------------------------------------------------- |
| tela Perfil                          | `ProfilePage` (`app/(app)/perfil/page.tsx`)          |
| preferências do usuário              | `PreferencesDto` / `PreferenceRow`                   |
| atualização parcial das preferências | `patchPreferencesSchema` / `PreferencesPatch`        |
| ler as preferências                  | `readPreferences` (`createPreferencesRepository`)    |
| gravar as preferências               | `updatePreferences`                                  |
| rota de leitura                      | `GET /api/preferencias` / `handleGetPreferences`     |
| rota de gravação                     | `PATCH /api/preferencias` / `handlePatchPreferences` |
| preferências da sessão para a tela   | `loadSessionPreferences`                             |
| tema salvo para o primeiro quadro    | `readSessionTheme`                                   |
| formulário de aporte e limites       | `PlanPreferencesForm`                                |
| escolha de tema na tela Perfil       | `ThemeSettings`                                      |

Arquivos: em `apps/web/src`, `server/contracts/preferences.ts`, `server/preferences/` (`repository.ts`, `handlers.ts`, `deps.ts`, `session-preferences.ts`), `app/api/preferencias/route.ts` e `app/(app)/perfil/` (`page.tsx`, `plan-preferences-form.tsx`, `theme-settings.tsx`, `perfil-text.ts`). Os valores padrão de RN-09 continuam em `server/plan/preferences.ts`.

### Evolução (SPEC-52)

| Português                              | Inglês                                     |
| -------------------------------------- | ------------------------------------------ |
| evolução (janela e séries em base 100) | `evolution` / `EvolutionView`              |
| ponto mensal da série                  | `EvolutionPoint`                           |
| montar a evolução                      | `buildEvolution`                           |
| rota de evolução                       | `GET /api/evolucao` / `handleGetEvolution` |
| ler retornos do intervalo              | `readMonthlyReturns`                       |
| série com mês faltando no meio         | `IncompleteSeriesError`                    |
| cota teórica em base 100               | `theoretical`                              |
| LCI 92% do CDI                         | `lci`                                      |
| último mês da série                    | `through`                                  |

Arquivos: em `apps/web/src`, `server/evolution/` (`evolution.ts`, `handlers.ts`, `deps.ts`), `server/contracts/evolution.ts`, `server/market-data/monthly-returns.ts` e `app/api/evolucao/route.ts`.

### Cota real (SPEC-53)

| Português                                   | Inglês               |
| ------------------------------------------- | -------------------- |
| cota real do usuário em base 100 (RN-17)    | `realQuota` / `real` |
| valores do fechamento usados na cota real   | `RealQuotaClose`     |
| mês da cota real (retorno e valor)          | `RealQuotaMonth`     |
| retorno do mês                              | `monthlyReturn`      |
| ler os fechamentos ativos com seus valores  | `listActiveValues`   |
| dependência que lê os fechamentos da sessão | `readCloses`         |

Arquivos: `packages/core/src/tracking.ts`; em `apps/web/src`, `server/plan/month-close-repository.ts`, `server/evolution/` (`evolution.ts`, `handlers.ts`, `deps.ts`) e `server/contracts/evolution.ts`.

### Focus na tela Sinais (SPEC-55)

| Português                                    | Inglês                  |
| -------------------------------------------- | ----------------------- |
| reuniões da pesquisa mais recente gravada    | `readLatestFocusSurvey` |
| expectativa sem as reuniões já encerradas    | `upcomingFocusOutlook`  |
| expectativa do Focus na vista de Sinais      | `focus` (`SignalView`)  |
| reuniões da pesquisa que entram na vista     | `focusSurvey`           |
| mediana em percentual                        | `focusRateText`         |
| frase do Focus (pesquisa e data, ou a falta) | `focusNoteText`         |

Arquivos: em `apps/web/src`, `server/signal/focus-outlook.ts`, `server/market-data/focus-selic.ts` e `app/(app)/sinais/`. No e2e, `tests/e2e/helpers/focus.ts` (`seedFocusSurvey`, `removeFocusSurvey`).

### Imposto estimado (SPEC-56)

| Português                          | Inglês                                  |
| ---------------------------------- | --------------------------------------- |
| tratamento de imposto da posição   | `TaxTreatment` / `taxTreatment`         |
| isenta                             | `exempt` / `exemptCents`                |
| o app não calcula                  | `not-calculated` / `notCalculatedCents` |
| estimativa de imposto de uma venda | `SaleTaxEstimate` / `estimateSaleTax`   |
| imposto estimado                   | `estimatedCents` / `estimatedTaxCents`  |
| posição para o imposto             | `TaxPosition`                           |
| imposto de uma ordem               | `OrderTaxDto` / `tax`                   |
| quantidade                         | `quantity`                              |
| dados que faltam                   | `missingData`                           |
| frases de imposto                  | `taxSentences`                          |

Arquivos: `packages/core/src/tax.ts`; em `apps/web/src`, `server/plan/simulation.ts`, `server/contracts/` (`plan.ts`, `positions.ts`) e `app/(app)/plano/plan-text.ts`.

### Tela Evolução (SPEC-54)

| Português                                       | Inglês                                          |
| ----------------------------------------------- | ----------------------------------------------- |
| tela Evolução                                   | `EvolutionPage` (`app/(app)/evolucao/page.tsx`) |
| dados da Evolução na sessão                     | `loadSessionEvolution` / `SessionEvolution`     |
| janela de avaliação de um instante e o fim dela | `evolutionWindow` / `evolutionWindowEnd`        |
| gráfico em base 100 e a geometria dele          | `EvolutionChart` / `chartGeometry`              |
| resultados dos testes históricos                | `BACKTEST_RESULTS`                              |
| período do teste (desde 2012, desde mai 2022)   | `BacktestPeriod` (`since2012`, `sinceMay2022`)  |
| modo de imposto (após IR e taxas, bruto)        | `TaxMode` (`net`, `gross`)                      |
| piores momentos do teste                        | `WORST_MOMENTS`                                 |
| seção "O que os testes mostraram"               | `BacktestResultsSection`                        |

Arquivos: em `apps/web/src`, `server/evolution/` (`session-evolution.ts`, `evolution.ts`) e `app/(app)/evolucao/` (`page.tsx`, `evolution-chart.tsx`, `evolution-chart-geometry.ts`, `backtest-results.ts`, `backtest-results-section.tsx`).

### Termos ainda sem nome em inglês

Aparece nos corpos de `docs/arquitetura/api.md` e ainda não tinha nome definido: `modo`, que ganhou o nome `mode` na SPEC-46. Os valores `dentro` e `fora` ganharam nome na SPEC-15 (`inside` e `outside`). Os dados de exemplo da story 1.4 já usam `competence` (competência), `contribution` (aporte), `inside` (dentro) e os ids de bloco da seção "Telas e dados de exemplo"; a API ainda não os adota.

### Divisão do risco com os pesos atuais (SPEC-57)

| Termo                                | Nome em inglês                           |
| ------------------------------------ | ---------------------------------------- |
| pesos atuais por classe              | `currentClassWeights`                    |
| início da janela do risco            | `RISK_WINDOW_START`                      |
| covariância dos retornos             | `Covariance` / `riskCovariance`          |
| divisão do risco com os pesos atuais | `RiskBreakdown` / `riskBreakdown`        |
| parte do risco (por grupo)           | `shares`                                 |
| parte do risco (por classe)          | `classShares`                            |
| contribuição absoluta                | `contributions`                          |
| situação da seção de risco           | `risk.kind` (`"current"`, `"reference"`) |

Arquivos: `packages/core/src/portfolio.ts`; em `apps/web/src`, `server/portfolio/session-portfolio.ts` e `app/(app)/carteira/risk-breakdown.tsx`.

### Termômetro de câmbio e inflação (SPEC-58)

| Português                                     | Inglês                                                                                                  |
| --------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| tabela de indicadores de mercado              | `market_indicators` / `marketIndicators` no Drizzle                                                     |
| indicador do termômetro                       | `MarketIndicator` (`USD_BRL`, `IPCA_12M`); lista `MARKET_INDICATORS`                                    |
| ponto de um indicador (competência e valor)   | `IndicatorPoint`                                                                                        |
| termômetro na vista de Sinais                 | `thermometer` (`SignalView`); `indicators` (`SignalViewInput`)                                          |
| dólar (PTAX de fim de mês) / IPCA em 12 meses | `usdBrl` / `ipca12m`                                                                                    |
| série do IPCA em 12 meses (SGS 13522)         | `IPCA_12M_SERIES`                                                                                       |
| fonte do IPCA no job das séries mensais       | `ipca`; fontes do job: `JobSource`                                                                      |
| leitura, gravação, faltantes e cobertura      | `readLatestIndicators`, `upsertMarketIndicators`, `missingIndicatorCompetences`, `indicatorCoversUntil` |
| textos do dólar, do IPCA e do mês do dado     | `usdBrlText`, `ipcaText`, `indicatorMonthText`                                                          |

Arquivos: `packages/market-data/src/bcb-monthly.ts`; em `apps/web/src`, `db/schema.ts`, `server/market-data/market-indicators.ts`, `server/market-data/monthly-series-job.ts`, `server/market-data/freshness.ts`, `server/signal/` e `app/(app)/sinais/`; a migração `apps/web/drizzle/0008_market_indicators.sql`. No e2e, `tests/e2e/helpers/indicators.ts` (`seedIndicators`, `removeIndicators`).

### Lições e progresso de leitura (SPEC-78)

| Português                       | Inglês                                                                      |
| ------------------------------- | --------------------------------------------------------------------------- |
| lição lida (tabela)             | `lesson_reads` / `lessonReads` no Drizzle; `LessonRead`                     |
| lição (do arquivo)              | `Lesson`; leitura: `listLessons`, `findLesson`, `parseLessonMarkdown`       |
| slug da lição                   | `slug` (`lesson_slug` no banco)                                             |
| ordem, título, resumo, corpo    | `order`, `title`, `summary`, `body`                                         |
| progresso de leitura            | `computeProgress` (`readCount`, `total`)                                    |
| lições com a leitura (contrato) | `LessonDto`, `LessonsDto`; `buildLessonsOverview`                           |
| marcar como lida / desmarcar    | `markRead` / `unmarkRead`; corpo `lessonReadBodySchema`; botão `ReadToggle` |
| corpo renderizado               | `LessonBody`                                                                |
| telas                           | `LearnPage` (`/aprender`), `LessonPage` (`/aprender/<slug>`)                |

Arquivos: em `apps/web/src`, `server/lessons/`, `server/contracts/lessons.ts`, `app/api/aprender/`, `app/(app)/aprender/` e `proxy.ts`; a migração `apps/web/drizzle/0009_lesson_reads.sql`. No e2e, `tests/e2e/helpers/lesson-reads.ts` (`removeLessonReads`, `seedLessonReads`, `countLessonReads`) e `helpers/lessons.ts`.

### Quiz de revisão (SPEC-80)

| Português          | Inglês                                                                       |
| ------------------ | ---------------------------------------------------------------------------- |
| quiz de revisão    | `quiz` (`QuizPage`, `QuizRound`, `quiz-round.tsx`)                           |
| pergunta           | `question` (`QuizQuestion`)                                                  |
| banco de perguntas | `quiz bank` (`quiz.json`, `QuizBank`, `loadQuizBank`, `questionsForLessons`) |
| rodada             | `round` (`pickRound`)                                                        |
| resposta certa     | `answer`                                                                     |
| explicação         | `explanation`                                                                |
| acertos            | `correctCount`                                                               |
| nova rodada        | `startNewRound`                                                              |

Arquivos: `content/aprender/quiz.json`; em `apps/web/src`, `server/quiz/bank.ts` e `app/(app)/aprender/quiz/`.

### Glossário pesquisável (SPEC-79)

| Português               | Inglês                                                        |
| ----------------------- | ------------------------------------------------------------- |
| glossário               | `glossary` (`readGlossary`, `parseGlossary`, `GLOSSARY_PATH`) |
| termo                   | `term`                                                        |
| complemento             | `qualifier`                                                   |
| significado             | `meaning`                                                     |
| trecho                  | `segment` (`GlossarySegment`)                                 |
| busca do glossário      | `GlossarySearch`, `matchesQuery`                              |
| normalizar para a busca | `normalizeForSearch`                                          |

Arquivos: em `apps/web/src`, `server/glossary/` e `app/(app)/aprender/glossario/`; no e2e, `tests/e2e/glossary.spec.ts` e `tests/e2e/telas/glossary.spec.ts`.

### Links "por quê?" (SPEC-81)

| Português          | Inglês                                                             |
| ------------------ | ------------------------------------------------------------------ |
| link "por quê?"    | `WhyLink`                                                          |
| lição de cada tela | `WHY_LESSONS`                                                      |
| tela de decisão    | `WhyScreen` (`today`, `portfolio`, `plan`, `signals`, `evolution`) |

Arquivos: em `apps/web/src/app/(app)/`, `why-lessons.ts` e `why-link.tsx`; no e2e, `tests/e2e/why-links.spec.ts` e `tests/e2e/telas/why-links.spec.ts`.

### Open Finance: conexão e investimentos (SPEC-82)

| Português                                    | Inglês                                                              |
| -------------------------------------------- | ------------------------------------------------------------------- |
| conexão (instituição conectada)              | `connection` (`connections`, `ConnectionRow`)                       |
| investimento (item sincronizado)             | `investment` (`investments`)                                        |
| item (identificador na Pluggy)               | `item` (`itemId`, `getItem`)                                        |
| token de conexão                             | `connectToken` (`createConnectToken`)                               |
| conector (instituição)                       | `connector` (`connectorId`, `connectorName`, `connector.isSandbox`) |
| ambiente (sandbox/produção)                  | `environment`                                                       |
| importado (último conjunto válido)           | `imported`                                                          |
| adquirido (tentativa atual, persistido)      | `lastAcquired` (`acquired` na resposta do POST)                     |
| rejeitados (registros inválidos, persistido) | `lastRejected` (`rejected` na resposta do POST)                     |
| status / status de execução                  | `status` / `executionStatus`                                        |
| expiração do consentimento                   | `consentExpiresAt`                                                  |
| conversão para centavos                      | `toCents` (`convertInvestmentMoney`)                                |
| sincronizar a conexão                        | `syncConnection`                                                    |

Arquivos: em `apps/web/src`, `server/open-finance/` (`client.ts`, `config.ts`, `connection.ts`, `handlers.ts`, `money.ts`, `repository.ts`), `server/contracts/open-finance.ts`, `app/api/open-finance/`, `app/(app)/carteira/connect-institution.tsx` e `connect-widget.tsx`; a migração `apps/web/drizzle/0010_open_finance.sql`.

### Open Finance: mapeamento automático (SPEC-83)

| Português                               | Inglês                                                                                             |
| --------------------------------------- | -------------------------------------------------------------------------------------------------- |
| estado do mapeamento                    | `AggregatorMappingStatus` / `mappingStatus` (`mapped`, `suggested`, `pending`, `outside_strategy`) |
| origem do mapeamento                    | `mappingSource` (`automatic`, `manual`)                                                            |
| classe sugerida                         | `suggestedAssetClass`                                                                              |
| entrada de classificação do agregador   | `AggregatorInvestmentInput`                                                                        |
| resultado da classificação do agregador | `AggregatorClassification`                                                                         |
| classificar investimento do agregador   | `classifyAggregatorInvestment`                                                                     |
| posição vinculada ao investimento       | `positionId`                                                                                       |

Arquivos: `packages/core/src/positions.ts`, `apps/web/src/db/schema.ts`, `apps/web/src/server/open-finance/connection.ts` e `repository.ts`, migração `apps/web/drizzle/0013_open_finance_mapping.sql`.

### Open Finance: tela de revisão de mapeamento (SPEC-84)

| Português                             | Inglês                                                        |
| ------------------------------------- | ------------------------------------------------------------- |
| revisão de mapeamento                 | `MappingReview` (`/carteira/mapeamento`)                      |
| resumo de revisão                     | `countInvestmentReviewSummary` (`totalCount`, `pendingCount`) |
| lista de investimentos para revisão   | `listInvestmentsForReview` (`InvestmentReviewDto`)            |
| atualizar mapeamento manual           | `updateInvestmentMapping` / `handlePatchInvestmentMapping`    |
| aguardando revisão / já classificados | `pendingItems` / `reviewedItems`                              |

Arquivos: em `apps/web/src`, `server/contracts/open-finance.ts`, `server/open-finance/` (`repository.ts`, `mapping-handlers.ts`, `session-investments.ts`), `app/api/open-finance/investimentos/`, `app/(app)/carteira/` (`page.tsx`, `mapeamento/`); no e2e, `tests/e2e/zz-mapping-review.spec.ts` e `tests/e2e/telas/mapping-review.spec.ts`.

### Open Finance: sincronização periódica, webhook e frescor (SPEC-85)

| Português                              | Inglês                                                                         |
| -------------------------------------- | ------------------------------------------------------------------------------ |
| última sincronização bem-sucedida      | `lastSyncedAt` (`connections.last_synced_at`)                                  |
| fonte de frescor Open Finance          | `"open_finance"` (`DATA_SOURCES` em `source_freshness`)                        |
| assinatura do webhook Pluggy           | `verifyPluggyWebhookSignature` (`X-Pluggy-Signature`, `PLUGGY_WEBHOOK_SECRET`) |
| rotina periódica Open Finance          | `runOpenFinanceSyncJob` (`POST /api/jobs/open-finance`)                        |
| sincronização desatualizada (> 7 dias) | `isSyncStale`                                                                  |

Arquivos: em `apps/web/src`, `db/schema.ts` + migração `0014_open_finance_freshness.sql`, `server/market-data/freshness.ts`, `server/open-finance/` (`config.ts`, `client.ts`, `repository.ts`, `connection.ts`, `handlers.ts`, `webhook.ts`, `sync-job.ts`), `app/api/jobs/open-finance/route.ts`, `app/api/open-finance/webhook/route.ts`, `proxy.ts`, `app/(app)/carteira/connect-institution.tsx`; no e2e, `tests/e2e/zz-open-finance-sync.spec.ts` e `tests/e2e/telas/open-finance-freshness.spec.ts`.

### Open Finance: contas e caixa disponível (SPEC-113)

| Português                                  | Inglês                                                                    |
| ------------------------------------------ | ------------------------------------------------------------------------- |
| contas (do Open Finance)                   | `accounts` (tabela; `AccountValues`, `normalizeAccount`)                  |
| conta de depósito                          | `deposit` (`kind`)                                                        |
| conta de cartão de crédito                 | `credit_card` (`kind`)                                                    |
| caixa disponível                           | `availableCash` (núcleo, RN-26); `caixa` / `CashDto` na API               |
| conta lida pelo caixa                      | `CashAccount`                                                             |
| estado das contas na conexão               | `accounts_status` (`accountsStatus`), `accounts_synced_at`                |
| precisa autorizar contas                   | `not_authorized`                                                          |
| contas não atualizadas na última tentativa | `failed`                                                                  |
| produtos pedidos no Connect Token          | `REQUESTED_PRODUCTS`                                                      |
| recurso sincronizado / coleta do recurso   | `SyncedResource` / `collectResource` (`resource-sync.ts`)                 |
| finanças (serviço e rota)                  | `finances` (`loadFinances`, `FinancesDto`, `GET /api/financas`)           |
| reautorizar                                | botão "Reautorizar" (fluxo de reconexão)                                  |

Arquivos: `packages/core/src/cash.ts`; em `apps/web/src`, `db/schema.ts` + migração `0017_accounts.sql`, `server/open-finance/` (`client.ts`, `money.ts`, `resource-sync.ts`, `resource-repository.ts`, `accounts.ts`, `accounts-repository.ts`, `connection.ts`, `sync-job.ts`), `server/finances/`, `server/contracts/finances.ts`, `app/api/financas/route.ts`, `app/(app)/carteira/` (`page.tsx`, `cash-line.ts`, `connect-institution.tsx`), `lib/format.ts` (`formatDayMonth`); no e2e, `tests/e2e/zz-open-finance-accounts.spec.ts` e `tests/e2e/telas/cash.spec.ts`.

### Aporte sugerido pelo saldo (SPEC-114)

| Português                   | Inglês                                                                                                   |
| --------------------------- | -------------------------------------------------------------------------------------------------------- |
| aporte sugerido pelo saldo  | `suggestedContribution` (núcleo, RN-27); `ContributionSuggestionDto`, `loadContributionSuggestion`       |
| reserva                     | `reserveCents` (preferência; coluna `preferences.reserve_cents`)                                         |
| obrigações próximas         | `dueObligationsCents` (entrada do núcleo); `dueObligationsFrom` (adaptador do `FinancesDto`)             |
| obrigações consideradas     | `obligationsConsidered` (`false` quando não há dados de obrigações: "obrigações não consideradas")       |
| obrigações incompletas      | `obligationsIncomplete` (alguma vencida ou próxima sem valor: o desconto usa o total conhecido e avisa)  |

Arquivos: `packages/core/src/suggested-contribution.ts`; em `apps/web/src`, `db/schema.ts` + migração `0018_preferences_reserve.sql`, `server/contracts/preferences.ts`, `server/contracts/plan.ts`, `server/preferences/repository.ts`, `server/plan/contribution-suggestion.ts`, `server/plan/session-plan.ts`, `app/(app)/plano/` (`contribution-suggestion.tsx`, `plan-simulator.tsx`, `plan-text.ts`), `app/(app)/perfil/plan-preferences-form.tsx`; no e2e, `tests/e2e/zz-plan-suggestion.spec.ts`, `tests/e2e/perfil.spec.ts` e `tests/e2e/telas/plan-suggestion.spec.ts`.

### Cartões de crédito e faturas (SPEC-115)

| Português                                    | Inglês                                                                                       |
| -------------------------------------------- | -------------------------------------------------------------------------------------------- |
| obrigação                                    | `Obligation` (`source`, `amountCents` ou `null` = valor não informado, `dueDate`)            |
| origem da obrigação                          | `ObligationSource` (`"credit_card"` ou `"loan"`, este pela SPEC-116)                         |
| estado da obrigação                          | `ObligationState`: vencida `overdue`, próxima `upcoming`, futura `future`, sem data `no_date`, quitada `settled` |
| quitada                                      | `settled`: data passada sem nada devido (valor 0); é a leitura de "valor maior que zero" de RN-28 e não conta como vencida. No cartão, fatura zerada ou paga é quitada, vencida ou não |
| classificar a obrigação                      | `classifyObligation(obligation, today)` (RN-28, datas civis de São Paulo)                    |
| total das obrigações próximas                | `dueObligationsTotal` (vencidas + próximas com valor)                                        |
| obrigações incompletas                       | `dueObligationsIncomplete` (vencida ou próxima sem valor; RN-30)                             |
| horizonte das obrigações próximas            | `OBLIGATION_HORIZON_DAYS` (30 dias)                                                          |
| somar dias a uma data civil                  | `addDays` (`competence.ts`)                                                                  |
| cartão de crédito                            | `CreditCard` (núcleo); `CardDto` / `cartoes` na API                                          |
| resumo do cartão                             | `summarizeCreditCard` (`CreditCardSummary`)                                                  |
| limite usado                                 | `usedLimitCents` (`max(0, balance)` do cartão; inclui parcelas futuras, não é a fatura)       |
| uso do limite                                | `usageBasisPoints` (limite usado ÷ limite, pontos-base, 8000 = 80,00%)                       |
| fatura (fechada) de cartão                   | `CreditCardBillInput` (da Pluggy) / `CreditCardBill` (gravada: `totalCents`, `paidCents`, `dueDate`, `closingDate`) |
| fatura a vencer                              | `billCents` (valor ainda devido: `max(0, total − pago)`); `billTotalCents` é o total          |
| escolher a fatura relevante                  | `selectCreditCardBill(bills, today)` (vencimento mais próximo a partir de hoje; senão a mais recente) |
| faturas do cartão na Pluggy                  | `PluggyClient.listBills(accountId)` (`GET /bills`); `normalizeBill`, `withBill` (`accounts.ts`) |
| colunas da fatura                            | `bill_total_cents`, `bill_paid_cents`, `bill_due_date`, `bill_closing_date` em `accounts`     |
| fatura aberta (ciclo corrente)               | não calculada (fora de escopo da SPEC-115)                                                   |
| fatura como obrigação                        | `creditCardObligation(card, today)` (sem fatura, zerada ou paga não é obrigação; vencida sem pagamento registrado tem valor `null`) |
| obrigações (bloco da API)                    | `obrigacoes` / `ObligationsDto` (`considered`, `dueTotalCents`, `incomplete`, `outdated`, `items`); `collectObligations` |
| estado dos cartões na conexão                | `credit_cards_status` (`creditCardsStatus`), `credit_cards_synced_at`                        |
| precisa autorizar cartões                    | `not_authorized` em `credit_cards_status`                                                    |
| cartões não atualizados na última tentativa  | `failed` em `credit_cards_status`                                                            |
| coleta de vários recursos numa busca         | `collectResources` (`resource-sync.ts`)                                                      |

Arquivos: `packages/core/src/obligations.ts`, `credit-cards.ts` e `competence.ts` (`addDays`); em `apps/web/src`, `db/schema.ts` + migração `0019_credit_cards_status.sql`, `server/open-finance/` (`resource-sync.ts`, `resource-repository.ts`, `accounts.ts`, `accounts-repository.ts`, `connection.ts`, `repository.ts`, `handlers.ts`, `sync-job.ts`), `server/finances/service.ts`, `server/contracts/finances.ts`, `server/plan/contribution-suggestion.ts`, `app/(app)/carteira/connect-institution.tsx`.

### Empréstimos (SPEC-116)

| Português                                      | Inglês                                                                                          |
| ---------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| empréstimos (tabela)                           | `loans`; `LoanValues` (normalizado), `LoanRow` (leitura), `LoansDto` / `emprestimos` na API      |
| saldo devedor                                  | `outstanding_balance_cents` (`outstandingBalanceCents`)                                         |
| parcela                                        | `installment_cents` (`installmentCents`): último pagamento regular                              |
| próximo vencimento                             | `next_due_date` (`nextDueDate`)                                                                 |
| vencimento final                               | `maturity_date` (`maturityDate`)                                                                |
| taxa anual                                     | `interest_rate` (`interestRate`), fração                                                        |
| calcular o próximo vencimento                  | `nextInstallmentDueDate` (núcleo; `LoanPeriodicity`)                                            |
| parcela como obrigação                         | `loanObligation` (empréstimo quitado não é obrigação)                                           |
| resumo dos empréstimos                         | `summarizeLoans` (`LoansSummary`)                                                               |
| empréstimo quitado                             | `isLoanSettled` (saldo devedor 0)                                                               |
| empréstimo incompleto                          | `isLoanIncomplete`, `loanMissingFields` (RN-30, "Empréstimo com dados incompletos")              |
| normalizar empréstimo                          | `normalizeLoan` (`"ignored"` = cheque especial, fora do escopo)                                 |
| gravar e ler empréstimos                       | `replaceLoans`, `listLoansForUser` (`loans-repository.ts`)                                      |
| registro fora do escopo                        | `IGNORED_RECORD` (`resource-sync.ts`)                                                           |
| estado dos empréstimos na conexão              | `loans_status` (`loansStatus`), `loans_synced_at`                                               |
| precisa autorizar empréstimos                  | `not_authorized` em `loans_status`                                                              |
| empréstimos não atualizados na última tentativa | `failed` em `loans_status`                                                                     |

Arquivos: `packages/core/src/loans.ts` e `obligations.ts` (`loanObligation`); em `apps/web/src`, `db/schema.ts` + migração `0020_loans.sql`, `server/open-finance/` (`client.ts`, `resource-sync.ts`, `resource-repository.ts`, `loans.ts`, `loans-repository.ts`, `connection.ts`, `repository.ts`, `handlers.ts`, `sync-job.ts`), `server/finances/service.ts`, `server/contracts/finances.ts`, `server/contracts/open-finance.ts`, `server/plan/contribution-suggestion.ts`, `app/(app)/carteira/connect-institution.tsx`; no e2e, `tests/e2e/zz-open-finance-loans.spec.ts`.

### Fluxo de caixa do mês (SPEC-117)

| Português                                          | Inglês                                                                                      |
| -------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| totais do fluxo de caixa (tabela)                  | `cash_flow_totals` (uma linha por conta de depósito e competência)                          |
| transação (na memória)                             | `CashFlowTransaction` (`status`, `direction`, `amountCents`, `date`, `categoryId`)           |
| entradas                                           | `inflow` (`inflowCents`, `inflow_cents`)                                                    |
| saídas                                             | `outflow` (`outflowCents`, `outflow_cents`)                                                 |
| resultado do mês                                   | `result` (`resultCents` = entradas − saídas)                                                |
| totais de uma competência                          | `CashFlowTotals` (com as contagens: `CompetenceCashFlow`)                                    |
| transação conta no fluxo                           | `countsInCashFlow` (RN-29: lançada e sem transferência própria)                             |
| entradas e saídas por competência                  | `cashFlowByCompetence`                                                                      |
| fluxo de caixa do mês (várias contas)              | `monthCashFlow` (`MonthCashFlow`)                                                           |
| transferência entre contas do próprio usuário      | `isOwnTransferCategory` (`categoryId` do grupo `04`, `OWN_TRANSFER_CATEGORY_GROUP`)         |
| transações lançadas / sem categoria                | `postedCount` / `uncategorizedCount` (`posted_count`, `uncategorized_count`; `CategoryCoverage`) |
| categorias indisponíveis                           | `categoriesUnavailable` (`monthCategoryCoverage`: mais da metade das lançadas sem categoria) |
| normalizar transação                               | `normalizeTransaction` (`transactions.ts`)                                                  |
| janela de leitura                                  | `transactionWindow` (competência corrente e anterior, com um dia de folga)                  |
| paginação por cursor                               | `fetchAllCursorPages`, `MAX_TRANSACTION_PAGES_PER_ACCOUNT`                                  |
| gravar e ler os totais                             | `replaceCashFlowTotals`, `readCashFlowCoverage`, `listMonthTotals` (`cash-flow-repository.ts`) |
| etapa das transações                               | `collectTransactions` (`cash-flow-sync.ts`)                                                 |
| estado das transações na conexão                   | `transactions_status` (`transactionsStatus`), `transactions_synced_at`                      |
| bloco do mês em `/api/financas`                    | `mes` (`MonthBlockDto`, `MonthCashFlowDto`: `current`, `previous`)                          |

Arquivos: `packages/core/src/cash-flow.ts`; em `apps/web/src`, `db/schema.ts` + migração `0021_cash_flow_totals.sql`, `server/open-finance/` (`client.ts`, `resource-sync.ts`, `resource-repository.ts`, `transactions.ts`, `cash-flow-repository.ts`, `cash-flow-sync.ts`, `connection.ts`, `repository.ts`, `handlers.ts`, `sync-job.ts`), `server/finances/service.ts`, `server/contracts/finances.ts`, `server/contracts/open-finance.ts`.

### Saúde financeira: estado e alertas (SPEC-118)

| Português                                   | Inglês                                                                                                  |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| saúde financeira (estado e alertas)         | `financialHealth(input)` (núcleo; `FinancialHealthInput`, `FinancialHealth`)                             |
| estado da saúde financeira                  | `FinancialHealthState`: Estável `stable`, Atenção `attention`, Incompleto `incomplete`                  |
| gravidade do alerta                         | `AlertSeverity`: Alta `high`, Média `medium`, Informativa `info` (`HEALTH_ALERT_SEVERITY`)              |
| alerta                                      | `HealthAlert` (`code`, `severity`, `facts`); `HealthAlertFacts` (só números, contagens e datas)         |
| código do alerta                            | `HealthAlertCode`, na ordem de `HEALTH_ALERT_ORDER`                                                     |
| Caixa não cobre as obrigações               | `cash_below_obligations`                                                                                |
| Liquidez não calculada                      | `liquidity_unknown` (`missingCash`, `missingObligationValue`, `outdatedObligations`)                    |
| Saídas maiores que entradas                 | `outflow_exceeds_inflow`                                                                                |
| Cartão com uso alto                         | `high_card_usage`; limite `HIGH_CARD_USAGE_BASIS_POINTS` (8000 = 80%)                                   |
| Parcelas pesam nas entradas                 | `installments_weigh_on_inflow`; limite `INSTALLMENTS_INFLOW_SHARE_BASIS_POINTS` (3000 = 30%)            |
| Empréstimo com dados incompletos            | `loan_incomplete`                                                                                       |
| Fatura a vencer                             | `card_bill_due`                                                                                         |
| Mês sem categorias                          | `month_uncategorized` (informativo; RN-29)                                                              |
| frase do alerta                             | `alertMessage` (`server/finances/health-text.ts`)                                                       |
| estado (bloco da API)                       | `estado` / `HealthDto` (`state`, `alerts` com `HealthAlertDto`, `resources`); `buildHealth`             |
| estado agregado do recurso                  | `ResourceState`: `ok`, `not_authorized`, `failed`, `pending` (todas nulas), `no_connection`; `aggregateResourceState` |
| obrigação desatualizada                     | `outdated` (`Obligation`, `ObligationItemDto`, `ObligationsDto`): recurso com falha, não autorizado ou de mais de 7 dias; `isOutdatedResource` |
| dado antigo                                 | `isStaleObservation` (núcleo, `STALE_AFTER_DAYS = 7`); `isSyncStale` (`lib/freshness.ts`)                |
| data civil em DD/MM                         | `formatCivilDayMonth`                                                                                   |
| âncora da conexão na Carteira               | `/carteira#open-finance` (`OPEN_FINANCE_HREF`)                                                          |
| precisa autorizar transações                | `not_authorized` em `transactions_status` (`transactionsStatusLabel`)                                   |

Arquivos: `packages/core/src/financial-health.ts`, `obligations.ts` (`outdated`) e `cash.ts` (`isStaleObservation`); em `apps/web/src`, `server/finances/` (`service.ts`, `health-text.ts`, `resource-states.ts`), `server/contracts/finances.ts`, `server/open-finance/` (`accounts-repository.ts`, `loans-repository.ts`), `lib/freshness.ts`, `lib/format.ts`, `app/(app)/financas/` (`page.tsx`, `finances-text.ts`), `app/(app)/page.tsx`, `app/(app)/carteira/` (`page.tsx`, `connect-institution.tsx`), `components/Section/Section.tsx`; no e2e, `tests/e2e/zz-finances.spec.ts` e `tests/e2e/telas/finances.spec.ts`.

### Open Finance: eventos do webhook e reprocessamento (SPEC-119)

| Português                          | Inglês                                                                                                 |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------ |
| evento do webhook                  | `webhookEvent` (`WebhookEventRow`, `WebhookEventDto`, tabela `open_finance_webhook_events`)            |
| falhou                             | `"failed"`                                                                                             |
| tentativas                         | `attempts`                                                                                             |
| último erro                        | `lastError` (`last_error`; `WebhookErrorCode`, `WebhookEventErrorCode`)                                |
| códigos da falha                   | `rate-limited`, `provider-error`, `item-not-found`, `item-rejected`, `sync-failed`                     |
| traduzir a exceção em código       | `toWebhookErrorCode`                                                                                   |
| evento preso                       | `processing-timeout` (`WEBHOOK_STUCK_AFTER_SECONDS = 900`, `effectiveWebhookEventStatus`)              |
| processamento comum                | `processWebhookEvent`                                                                                  |
| marcar falha                       | `failWebhookEvent`                                                                                     |
| reprocessar                        | `claimWebhookEventForReprocess`, `handleReprocessWebhookEvent`                                         |
| lista de eventos                   | `listWebhookEventsForUser`, `handleListWebhookEvents`, `loadSessionWebhookEvents`, `WebhookEventList`  |
| evento do usuário                  | `findWebhookEventForUser` (dono e ambiente pela conexão do mesmo `item_id`)                            |

Arquivos: em `apps/web/src`, `db/schema.ts` + migração `0022_webhook_event_failures.sql`, `server/open-finance/` (`repository.ts`, `webhook.ts`, `webhook-error-code.ts`, `webhook-events.ts`, `session-webhook-events.ts`), `server/contracts/open-finance.ts`, `app/api/open-finance/eventos/`, `app/(app)/perfil/eventos/`.

### Lembrete mensal e aviso da Selic (SPEC-94)

| Português                         | Inglês                                                     |
| --------------------------------- | ---------------------------------------------------------- |
| lembretes                         | `reminders` (`pendingReminders`, `runRemindersJob`)        |
| registro de avisos enviados       | `notification_log` (`notificationLog` no Drizzle)          |
| lembrete "plano disponível"       | `"plan-available"`                                         |
| aviso "a Selic mudou"             | `"selic-change"`                                           |
| canal do Telegram                 | `TelegramConfig` (`TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`) |

Arquivos: em `apps/web/src`, `db/schema.ts` + migração `0016_notification_log.sql`, `server/notifications/` (`telegram.ts`, `reminders.ts`, `reminders-job.ts`), `app/api/jobs/lembretes/`; agenda em `apps/web/scripts/scheduler.mjs`.

### Chave de API e CLI de leitura (SPEC-95)

| Português                    | Inglês                                                                 |
| ---------------------------- | ---------------------------------------------------------------------- |
| chave de API                 | `apiKey` (`api_keys`, `ApiKeyDto`)                                     |
| escopo                       | `scope` (único valor: `read`)                                          |
| prefixo da chave             | `prefix` (`apiKeyPrefix`)                                              |
| último uso                   | `lastUsedAt`                                                           |
| revogada em                  | `revokedAt`                                                            |
| rotas liberadas para chave   | `isApiKeyRouteAllowed`                                                 |
| requisição com chave         | `Authorization: Bearer` (`readBearer`, `readRequestUserId`)            |
| CLI de leitura               | `ankyra` (`runAnkyraCli`, `npm run --silent ankyra -- <comando>`)      |

Arquivos: em `apps/web/src`, `db/schema.ts` + migração `0023_api_keys.sql`, `server/api-keys/`, `server/auth/request-user.ts`, `app/api/chaves/`, `app/(app)/perfil/api-keys-section.tsx`, `cli/ankyra.ts`.

### Servidor MCP (SPEC-96)

| Português | Inglês |
| --- | --- |
| servidor MCP | `ankyra-mcp` (`createAnkyraMcpServer`, `npm run --silent ankyra:mcp`) |
| cliente HTTP compartilhado | `requestApi`, `readApiConfig` (`cli/api-client.ts`) |
| mês corrente e patrimônio | ferramenta `get_today` |
| posições | ferramenta `get_positions` |
| evolução | ferramenta `get_evolution` |
| lista de fechamentos | ferramenta `list_month_closes` |
| fechamento de um mês | ferramenta `get_month_close` (argumento `competence`) |
| simulação do plano | ferramenta `simulate_plan` (argumentos `contributionCents` e `mode`) |

Arquivos: em `apps/web/src/cli/`, `api-client.ts`, `ankyra-mcp.ts` e testes; `server/api-keys/access.ts` ganha a simulação.
