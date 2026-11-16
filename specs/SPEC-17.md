# SPEC-17: adiciona as ordens do plano

**Issue:** #17 · **PRD:** F3 (item 8 do fatiamento; story `docs/stories/2.4.ordens-do-plano.story.md`) · **Classe:** implementacao-simples · **Tamanho:** M
**Status:** aprovada · **Atualizada em:** 2026-11-16

## Contexto
A F3 (plano do mês) mostra ao usuário as ordens do mês com a explicação. O núcleo já tem a metodologia, o sinal e os pesos efetivos (#15) e o tipo do plano (#16); falta o cálculo das ordens em si: RN-07 (rebalanceamento integral), RN-08 (mês de aporte), RN-09 (ordens executáveis), RN-11 (desvio) e RN-12 (explicação). Esta issue entrega só as funções puras em `packages/core`; a tela e a simulação ao digitar são o item 19 do fatiamento.

## Objetivo
`packages/core` calcula, para um tipo de plano, a meta, as ordens calculadas e as executáveis por classe, a explicação e os desvios por classe e por bloco, conferidos contra os vetores V1 a V6, a tabela de desvios e as propriedades de `docs/dominio/vetores-de-teste.md`.

## Comportamento esperado
Dinheiro em centavos inteiros (`Cents`, ADR 0007). As classes são as seis de `ASSET_CLASSES`, sempre todas presentes.

**`computePlan(input)`**, com `input = { current, contribution, weights, kind, preferences }`:
1. `total = soma(current) + contribution`. `target` (meta) = `splitProportionally(total, weights)`, com o resíduo no `CDI` (ADR 0007). Assim `soma(target) = total` exatamente.
2. **`kind = "rebalance"` (RN-07):** `computed[c] = target[c] − current[c]`. A soma dá `contribution`, e `current + computed = target` em toda classe.
3. **`kind = "contribution"` (RN-08):** `shortfall[c] = max(0, target[c] − current[c])`.
   - Se `soma(shortfall) > 0`: o aporte é repartido na proporção das faltas pelo método do maior resto: cada classe recebe o piso da sua parte em centavos, e os centavos que faltam para fechar o aporte vão, um a um, às classes com maior parte fracionária (empate: a ordem de `ASSET_CLASSES`). Classe sem falta recebe 0.
   - Senão: `computed = splitProportionally(contribution, weights)`, com o resíduo no `CDI`.
   - Nenhuma ordem é negativa, e a soma dá `contribution`.
4. **Executáveis (RN-09)**, com `preferences = { minimumOrder, roundLot }`, nas classes que não são `CDI`:
   - no mês de aporte, ordem menor que `minimumOrder` vira 0; no integral, a ordem mínima não se aplica (V3);
   - as demais são arredondadas ao múltiplo de `roundLot` mais próximo (`roundToMultiple`, empate para longe de zero, também para vendas);
   - `executable.CDI = contribution − soma(demais executáveis)`.
5. **Resíduo negativo no mês de aporte:** se `executable.CDI < 0`, repete até `executable.CDI ≥ 0`: escolhe a classe que não é `CDI`, com executável maior que 0, de maior ganho de arredondamento (`executable[c] − computed[c]`; empate: a ordem de `ASSET_CLASSES`), tira dela um `roundLot` e, se ela ficar abaixo de `minimumOrder`, zera-a; recalcula o `CDI`. No integral, o `CDI` pode ficar negativo (é venda).
6. **Explicação (RN-12):** `aboveTarget` = classes com `current[c] > target[c]`, na ordem de `ASSET_CLASSES`; `zeroedByMinimum` = classes que não são `CDI` com `computed[c] > 0` e `executable[c] = 0`; `addedToAnchorCents = executable.CDI − computed.CDI` (com sinal; negativo quando o arredondamento tirou da Âncora). O texto e o nome do veículo ficam com a interface.

**`deviations(current, weights, methodology)` (RN-11):** para cada classe e para cada bloco de `getBlocks(methodology)`: `currentWeight = atual/soma(atual)`, `targetWeight` = peso (somado no bloco), `deviationPp = (currentWeight − targetWeight) × 100` e `onTarget = |deviationPp| < 0,5`. Para o `onTarget`, `deviationPp` é arredondado a 9 casas antes da comparação, para que um desvio de exatamente 0,5 pp não vire 0,4999… em ponto flutuante: exatamente 0,5 pp **não** está no alvo.

**Entradas recusadas, com `RangeError`:**

| Entrada | Exemplo |
|---|---|
| `contribution` negativo ou não inteiro | `-1`, `10.5` |
| valor de `current` negativo, não inteiro ou classe ausente | `{ ..., IBOV: -100 }` |
| peso ausente, não finito, negativo ou soma diferente de 1 além da tolerância da metodologia (#28) | soma `0,9` |
| `kind` fora de `contribution` / `rebalance` | `"integral"` |
| `minimumOrder` negativo ou não inteiro; `roundLot` menor que 1 ou não inteiro | `roundLot: 0` |
| `deviations` com `soma(current) = 0` | carteira vazia |

## Critérios de aceite
| ID | Critério | Verificação |
|---|---|---|
| CA1 | V1: carteira vazia, aporte de R$ 5.000, sinal dentro, `contribution`: calculadas e executáveis (padrões do RN-09) iguais a CDI 2.000,00, IMAB5 1.000,00, IBOV 500,00, IMAB5P 250,00, IRFM 250,00, GLOBAL 1.000,00 | unitário — `plan.test.ts` (RN-08) |
| CA2 | V2: carteira de exemplo, aporte de R$ 5.000, sinal dentro, `contribution`: calculadas = linha RN-08 do V2 ao centavo; executáveis com mínimo R$ 100 e múltiplo R$ 10 = linha RN-09 do V2; `aboveTarget` = `IMAB5P`, `GLOBAL`; `zeroedByMinimum` = `IMAB5`; `addedToAnchorCents` = 8.759 | unitário (RN-08, RN-09, RN-12) |
| CA3 | V3: carteira de exemplo, aporte de R$ 5.000, sinal dentro, `rebalance`: calculadas = tabela do V3 e executáveis iguais às calculadas | unitário (RN-07, RN-09) |
| CA4 | V4: carteira de exemplo, aporte de R$ 5.000, pesos efetivos com sinal fora (`effectiveWeights`), `rebalance`: calculadas = tabela do V4 | unitário (RN-07) |
| CA5 | V5: mesmos dados com sinal fora e `contribution`: calculadas = linha RN-08 do V5; executáveis = linha RN-09 do V5 (CDI 5.000,00, demais 0) | unitário (RN-08, RN-09) |
| CA6 | V6: aporte zero em `contribution`, com a carteira de exemplo e com a carteira vazia: todas as ordens calculadas e executáveis são 0, sem erro | unitário (RN-08) |
| CA7 | Com `minimumOrder = 0` e `roundLot = 1`, `executable` é igual a `computed` nos dois tipos (V2 e V3) | unitário (RN-09) |
| CA8 | Resíduo negativo: carteira CDI 49.000, IMAB5 20.000, IBOV 4.950, IMAB5P 5.000, IRFM 50, GLOBAL 20.000 (reais), aporte de R$ 1.000, pesos-alvo, `contribution`, padrões do RN-09: calculadas IBOV 505,00 e IRFM 495,00 e as demais 0; o arredondamento daria IBOV 510, IRFM 500 e CDI −10; executáveis finais IBOV 500,00, IRFM 500,00 e CDI 0,00 (o empate de ganho vai para IBOV, primeiro em `ASSET_CLASSES`) | unitário (RN-09) |
| CA9 | Resíduo negativo que zera uma classe: se tirar um múltiplo deixa a classe abaixo da ordem mínima, ela vai a 0 e o valor vai para o `CDI`; o resultado continua sem ordem negativa e com a soma igual ao aporte | unitário (RN-09), com exemplo montado no teste |
| CA10 | Propriedades (`fast-check`, carteiras, aportes, tipos, sinais e preferências aleatórios): soma das calculadas = aporte e soma das executáveis = aporte; em `contribution`, nenhuma calculada nem executável negativa; em `rebalance`, `current + computed = target` em toda classe; com o sinal fora, nenhuma classe do bloco Brasil tem ordem positiva (calculada e executável); executáveis que não são `CDI` são múltiplos de `roundLot`; em `contribution`, executáveis que não são `CDI` são 0 ou pelo menos `minimumOrder` | unitário por propriedade — `plan.property.test.ts` (RN-07, RN-08, RN-09) |
| CA11 | Desvios da carteira de exemplo com os pesos-alvo: blocos Âncora −1,86 pp, Inflação +0,13 pp com `onTarget`, Brasil −1,57 pp e Mundo +3,31 pp (que arredondam aos −1,9, "no alvo", −1,6 e +3,3 da tabela dos vetores), além do desvio de cada classe | unitário (RN-11) |
| CA12 | Borda do "no alvo": desvio de exatamente 0,5 pp (ex.: 20,5% atual contra 20% de alvo) não está no alvo; 0,49 pp está | unitário (RN-11) |
| CA13 | As entradas da tabela "Entradas recusadas" lançam `RangeError` | unitário |
| CA14 | `computePlan`, `deviations`, os tipos e `DEFAULT_PLAN_PREFERENCES` saem por `packages/core/src/index.ts`; `plan.ts` não importa rede, banco, relógio nem framework | `make lint` e os testes de pureza já existentes (`package-purity.test.ts`, `import-restrictions.test.ts`) |
| CA15 | O glossário registra os nomes novos (tabela "Núcleo: ordens do plano (SPEC-17)") e a story 2.4 marca os critérios, os arquivos alterados e as evidências | manual — leitura dos dois arquivos |

## Fora de escopo
- Imposto (RN-15) e o aviso de rebalanceamento fora do calendário (RN-10): o chamador decide o `kind`, e a estimativa é do Épico 5.
- Escolha do veículo dentro da classe e o texto da explicação.
- Bloqueios do plano (RN-23) e a frase da tela Hoje (RN-25): story 2.6 (#19).
- Tela, rota de API e recálculo ao digitar: item 19 do fatiamento.
- Mudar o RN-09 em `docs/dominio/regras-de-negocio.md` ou os vetores.

## Desenho técnico
**Arquivos e módulos:**
- `packages/core/src/plan.ts` (novo): `computePlan`, `deviations`, `DEFAULT_PLAN_PREFERENCES` e os tipos.
- `packages/core/src/methodology.ts`: exporta, só para uso interno do pacote (fora do `index.ts`), a checagem da soma dos pesos com a tolerância já existente (`WEIGHT_SUM_TOLERANCE` + `FLOAT_SUM_SLACK`), para o `plan.ts` não duplicar a regra.
- `packages/core/src/index.ts`: exporta o que o CA14 lista.
- `packages/core/test/plan.test.ts` e `packages/core/test/plan.property.test.ts` (novos).
- `packages/core/package.json` e `package-lock.json`: `fast-check` em `devDependencies`.
- `docs/dominio/glossario.md` e `docs/stories/2.4.ordens-do-plano.story.md`.

**Dados:** nenhum. As preferências `min_order_cents` e `round_lot_cents` já existem no banco, com os padrões 10.000 e 1.000 centavos.

**Interfaces:**
```ts
type PlanPreferences = { minimumOrder: Cents; roundLot: Cents };
const DEFAULT_PLAN_PREFERENCES: PlanPreferences; // { minimumOrder: 10_000, roundLot: 1_000 }

interface PlanInput {
  current: Readonly<Record<AssetClass, Cents>>;
  contribution: Cents;
  weights: Readonly<Record<AssetClass, number>>; // pesos efetivos (RN-05)
  kind: PlanKind;                                // "contribution" | "rebalance" (#16)
  preferences: PlanPreferences;
}

interface PlanExplanation {
  aboveTarget: readonly AssetClass[];
  zeroedByMinimum: readonly AssetClass[];
  addedToAnchorCents: Cents;
}

interface MonthlyPlan {
  target: Record<AssetClass, Cents>;
  computed: Record<AssetClass, Cents>;
  executable: Record<AssetClass, Cents>;
  explanation: PlanExplanation;
}

function computePlan(input: PlanInput): MonthlyPlan;

interface Deviation {
  currentWeight: number; // fração, ex.: 0.381
  targetWeight: number;
  deviationPp: number;   // ex.: -1.86
  onTarget: boolean;
}

function deviations(
  current: Readonly<Record<AssetClass, Cents>>,
  weights: Readonly<Record<AssetClass, number>>,
  methodology: Methodology,
): { classes: Record<AssetClass, Deviation>; blocks: Record<BlockId, Deviation> };
```

**Decisões:**
- Nomes em inglês, registrados no glossário: `computePlan` e `minimumOrder` (já no glossário), `deviations`, `PlanKind` da #16, `target`, `computed`, `executable`, `explanation`, `roundLot` (como `round_lot_cents`), `MonthlyPlan` (glossário: `planoDoMes` → `monthlyPlan`), `shortfall` (falta), `aboveTarget` e `addedToAnchorCents` (já no glossário) (recomendação da triagem). Alternativa descartada: os nomes em português da story.
- A ordem mínima vale só no mês de aporte, e o múltiplo nos dois tipos (recomendação da triagem) — o RN-09 limita a ordem mínima ao mês de aporte, e o V3 confirma. Alternativa descartada: a ordem mínima também no integral.
- A explicação sai como dados, sem texto, com `addedToAnchorCents = executable.CDI − computed.CDI` (recomendação da triagem) — o RN-09 item 3 faz do `CDI` o resíduo, e o texto e o veículo são da interface. Alternativa descartada: o núcleo montar a frase.
- `deviations` devolve o desvio em pp e o `onTarget`, e lança `RangeError` com a carteira vazia (recomendação da triagem) — a formatação já é da interface nos dados de exemplo, e o núcleo recusa assim as entradas fora do domínio. Alternativa descartada: devolver `null` por classe.
- Entradas inválidas lançam `RangeError` (recomendação da triagem) — a story pede para aporte e `atual` negativos, e o núcleo já faz assim. Alternativa descartada: corrigir a entrada em silêncio.
- Resíduo negativo do `CDI` no mês de aporte: tirar um múltiplo das classes que mais subiram no arredondamento até o resíduo voltar a zero ou mais (recomendação da triagem, confirmada na resposta da issue) — mantém a propriedade "no mês de aporte nenhuma ordem é negativa" sem mudar o V2. Alternativas descartadas: truncar ao múltiplo (muda o V2) e aceitar a ordem negativa (contraria os vetores).
- **Repartição do RN-08 pelo maior resto, e não com o resíduo no `CDI`** — a ADR 0007 manda o resíduo das divisões proporcionais para o `CDI`, mas no RN-08 isso daria alguns centavos, inclusive negativos, a um `CDI` acima do alvo, contra "nenhuma ordem negativa" (vetores) e contra "classes acima do alvo não recebem aporte" (RN-12). O maior resto dá o mesmo resultado nas linhas RN-08 do V2 e do V5 ao centavo. A meta e o caso sem falta continuam com o `splitProportionally` e o resíduo no `CDI`, como diz a ADR 0007. Alternativa descartada: resíduo no `CDI` também no RN-08.
- `preferences` é obrigatório, e os padrões do RN-09 saem como `DEFAULT_PLAN_PREFERENCES` — o núcleo não esconde valores padrão, e o chamador lê as preferências do banco. Alternativa descartada: parâmetro opcional com padrão interno.
- `deviations` recebe a `Methodology` para montar os blocos com `getBlocks` — a composição do bloco Brasil vem da metodologia (RN-02), e a story pede o desvio por bloco. Alternativa descartada: receber os blocos prontos, duplicando a regra no chamador.
- `fast-check` como dependência de desenvolvimento de `packages/core`, na versão estável atual (4.10.2 no registro do npm em 2026-11-16) — a story pede testes por propriedade, e o núcleo continua sem dependência de execução. Alternativa descartada: geradores aleatórios escritos à mão, sem redução do contraexemplo.

**Fontes da documentação:**
- fast-check 4.10.2 — versão conferida em `https://registry.npmjs.org/fast-check/latest`; API (`fc.assert`, `fc.property`, `fc.record`, `fc.integer`, `fc.constantFrom`) não verificada: sem doc local (o pacote ainda não está instalado) e sem Context7 na sessão.

**ADR:** nenhum novo. A repartição do RN-08 pelo maior resto é uma exceção pontual à ADR 0007, registrada nesta spec e num comentário do `plan.ts`.

## Testes
- `plan.test.ts`: os vetores V1 a V6 com a carteira de exemplo dos vetores em centavos (CA1 a CA6), o RN-09 desligado (CA7), os dois casos de resíduo negativo (CA8, CA9), os desvios da carteira de exemplo e a borda de 0,5 pp (CA11, CA12) e as entradas recusadas (CA13). Cada teste cita o RN no nome (ex.: `"RN-08: V2 reparte o aporte pelas faltas"`).
- `plan.property.test.ts`: as propriedades do CA10, com `fc.assert` e o número padrão de execuções.
- Comandos: `make test` e `make lint`. Sem `make e2e`: a issue não toca tela.

## Passos de produção
nenhum.

## Riscos e dúvidas
- A carteira de exemplo dos vetores está em reais; o teste a converte em centavos, sem alterar o vetor.
- O ambiente desta sessão não tem Node instalado; a implementação precisa dele para `make test`, `make lint` e para regenerar o `package-lock.json`.

## Histórico
- 2026-11-16: criação.
- 2026-11-16: aprovada.
