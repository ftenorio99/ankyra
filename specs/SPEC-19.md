# SPEC-19: adiciona posições, bloqueios e a frase do mês

**Issue:** #19 · **PRD:** F1, F2 (item 10 do fatiamento; story `docs/stories/2.6.posicoes-bloqueios-e-frase.story.md`) · **Classe:** implementacao-simples · **Tamanho:** M
**Status:** aprovada · **Atualizada em:** 2026-11-16

## Contexto
A F1 (Hoje) abre com a conclusão do mês numa frase e, quando o plano não pode ser gerado, diz o que resolver; a F2 (Carteira) mostra as posições por classe e as fora da estratégia. O núcleo já calcula sinal, tipo do plano e ordens (#15, #16, #17); falta classificar as posições (RN-13), detectar os bloqueios e avisos (RN-14, RN-23) e escolher a frase da tela Hoje (RN-25). Esta issue entrega só as funções puras em `packages/core`; as telas e o cadastro de posições ficam para o M4.

## Objetivo
`packages/core` classifica posições pelo código, soma-as por classe, lista os bloqueios e avisos do plano e devolve a chave da frase da tela Hoje com os parâmetros, com o relógio sempre por parâmetro.

## Comportamento esperado
**`classifyPosition(code)` (RN-13):** sem diferenciar maiúsculas e minúsculas e ignorando espaços nas pontas.

| Código | Classe | Mapeamento |
|---|---|---|
| igual a `LFTS11` | `CDI` | `automatic` |
| começa com `LCI`, `LCA` ou `Tesouro Selic` (ex.: `LCI Banco X 2028`) | `CDI` | `automatic` |
| igual a `B5P211` | `IMAB5` | `automatic` |
| igual a `BOVA11` ou `IBOB11` | `IBOV` | `automatic` |
| igual a `IB5M11` ou `B5MB11` | `IMAB5P` | `automatic` |
| igual a `IRFM11` | `IRFM` | `automatic` |
| igual a `WRLD11` | `GLOBAL` | `automatic` |
| qualquer outro (inclusive CDB, Tesouro IPCA+, `LCIX11`) | `null` | `pending` |

"Começa com" exige que o prefixo seja a palavra inteira: `LCI` e `LCI Banco X` entram, `LCIX11` não.

**`groupByClass(positions)`:** soma `valueCents` por classe das posições com `assetClass`; as seis classes aparecem sempre, com 0 quando não há posição. As posições com `assetClass = null` (fora da estratégia ou pendentes) saem em `outsideStrategy`, na ordem de entrada, e não entram na soma (RN-13).

**`planBlockers({ positions, selicSeries, end, existingClose, today })` (RN-14, RN-23):** devolve `{ blockers, warnings }`.
- `blockers`, na ordem da RN-23, todos os que valerem:
  - `no-positions`: a lista de posições está vazia. Posições só fora da estratégia **não** bloqueiam;
  - `stale-selic`: a série está vazia ou a data do último ponto é anterior a `lastDay(end)`. Um ponto no próprio último dia cobre o mês;
  - `month-closed`: `existingClose` é `true` (o chamador diz se há fechamento para `alvo = end + 1`).
- `warnings`, nesta ordem:
  - `stale-positions`: há posições, e `today` menos a data da atualização mais recente (`updatedAt`) dá **mais de** 7 dias. Exatamente 7 dias não avisa; atualização depois de `today` não avisa;
  - `pending-positions`: há posição com `mapping = "pending"`.

**`monthCompletion({ blockers, state, previousState, plan })` (RN-25):** devolve `{ key, params }`, pela primeira situação que valer, nesta ordem:

| Ordem | Situação | `key` | `params` |
|---|---|---|---|
| 1 | `blockers` contém `month-closed` | `month-closed` | `{}` |
| 2 | outro bloqueio | `blocked` | `{ blocker }`, o primeiro na ordem da RN-23 |
| 3 | `previousState = inside` e `state = outside` | `brazil-out` | `{}` |
| 4 | `previousState = outside` e `state = inside` | `brazil-in` | `{}` |
| 5 | `plan.type.type = "rebalance"` | `rebalance` | `{ orderCount }`: as classes com ordem executável diferente de 0 |
| 6 | `plan.type.type = "contribution"` | `contribution` | `{ contributionCents }` |

`plan = { type: PlanType, executable, contributionCents }` só é obrigatório quando não há bloqueio.

**Entradas recusadas, com `RangeError`:**

| Entrada | Exemplo |
|---|---|
| código que não é texto | `classifyPosition(42)` |
| posição com `valueCents` negativo ou não inteiro, `updatedAt` inválido, `assetClass` fora das seis ou `mapping` desconhecido | `valueCents: -1` |
| `end` inválido ou `today` inválido | `end: "2026-13"` |
| `existingClose` que não é booleano | `"sim"` |
| `monthCompletion` sem bloqueio e sem `plan`; `state` ou `previousState` desconhecidos; bloqueio desconhecido | `plan: undefined` |
| mudança de estado com `plan.type.type = "contribution"` (a RN-06 manda rebalancear) | `inside` → `outside` com aporte |

## Critérios de aceite
| ID | Critério | Verificação |
|---|---|---|
| CA1 | `BOVA11`, `IBOB11`, `B5P211`, `IB5M11`, `B5MB11`, `IRFM11`, `WRLD11` e `LFTS11` são classificados nas classes da RN-13 com `automatic`, também em minúsculas e com espaços nas pontas | unitário — `positions.test.ts` (RN-13) |
| CA2 | `LCI Banco X 2028`, `LCA`, `Tesouro Selic 2029` vão para `CDI` com `automatic`; `LCIX11`, `CDB Banco Y`, `Tesouro IPCA+ 2029` e `XPTO11` ficam `null` com `pending` | unitário (RN-13) |
| CA3 | `groupByClass` soma por classe, mostra as seis classes (0 nas vazias) e separa as posições sem classe em `outsideStrategy`, fora da soma | unitário (RN-13) |
| CA4 | Série da Selic terminando antes do último dia de `end` gera `stale-selic`; terminando no último dia, não; série vazia gera | unitário (RN-23) |
| CA5 | Lista vazia gera `no-positions`; posições só fora da estratégia não geram; `existingClose = true` gera `month-closed`; com os três ao mesmo tempo, a ordem é `no-positions`, `stale-selic`, `month-closed` | unitário (RN-23) |
| CA6 | Atualização mais recente há 8 dias gera `stale-positions`; há 7 dias, não; com uma posição antiga e outra recente, não; nenhum aviso entra em `blockers` | unitário (RN-14) |
| CA7 | Posição `pending` gera `pending-positions`, sem bloqueio | unitário (RN-23) |
| CA8 | Cada linha da tabela da RN-25 tem um teste: aporte (`contributionCents`), rebalanceamento (`orderCount`), sinal para fora, sinal para dentro, mês concluído e bloqueado (com o bloqueio) | unitário — `blockers.test.ts` (RN-25) |
| CA9 | Precedência: mês concluído vence outro bloqueio; bloqueio vence mudança de sinal; mudança de sinal vence rebalanceamento por calendário no mesmo mês | unitário (RN-25) |
| CA10 | As entradas da tabela "Entradas recusadas" lançam `RangeError` | unitário |
| CA11 | Nenhuma função lê o relógio: `today` entra por parâmetro, e `positions.ts` e `blockers.ts` não usam `Date` | unitário — os testes passam datas fixas; `grep -n "Date" packages/core/src/positions.ts packages/core/src/blockers.ts` vazio; testes de pureza existentes |
| CA12 | As funções e os tipos saem por `packages/core/src/index.ts`, e o glossário e a story 2.6 são atualizados | `make lint`; manual — leitura de `docs/dominio/glossario.md` e da story |

## Fora de escopo
- Tela, rota de API e cadastro de posições (M4); o texto das frases (interface, `docs/produto/linguagem-e-avisos.md`).
- Ler o vencimento ou a liquidez do texto do código (CDB e Tesouro IPCA+ ficam para o mapeamento manual).
- Gravar o mapeamento manual ou o fechamento do mês (RN-24).
- Estimativa de imposto (RN-15).

## Desenho técnico
**Arquivos e módulos:**
- `packages/core/src/positions.ts` (novo): `classifyPosition`, `groupByClass` e os tipos de posição.
- `packages/core/src/blockers.ts` (novo): `planBlockers`, `monthCompletion` e os tipos de bloqueio, aviso e frase. A diferença em dias entre duas datas civis fica num auxiliar interno, com aritmética de calendário, sem `Date`.
- `packages/core/src/index.ts`, `packages/core/test/positions.test.ts` e `packages/core/test/blockers.test.ts` (novos testes).
- `docs/dominio/glossario.md` e `docs/stories/2.6.posicoes-bloqueios-e-frase.story.md`.

**Dados:** nenhum banco. `Position` espelha as colunas de `posicoes` que o núcleo usa (`docs/arquitetura/modelo-de-dados.md`), em inglês.

**Interfaces:**
```ts
type PositionMapping = "automatic" | "manual" | "pending";

interface Position {
  code: string;
  assetClass: AssetClass | null; // null = fora da estratégia ou pendente
  mapping: PositionMapping;
  valueCents: Cents;
  updatedAt: CivilDate; // data civil em America/Sao_Paulo, convertida pelo chamador
}

function classifyPosition(code: string): {
  assetClass: AssetClass | null;
  mapping: "automatic" | "pending";
};

function groupByClass(positions: readonly Position[]): {
  byClass: Record<AssetClass, Cents>;
  outsideStrategy: readonly Position[];
};

type PlanBlocker = "no-positions" | "stale-selic" | "month-closed";
type PlanWarning = "stale-positions" | "pending-positions";

function planBlockers(input: {
  positions: readonly Position[];
  selicSeries: SelicSeries;
  end: Competence;
  existingClose: boolean;
  today: CivilDate;
}): { blockers: readonly PlanBlocker[]; warnings: readonly PlanWarning[] };

type MonthCompletion =
  | { key: "month-closed"; params: {} }
  | { key: "blocked"; params: { blocker: PlanBlocker } }
  | { key: "brazil-out"; params: {} }
  | { key: "brazil-in"; params: {} }
  | { key: "rebalance"; params: { orderCount: number } }
  | { key: "contribution"; params: { contributionCents: Cents } };

function monthCompletion(input: {
  blockers: readonly PlanBlocker[];
  state: SignalState;
  previousState: SignalState;
  plan?: { type: PlanType; executable: Readonly<Record<AssetClass, Cents>>; contributionCents: Cents };
}): MonthCompletion;
```

**Decisões:**
- Nomes em inglês: `positions.ts`, `blockers.ts`, `classifyPosition`, `groupByClass`, `planBlockers`, `monthCompletion`, `existingClose`, `previousState`, `Position` (`code`, `assetClass`, `mapping`, `valueCents`, `updatedAt`), mapeamento `automatic`/`manual`/`pending`, bloqueios `no-positions`/`stale-selic`/`month-closed`, avisos `stale-positions`/`pending-positions` e as chaves da frase da tabela acima (recomendação da triagem) — segue a convenção das SPEC-15 a SPEC-18 (inglês, kebab-case nos valores). Alternativa descartada: os nomes da story.
- Classificação pelo código exato para os tickers e pelo começo do código para `LCI`, `LCA` e `Tesouro Selic`; CDB, Tesouro IPCA+ e o resto ficam `pending` (recomendação da triagem) — o modelo de dados não tem liquidez nem vencimento, e a RN-13 prevê o mapeamento manual. Alternativa descartada: ler o vencimento do texto.
- `groupByClass` deixa fora da soma as posições sem classe, pendentes ou fora da estratégia (recomendação da triagem) — a RN-13 diz que elas não entram em `atual`. Alternativa descartada: separar pendentes e fora da estratégia em duas listas.
- Bloqueios na ordem da RN-23, todos os que valerem, e "sem posições" ao pé da letra (recomendação da triagem). Alternativa descartada: posições só fora da estratégia contarem como "sem posições".
- Aviso de posições antigas por **mais de** 7 dias desde a atualização mais recente (recomendação da triagem) — é o texto da RN-14. Alternativa descartada: contar pela posição mais antiga.
- Precedência da frase: mês concluído, outros bloqueios, mudança de sinal, rebalanceamento, aporte (recomendação da triagem) — a RN-24 só reabre o mês por ação explícita, a RN-23 diz que o plano não é gerado com bloqueio, e a RN-06 faz a mudança de estado gerar o rebalanceamento, cuja frase é a mais específica. Alternativa descartada: a ordem da tabela da RN-25.
- Entradas fora do domínio lançam `RangeError` (recomendação da triagem).
- `monthCompletion` recebe o estado atual, além do anterior, e o `PlanType` da #16 com as ordens executáveis da #17 — o `MonthlyPlan` não traz o tipo do plano nem o aporte, e a mudança de sinal sai da comparação dos dois estados. Alternativa descartada: deduzir a mudança só dos motivos do `PlanType`, que não dizem a direção.
- O núcleo devolve chave e parâmetros, e não o texto — a story pede, e o texto segue `docs/produto/linguagem-e-avisos.md` na interface.

**Fontes da documentação:**
- Nenhuma biblioteca nova.

**ADR:** nenhum.

## Testes
- `positions.test.ts`: CA1 a CA3 e os casos de `classifyPosition` e `groupByClass` da tabela de entradas recusadas.
- `blockers.test.ts`: CA4 a CA9, com datas fixas (`today` por parâmetro), e o restante do CA10. Cada teste cita o RN no nome (ex.: `"RN-23: série que termina antes do fim do mês bloqueia por juros desatualizados"`).
- Comandos: `make test` e `make lint`. Sem `make e2e`: a issue não toca tela.

## Passos de produção
nenhum.

## Riscos e dúvidas
- `stale-selic` supõe a série diária da Selic, como a do BCB/SGS 432. Uma série só com os dias de mudança terminaria na última mudança e bloquearia sempre; o `packages/market-data` (M3) entrega a série diária.
- A diferença em dias precisa de aritmética de calendário sem `Date` (CA11), com meses de 28 a 31 dias e anos bissextos.

## Histórico
- 2026-11-16: criação.
- 2026-11-16: aprovada.
