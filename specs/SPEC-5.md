# SPEC-5: padroniza os documentos e a config ao padrão da fábrica

**Issue:** #5 · **PRD:** RNF-10 (idioma) · **Classe:** implementacao-complexa · **Tamanho:** M
**Status:** aprovada · **Atualizada em:** 2026-11-12

## Contexto
O `CLAUDE.md` manda que o código use nomes em inglês e que, onde a documentação antiga contradiz a fábrica, valha a fábrica. Hoje a documentação ainda tem nomes de domínio em português (`blocoBrasil`, `planoDoMes`), as chaves de `config/metodologia-v1.json` e `config/copom.json` em português, e o fluxo antigo (papéis `@dev`/`@qa`/`@architect`, branches `story/...`, commits com `[2.2]`, `npm run`). As stories do épico 2 vão ser implementadas em cima desses nomes, então a padronização precisa vir antes do primeiro código de domínio.

## Objetivo
Documentos e config passam a usar nomes de domínio em inglês e o fluxo da fábrica, sem nenhum valor, regra ou número da metodologia alterado.

## Comportamento esperado
1. As chaves das duas configs são renomeadas pelo mapa abaixo. Valores, ordem e estrutura ficam iguais. Os códigos de classe (`CDI`, `IMAB5`, `IBOV`, `IMAB5P`, `IRFM`, `GLOBAL`) e as chaves de `referencias` (`CDI`, `LCI92`) não mudam.

   | `metodologia-v1.json` | novo | | `copom.json` | novo |
   |---|---|---|---|---|
   | `nome` | `name` | | `fonte` | `source` |
   | `versao` | `version` | | `reunioes` | `meetings` |
   | `congelada_em` | `frozen_at` | | `inicio` | `start` |
   | `inicio_acompanhamento` | `tracking_start` | | `fim` | `end` |
   | `pesos_alvo` | `target_weights` | | `pendente` | `pending` |
   | `bloco_brasil` | `brazil_block` | | | |
   | `regra_ciclo_selic` | `selic_cycle_rule` | | | |
   | `rebalanceamento` | `rebalancing` | | | |
   | `veiculos` | `vehicles` | | | |
   | `referencias` | `benchmarks` | | | |
   | `criterios_revisao` | `review_criteria` | | | |

2. Os identificadores em português dentro de `docs/` (hoje em `camelCase`) passam ao inglês pelo mapa abaixo, e o glossário ganha a tabela completa português → inglês.

   | Português | Inglês | | Português | Inglês |
   |---|---|---|---|---|
   | `blocoBrasil` | `brazilBlock` | | `obterSinais` | `getSignals` |
   | `planoDoMes` | `monthlyPlan` | | `obterHoje` | `getToday` |
   | `serieSelic` | `selicSeries` | | `obterEvolucao` | `getEvolution` |
   | `variacaoPp` | `changePp` | | `obterCarteira` | `getPortfolio` |
   | `executavelCentavos` | `executableCents` | | `mudancaAposFechamento` | `changeAfterClose` |
   | `calculadaCentavos` | `computedCents` | | `mesDaJanela` | `windowMonth` |
   | `aporteCentavos` | `contributionCents` | | `fimDaJanela` | `windowEnd` |
   | `somadoNaAncoraCentavos` | `addedToAnchorCents` | | `foraDoCalendario` | `outsideCalendar` |
   | `impostoEstimadoCentavos` | `estimatedTaxCents` | | `fechamentoExistente` | `existingClose` |
   | `salvarPosicoes` | `savePositions` | | `estadoSinal` | `signalState` |
   | `proximoRebalanceamento` | `nextRebalancing` | | `estadoDoCiclo` | `cycleState` |
   | `proximaReuniao` | `nextMeeting` | | `estadoAnterior` | `previousState` |
   | `mesesDesde` | `monthsSince` | | `dataInicial` / `dataFinal` | `startDate` / `endDate` |
   | `carregarMetodologia` | `loadMethodology` | | `conclusaoDoMes` | `monthCompletion` |
   | `ultimoDia` | `lastDay` | | `concluirMes` | `completeMonth` |
   | `ultimaMudanca` | `lastChange` | | `calendarioCopom` | `copomCalendar` |
   | `tipoPlano` / `tipoDoPlano` | `planType` | | `calcularPlano` | `computePlan` |
   | `tipoIndicadoPelaRegra` | `ruleIndicatedType` | | `baseCem` | `base100` |
   | `simularPlano` | `simulatePlan` | | `baseCalculo` | `calculationBase` |
   | `simularMudanca` | `simulateChange` | | `atualizarDados` | `refreshData` |
   | `pesosEfetivos` | `effectiveWeights` | | `agruparPorClasse` | `groupByClass` |
   | `ordemMinima` | `minimumOrder` | | `acimaDoAlvo` | `aboveTarget` |

   Termo em português que aparecer em código ou chave e não estiver no mapa: quem implementa dá o nome em inglês e acrescenta a linha ao glossário. Se renomear mudar o sentido de uma regra, é desvio relevante: pare e pergunte na issue.
3. Os textos em prosa, de interface e os nomes de RN, RF e RNF continuam em português e com o mesmo identificador.
4. Nas stories, nos épicos, em `AGENTS.md`, `README.md` e `docs/qa/estrategia-de-testes.md`, o fluxo antigo é trocado pelo da fábrica: branch `story/<id>-<slug>` vira "a branch da issue"; commit `[2.2]` vira Conventional Commits; `@dev`, `@qa` e `@architect` viram "issue e PR"; `npm run lint`, `typecheck`, `test` e `e2e:smoke` viram `make lint`, `make test` e `make e2e`. Scripts sem alvo no `Makefile` (`npm run dev`, `db:*`, `dados:*`, `e2e:critical`) ficam como `npm run`.
5. `docs/stories/_modelo.story.md` perde a linha `Executor`/`Portão` e ganha `**Issue:** #<nº>`, apontando para a issue que conduz a story.
6. `docs/operations/ambiente-local.md` usa `make` nos portões de qualidade; o resto dos comandos fica como está.

Casos-limite:
- As tabelas de `docs/dominio/vetores-de-teste.md` (linhas com `|`) não podem mudar. Só o texto fora das tabelas pode ser tocado, e só para os nomes do mapa.
- Uma chave que aparece também como texto corrido num valor (por exemplo, "bloco Brasil" na `regra_ciclo_selic`) não é renomeada: só chaves e identificadores.
- Os valores de texto das configs (`regra_ciclo_selic`, `rebalanceamento`, `veiculos`, `criterios_revisao`) continuam em português e idênticos.

## Critérios de aceite
| ID | Critério | Verificação |
|---|---|---|
| CA1 | Os dois arquivos de `config/` são JSON válido com as chaves do mapa e sem nenhuma chave antiga | manual: script de uma execução que carrega os dois arquivos e lista as chaves |
| CA2 | Todo valor do `metodologia-v1.json` e do `copom.json` novos é idêntico ao da `origin/main`, pelo mapa de chaves (inclusive ordem das reuniões e dos arrays) | manual: script de uma execução compara `git show origin/main:<arquivo>` com o novo; a saída vai para a story como evidência |
| CA3 | `git diff origin/main -- docs/dominio/vetores-de-teste.md` não altera nenhuma linha que contenha `\|` | manual: o `git diff` filtrado por linhas de tabela sai vazio |
| CA4 | O conjunto de identificadores `RN-xx`, `RF-xx` e `RNF-xx` em `docs/` é o mesmo antes e depois | manual: `grep -rhoE '\b(RN\|RF\|RNF)-[0-9]+' docs \| sort -u` igual nas duas versões |
| CA5 | Nenhum identificador `camelCase` do mapa de identificadores resta em `docs/`, `AGENTS.md` e `README.md` | manual: `grep` pelas chaves do mapa sai vazio |
| CA6 | `@dev`, `@qa`, `@architect`, `story/<id>`, commits `[x.y]` e `npm run lint\|typecheck\|test\|e2e:smoke` não aparecem mais em `docs/`, `AGENTS.md` e `README.md` | manual: `grep` pelos padrões sai vazio |
| CA7 | `docs/dominio/glossario.md` tem a tabela português → inglês com os blocos, as chaves das configs e os identificadores do mapa | manual: leitura do arquivo |
| CA8 | `docs/stories/_modelo.story.md` não tem `Executor` nem `Portão` e tem `**Issue:**` | manual: leitura do arquivo |
| CA9 | `docs/operations/ambiente-local.md` usa `make lint`, `make test` e `make e2e` nos portões e mantém os demais comandos | manual: leitura do arquivo |
| CA10 | Se o `packages/core/test/methodology-config.test.ts` (issue #1) já estiver na `main`, ele lê `target_weights` e `make test` passa | unitário, quando a #1 já tiver sido integrada; senão, não se aplica e a #1 passa a usar a chave nova (veja Decisões) |
| CA11 | O PR altera só `config/`, `docs/`, `AGENTS.md`, `README.md`, a story 5 (se houver) e `specs/SPEC-5.md`; nada de código | manual: `git diff origin/main --stat` |

## Fora de escopo
- Mudar qualquer valor, peso, regra ou número da metodologia, ou do `copom.json` (v2 é outra issue, ADR 0004).
- Traduzir a prosa da documentação ou os textos de interface.
- Implementar código ou o `Makefile` (issue #1).
- Atualizar as reuniões do Copom de 2027 (story 3.4).

## Desenho técnico
**Arquivos e módulos:**
- `config/metodologia-v1.json`, `config/copom.json`: só as chaves.
- `docs/dominio/glossario.md`, `docs/dominio/regras-de-negocio.md`, `docs/dominio/vetores-de-teste.md` (só texto fora de tabelas), `docs/arquitetura/*.md`, `docs/metodologia/carteira-ancora-v1.md`: nomes do mapa.
- `docs/stories/*.md` (10 stories e `_modelo.story.md`), `docs/epics/*.md` (8), `docs/qa/estrategia-de-testes.md`, `docs/operations/ambiente-local.md`, `AGENTS.md`, `README.md`: fluxo da fábrica.
- Um script de uma execução, em pasta temporária e fora do repositório, para CA1 e CA2.

**Dados:** nenhum.

**Interfaces:** nenhuma. As funções e chaves dos mapas são nomes de documentação; o código chega no épico 2.

**Decisões:**
- O mapa de chaves e de identificadores desta spec é o contrato dos nomes em inglês — o `CLAUDE.md` delega à spec o nome de cada termo (recomendação da triagem). Alternativa descartada: cada story nomear os próprios termos, porque a issue pede a padronização num só lugar.
- A prova de que os valores não mudam é um script de uma execução que compara a `origin/main` com o novo pelo mapa de chaves; o resultado vai para a story como evidência (recomendação da triagem). Alternativa descartada: teste permanente no `packages/core`, porque o núcleo ainda não existe.
- Fluxo da fábrica nas stories e épicos no lugar dos papéis e comandos antigos, porque o `CLAUDE.md` manda que ele valha (recomendação da triagem). Alternativa descartada: manter os papéis como histórico.
- `referencias` vira `benchmarks`, que traduz "régua" do glossário. Alternativa descartada: `references`, que sugere bibliografia.
- `npm run` sem alvo no `Makefile` continua como está, porque o `Makefile` da #1 só tem `lint`, `test` e `e2e`. Alternativa descartada: criar os alvos aqui, fora do escopo.
- Ordem com a #1: esta issue entra **depois** da #1. Assim a #1 cria o `Makefile` e o teste dos pesos com a chave `pesos_alvo`, e esta issue atualiza o teste e o `ambiente-local.md`. Alternativa descartada: entrar antes, porque a #1 teria de escrever o teste com a chave nova e os dois PRs conflitariam nos mesmos documentos.

**Fontes da documentação:**
- Nenhuma biblioteca é usada.
- gh 2.103.3 — nenhuma flag do `gh` é citada neste desenho.

**ADR:** nenhum. A renomeação segue o `CLAUDE.md` e o ADR 0004 (versão imutável) continua valendo.

## Testes
- CA1 e CA2: o script carrega os dois JSON antigos (`git show origin/main:`) e os novos, aplica o mapa de chaves às chaves antigas, e confere igualdade profunda; sai com erro se algum valor diferir.
- CA3: `git diff origin/main -- docs/dominio/vetores-de-teste.md | grep '^[+-].*|'` sai vazio.
- CA4 a CA6: `grep` com as listas desta spec.
- CA7 a CA9 e CA11: leitura e `git diff origin/main --stat`.
- CA10: `make test`, só se a #1 já estiver integrada.
- Comandos: `make lint` e `make test` quando existirem na `main` (dependem da #1); antes disso, os `grep` e o script acima.

## Passos de produção
nenhum

## Riscos e dúvidas
- A #1, ainda aberta, cria o teste que lê `pesos_alvo` e atualiza `ambiente-local.md` e a story 1.1: conflitos de merge nos mesmos arquivos. Mitigação: integrar a #1 primeiro e fazer o rebase desta branch.
- A spec da #1 (`specs/SPEC-1.md`, na branch dela) cita `pesos_alvo`; ela é histórico e não é editada aqui.
- O mapa foi levantado por `grep` de `camelCase`; termos em português fora desse padrão (por exemplo, valores como `dentro`/`fora`) podem existir. A implementação os acrescenta ao glossário e escala se mudar sentido de regra.
- Renomear identificadores em `regras-de-negocio.md` não pode alterar a redação das regras RN-xx além do nome do termo.

## Histórico
- 2026-11-12: criação.
- 2026-11-12: aprovada.
