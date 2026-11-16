# SPEC-18: adiciona a série teórica e a fixture de referência

**Issue:** #18 · **PRD:** F7 (item 9 do fatiamento; story `docs/stories/2.5.serie-teorica-e-fixture.story.md`) · **Classe:** implementacao-simples · **Tamanho:** G
**Status:** aprovada · **Atualizada em:** 2026-11-16

## Contexto
A F7 (evolução contra a régua) compara a cota teórica da metodologia com a cota real, o CDI e a LCI 92% em base 100 (RN-16). A cota teórica precisa coincidir com a da implementação de referência, que é o oráculo dos testes (ADR 0002, ADR 0003). Esta issue entrega o motor puro em `packages/core` e as fixtures que provam a coincidência; o gráfico e a cota real (RN-17) ficam para o Épico 5.

## Objetivo
`packages/core` simula a cota teórica mês a mês, calcula a TIR e as séries em base 100, e os testes provam, contra as fixtures da referência, que a cota coincide em todos os meses (1e-9), que os meses com o bloco Brasil fora são os mesmos e que as TIRs de conferência dão 12,7% e 13,5% a.a.

## Comportamento esperado
**`simulate(input)`**, com `input = { returns, selicSeries, start, end, initial, contribution, methodology }`, valores em `number` (reais, ponto flutuante):
1. **Início:** `state = cycleState(selicSeries, start − 1).state`, `w = effectiveWeights(methodology, state)`, `position[c] = w[c] × initial`, `quota = 1`, `cashFlows = [−initial]`.
2. **Para cada mês `m` de `start` a `end`, inclusive, nesta ordem:**
   1. `before = soma(position)`; `position[c] *= 1 + returns[m][c]`; `quota *= soma(position) / before` (a cota é medida antes do aporte);
   2. `type = planType(selicSeries, m)` (#16) e `newState = cycleState(selicSeries, m).state`; `w = effectiveWeights(methodology, newState)`;
   3. `position[c] += w[c] × contribution`;
   4. se `type.type = "rebalance"` (mudança de estado ou fechamento de trimestre, RN-06): `position[c] = w[c] × soma(position)`;
   5. `cashFlows.push(−contribution)` e registra `{ month: m, wealth: soma(position), quota, brazilOutside: newState = "outside" }`.
3. **Fim:** soma `wealth` do último mês ao último fluxo de caixa.

O passo 2.2 reproduz o `simular` da referência: lá, o rebalanceamento acontece quando `novo ≠ st` ou o mês fecha trimestre, e `st` é o estado do mês anterior, que é o `cycleState(m − 1)` do `planType`.

**`irr(cashFlows)`:** a taxa mensal `r` que zera `Σ cashFlows[i] / (1 + r)^i`, achada por bisseção em `[−0,5; 0,5]` com 200 iterações (como o `tir` da referência), e devolvida anual: `(1 + r)^12 − 1`.

**`base100(monthlyReturns, multiplier = 1)`:** a série `100 × Π(1 + multiplier × r)` acumulada mês a mês, um valor por mês (o primeiro já com o retorno do primeiro mês). CDI: `base100(cdi)`; LCI 92%: `base100(cdi, 0.92)`. A base 100 fica no fechamento do mês anterior ao primeiro retorno; para a v1, o chamador passa os retornos a partir do `tracking_start` (RN-16).

**Entradas recusadas, com `RangeError`:**

| Entrada | Exemplo |
|---|---|
| `start` depois de `end`, ou competência inválida | `start: "2026-10"`, `end: "2026-09"` |
| mês de `start` a `end` sem retorno, ou classe sem retorno ou com retorno não finito | falta `2015-03`, ou `IBOV: NaN` |
| `initial` menor ou igual a 0, ou não finito | `0` (a cota do primeiro mês dividiria por zero) |
| `contribution` negativo ou não finito | `-5000` |
| `irr` sem fluxo negativo ou sem fluxo positivo, ou com valor presente do mesmo sinal nas duas pontas do intervalo | `[-100, -5]` |
| `base100` com retorno não finito ou `multiplier` negativo ou não finito | `[0.01, NaN]` |

A cobertura da série da Selic não é conferida, como na SPEC-15: uma série que não cobre o mês é assunto da RN-23.

## Critérios de aceite
| ID | Critério | Verificação |
|---|---|---|
| CA1 | `packages/core/test/fixtures/` tem `dados_v1.csv`, `selic_meta_diaria.csv` e `cota_referencia.csv`, cada um com o SHA-256 registrado na issue (`1b6669c8…`, `e4595080…`, `3917e165…`), e um `LEIAME.md` com a origem (`kb-vault`, `paridade-risco/backtest/acompanhamento/`, commit `d9e3d5a`; a cota, do comentário da #18 gerado pelo `gerar_cota.py`), a data de geração (2026-11-16) e os SHA-256 | unitário — o teste calcula o SHA-256 dos três arquivos e compara com os do `LEIAME.md` |
| CA2 | Para `start = 2012-01` e `start = 2022-05`, `end = 2026-10`, `initial = 100000`, `contribution = 5000`, a `quota` simulada difere da coluna `cota` da referência em no máximo 1e-9 em todos os meses (178 e 54 meses) | unitário — `tracking.test.ts` (RN-16) |
| CA3 | Nos mesmos dois cenários, `brazilOutside` coincide com `bloco_brasil_fora` em todos os meses (59 e 18 meses fora) | unitário (RN-04, RN-06) |
| CA4 | Nos mesmos dois cenários, `wealth` difere do `patrimonio` da referência em no máximo 1e-9 relativo | unitário (RN-16) |
| CA5 | `irr` dos fluxos dos dois cenários dá 12,7% e 13,5% a.a. com uma casa decimal, e difere dos 12,6929% e 13,5389% da referência em no máximo 0,0001 pp | unitário |
| CA6 | `base100([0.01, 0.02])` dá `[101, 103.02]`, e `base100([0.01, 0.02], 0.92)` dá `[100.92, 102.776928]`, com diferença máxima de 1e-9 | unitário (RN-16) |
| CA7 | Rebalanceamento: num cenário montado no teste, com um mês que fecha trimestre e outro com mudança de estado, a carteira volta aos pesos efetivos nesses meses e não volta num mês de aporte comum | unitário (RN-06) |
| CA8 | `irr` de um caso de conta fechada: `[-100, 110]` dá `(1,1)^12 − 1` com diferença máxima de 1e-9 | unitário |
| CA9 | As entradas da tabela "Entradas recusadas" lançam `RangeError` | unitário |
| CA10 | `simulate`, `irr`, `base100` e os tipos saem por `packages/core/src/index.ts`; `tracking.ts` só importa arquivos do próprio pacote e não lê arquivo, rede nem relógio | `make lint` e os testes de pureza existentes (`package-purity.test.ts`, `import-restrictions.test.ts`) |
| CA11 | O glossário registra os nomes novos (tabela "Núcleo: série teórica (SPEC-18)"), e a story 2.5 marca os critérios, os arquivos alterados e as evidências | manual — leitura dos dois arquivos |

## Fora de escopo
- Impostos e taxas na simulação.
- Cota real do usuário (RN-17) e o gráfico da Evolução (RF-41).
- Carregador de CSV dentro de `packages/core/src` ou baixar dados de mercado (a série da Selic e os retornos de produção são do `packages/market-data`, Épico 3).
- Copiar para o repositório qualquer outro arquivo do `kb-vault`, inclusive as anotações de curso.
- O caso "100% CDI" do `--backtest` da referência.

## Desenho técnico
**Arquivos e módulos:**
- `packages/core/src/tracking.ts` (novo): `simulate`, `irr`, `base100` e os tipos.
- `packages/core/src/index.ts`: exporta o que o CA10 lista.
- `packages/core/test/tracking.test.ts` (novo).
- `packages/core/test/fixtures/reference.ts` (novo, auxiliar de teste): lê os CSVs com `node:fs`, converte os retornos em `Record<Competence, Record<AssetClass, number>>` (ignora a coluna `USD`), a Selic em `SelicSeries` (data `AAAA-MM-DD` e valor) e a cota em linhas `{ start, month, wealth, quota, brazilOutside }`.
- `packages/core/test/fixtures/dados_v1.csv`, `selic_meta_diaria.csv`, `cota_referencia.csv` e `LEIAME.md` (novos).
- `docs/dominio/glossario.md` e `docs/stories/2.5.serie-teorica-e-fixture.story.md`.

**Dados:** nenhum banco. Formato das fixtures, como saem da referência:
- `dados_v1.csv`: `,IRFM,IMAB5,IMAB5P,CDI,USD,IBOV,GLOBAL`, uma linha por mês (`AAAA-MM`), retornos em fração.
- `selic_meta_diaria.csv`: `,selic`, uma linha por dia (`AAAA-MM-DD`), meta em % a.a., desde 2010-01-01.
- `cota_referencia.csv`: `inicio,mes,patrimonio,cota,bloco_brasil_fora`, com `True`/`False` na última coluna e 17 dígitos significativos.

**Interfaces:**
```ts
type MonthlyReturns = Readonly<Record<Competence, Readonly<Record<AssetClass, number>>>>;

interface SimulationInput {
  returns: MonthlyReturns;
  selicSeries: SelicSeries;
  start: Competence;
  end: Competence;
  initial: number;      // reais, > 0
  contribution: number; // reais por mês, ≥ 0
  methodology: Methodology;
}

interface SimulationMonth {
  month: Competence;
  wealth: number;        // patrimônio no fim do mês, depois do aporte e do rebalanceamento
  quota: number;         // cota teórica acumulada, começando em 1
  brazilOutside: boolean;
}

interface Simulation {
  months: readonly SimulationMonth[];
  cashFlows: readonly number[]; // [−initial, −contribution × n, com o patrimônio final somado ao último]
}

function simulate(input: SimulationInput): Simulation;
function irr(cashFlows: readonly number[]): number;         // anual, em fração (0.127 = 12,7%)
function base100(monthlyReturns: readonly number[], multiplier?: number): number[];
```

**Decisões:**
- Ponto flutuante na simulação, sem centavos (recomendação da triagem) — a ADR 0003 exige 1e-9 na cota, a referência simula em ponto flutuante e a regra dos centavos da ADR 0007 é das ordens. Alternativa descartada: arredondar ao centavo a cada mês.
- Aporte repartido pelos pesos efetivos (recomendação da triagem) — a RN-16, a story e a referência (`pos + w × aporte`) dizem assim; a issue não depende da #17. Alternativa descartada: o RN-08.
- TIR mensal por bisseção em `[−0,5; 0,5]` com 200 iterações, anualizada por `(1 + r)^12 − 1` (recomendação da triagem) — é o `tir` da referência, e a mesma conta dá o mesmo número. Alternativa descartada: XIRR por data exata, ou Newton, que pode divergir.
- Nomes em inglês: `tracking.ts`, `simulate`, `irr`, `base100` (já no glossário), `wealth` (patrimônio), `quota` (cota), `cashFlows` (fluxos de caixa), `brazilOutside` (bloco Brasil fora), `MonthlyReturns`, `SimulationInput`, `SimulationMonth` e `Simulation` (recomendação da triagem). Alternativa descartada: os nomes da story (`acompanhamento.ts`, `simular`, `tir`).
- Entradas fora do domínio lançam `RangeError` (recomendação da triagem), e `initial` precisa ser maior que 0 porque a cota do primeiro mês divide pelo patrimônio inicial. Alternativa descartada: devolver `NaN`, como a referência faria.
- A simulação reaproveita `planType` (#16), `cycleState` e `effectiveWeights` (#15) (recomendação da triagem) — a regra do mês fica num lugar só, e a comparação com a referência testa os três de uma vez. Alternativa descartada: reescrever a regra dentro do `tracking.ts`.
- Fixtures copiadas byte a byte e conferidas por SHA-256, com o `LEIAME.md` registrando a origem (recomendação da triagem); a leitura dos CSVs fica num auxiliar de teste — o núcleo continua puro (CA10). Alternativa descartada: carregador de CSV em `src`.
- Só os três CSVs vêm do `kb-vault` (recomendação da triagem) — a regra de linguagem própria do `CLAUDE.md` deixa as anotações de curso fora do repositório.
- `base100` recebe um `multiplier` opcional, e não uma função para cada série — CDI e LCI 92% diferem só pelo fator 0,92 (RN-16). Alternativa descartada: `base100Cdi` e `base100Lci92`.

**Fontes da documentação:**
- Nenhuma biblioteca nova. O teste usa `node:fs` e `node:crypto` (`createHash("sha256")`), da versão do Node fixada no projeto; não verificada nesta sessão, que não tem Node instalado.

**ADR:** nenhum.

## Testes
- `tracking.test.ts`: os dois cenários da referência contra `cota_referencia.csv` (CA2 a CA5), o SHA-256 das fixtures contra o `LEIAME.md` (CA1), os exemplos de conta fechada de `base100` e `irr` (CA6, CA8), o cenário montado de rebalanceamento (CA7) e as entradas recusadas (CA9). Cada teste cita o RN no nome quando houver (ex.: `"RN-16: cota de 2012-01 coincide com a referência"`).
- Comandos: `make test` e `make lint`. Sem `make e2e`: a issue não toca tela.

## Passos de produção
nenhum.

## Riscos e dúvidas
- O sinal do núcleo (`cycleState`) e o `estado_ciclo` da referência precisam concordar nos 232 meses. Se o CA3 falhar, a correção vai no código ou vira pergunta na issue; a fixture e os vetores nunca mudam.
- `selic_meta_diaria.csv` tem cerca de 6.150 pontos. Se a busca da última mudança por mês deixar o teste lento, pré-calcule as mudanças uma vez por simulação dentro do `tracking.ts`, sem mudar o `signal.ts`.
- O ambiente desta sessão não tem Node instalado; a implementação precisa dele para `make test` e `make lint`.
- As entradas do `kb-vault` estão no commit `d9e3d5a`; se a pasta mudar depois, a fixture continua presa a esse commit pelos SHA-256.

## Histórico
- 2026-11-16: criação.
- 2026-11-16: aprovada.
