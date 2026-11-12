# SPEC-14: adiciona dinheiro, competência e carga da metodologia

**Issue:** #14 · **PRD:** base (item 5 do fatiamento; RN-01, RN-02, RN-03; RNF-01, RNF-09) · **Classe:** implementacao-complexa · **Tamanho:** M
**Status:** aprovada · **Atualizada em:** 2026-11-12

## Contexto
Primeira issue do M2 · Núcleo da metodologia (story 2.1). As stories 2.2 a 2.6 calculam sinal, plano e ordens em cima de três peças que ainda não existem em `packages/core`: dinheiro em centavos inteiros (ADR 0007), a competência mensal `AAAA-MM` e a metodologia versionada carregada com validação (ADR 0004). O núcleo é puro e testado contra os vetores (ADR 0003). Hoje o pacote só tem a função de exemplo `identity`.

## Objetivo
`packages/core` passa a exportar os tipos e as operações de dinheiro e de competência, a carga validada de `config/metodologia-v1.json` e a composição dos blocos de RN-02, tudo sem dependência fora do próprio pacote.

## Comportamento esperado

### Dinheiro (`money.ts`)
1. `Cents` é um inteiro seguro (`Number.isSafeInteger`). `assertCents(value)` lança `RangeError` quando o valor não é inteiro seguro (fração, `NaN`, `Infinity`, além de 2^53 − 1).
2. `sumCents(values)` soma uma lista de `Cents`. Lista vazia dá `0`.
3. `roundToMultiple(value, multiple)` arredonda ao múltiplo **mais próximo** (RN-09). No empate exato, vai para longe de zero, igual para positivos e negativos: `500` com múltiplo `1000` dá `1000` e `-500` dá `-1000`. `multiple` precisa ser um `Cents` maior que zero; `0` ou negativo lança `RangeError`. Com `multiple = 1`, o valor volta igual (RN-09 desligado).
4. `splitProportionally(total, weights, residualKey = "CDI")` reparte `total` na proporção dos pesos:
   - cada parte, menos a do `residualKey`, é `total × peso / soma dos pesos`, arredondada ao centavo com a mesma regra de empate;
   - a parte do `residualKey` é `total − soma das outras`, então a soma fecha exatamente em `total` (ADR 0007);
   - peso negativo ou não finito, soma dos pesos igual a `0`, ou `residualKey` ausente de `weights` lançam `RangeError`;
   - `total = 0` dá todas as partes `0`. `total` negativo é aceito e repartido com a mesma regra.

### Competência (`competence.ts`)
5. `Competence` é uma string `AAAA-MM`, com ano de 1000 a 9999 e mês de 01 a 12. `CivilDate` é uma data civil `AAAA-MM-DD` que existe no calendário (sem 2026-02-30), já no fuso `America/Sao_Paulo`. Nenhuma função usa `Date`, o relógio ou fuso: tudo é aritmética de calendário.
6. `parseCompetence(value)` devolve a competência ou lança `RangeError` (`"2026-13"`, `"2026-1"`, `"26-01"`, `"2026-00"`).
7. `competenceFromDate(date)` devolve o mês da data civil (`"2026-11-30"` → `"2026-11"`). Data inválida lança `RangeError`.
8. `addMonths(competence, months)` soma meses, com `months` inteiro, inclusive negativo e zero: `2026-12 + 1 = 2027-01`, `2026-01 − 1 = 2025-12`, `2026-05 + 0 = 2026-05`, `2026-11 + 24 = 2028-11`. `months` não inteiro, ou resultado fora dos anos 1000 a 9999, lança `RangeError`.
9. `monthsSince(later, earlier)` é a diferença em meses `later − earlier`: `monthsSince(2025-09, 2025-06) = 3`, mesmo mês dá `0` e `monthsSince(2025-06, 2025-09) = −3`.
10. `lastDay(competence)` devolve a `CivilDate` do último dia do mês, com a regra gregoriana de bissexto: `2028-02` → `2028-02-29`, `2026-02` → `2026-02-28`, `2000-02` → `2000-02-29`, `2100-02` → `2100-02-28`, `2026-04` → `2026-04-30`.
11. `monthOfYear(competence)` devolve o mês de 1 a 12.

### Metodologia (`methodology.ts`)
12. `AssetClass` é um dos seis códigos: `CDI`, `IMAB5`, `IBOV`, `IMAB5P`, `IRFM`, `GLOBAL` (lista em `ASSET_CLASSES`).
13. `loadMethodology(json: unknown)` recebe o JSON já lido (o núcleo não lê arquivo) e devolve um `Methodology` com campos em camelCase: `name`, `version`, `frozenAt` (`CivilDate`), `trackingStart` (`Competence`), `targetWeights` (`Record<AssetClass, number>`), `brazilBlock`, `selicCycleRule`, `rebalancing`, `vehicles`, `benchmarks`, `reviewCriteria`. Valores iguais aos do arquivo, sem nenhuma alteração.
14. A validação recusa, e junta todos os problemas num só erro:
    - campo ausente, de tipo errado ou chave a mais (no topo ou em `target_weights`);
    - `name` vazio; `version` fora do formato `v<n>`;
    - `frozen_at` que não seja `CivilDate` válida; `tracking_start` que não seja `Competence` válida;
    - `target_weights` sem uma das seis classes, com classe desconhecida, ou com peso não finito, negativo ou maior que 1;
    - soma dos pesos com diferença maior que `1e-9` em relação a 1 (`1e-9` exato ainda é aceito);
    - `brazil_block` vazio, com classe repetida, com classe desconhecida ou com classe de outro bloco (`CDI`, `IMAB5`, `GLOBAL`), ou que deixe alguma classe fora de todos os blocos;
    - `vehicles` sem uma entrada de texto por classe; `benchmarks` sem `CDI` e `LCI92` em texto; `selic_cycle_rule`, `rebalancing` e `review_criteria` que não sejam texto não vazio.
15. O erro é `MethodologyError` (subclasse de `Error`), com `issues: string[]`. Cada item cita o caminho do campo e o problema, em português (ex.: `target_weights.IBOV: peso negativo`). A mensagem do erro lista os itens.
16. `getBlocks(methodology)` devolve a composição de RN-02: `anchor: ["CDI"]`, `inflation: ["IMAB5"]`, `brazil: <brazilBlock, na ordem do arquivo>`, `world: ["GLOBAL"]`. Cada classe aparece em exatamente um bloco.

### Pacote
17. `src/index.ts` exporta tudo acima. `packages/core/package.json` continua sem `dependencies`.
18. O glossário ganha os nomes novos, e a story 2.1 é atualizada com checklist, arquivos alterados e evidências.

## Critérios de aceite
| ID | Critério | Verificação |
|---|---|---|
| CA1 | `loadMethodology` aceita `config/metodologia-v1.json` e devolve os pesos, o bloco Brasil, as datas e os textos iguais aos do arquivo (RN-01) | unitário |
| CA2 | `loadMethodology` recusa com `MethodologyError`, com o caminho do campo em `issues`: soma dos pesos diferente de 1 (além de 1e-9), classe desconhecida no bloco Brasil, peso negativo, classe ausente em `target_weights`, `CDI` no bloco Brasil, `frozen_at` inválida, `tracking_start` inválida, chave a mais | unitário, um caso por regra |
| CA3 | soma dos pesos com diferença de exatamente 1e-9 é aceita, e acima disso é recusada | unitário |
| CA4 | um JSON com vários problemas gera um único erro com um item em `issues` para cada problema | unitário |
| CA5 | `getBlocks` da v1 devolve `anchor: [CDI]`, `inflation: [IMAB5]`, `brazil: [IBOV, IMAB5P, IRFM]`, `world: [GLOBAL]`, e cada uma das seis classes aparece em exatamente um bloco (RN-02) | unitário |
| CA6 | `addMonths`: `2026-12 + 1 = 2027-01`, `2026-01 − 1 = 2025-12`, `+0` não muda, `2026-11 + 24 = 2028-11`; `months` fracionário lança `RangeError` (RN-03) | unitário |
| CA7 | `monthsSince(2025-09, 2025-06) = 3`, mesmo mês dá `0` e a ordem invertida dá `−3` | unitário |
| CA8 | `lastDay`: `2028-02 → 2028-02-29`, `2026-02 → 2026-02-28`, `2000-02 → 2000-02-29`, `2100-02 → 2100-02-28`, `2026-04 → 2026-04-30` | unitário |
| CA9 | `parseCompetence` e `competenceFromDate` recusam com `RangeError` os formatos inválidos e as datas que não existem (`2026-13`, `2026-1`, `2026-00`, `2026-02-30`); `competenceFromDate("2026-11-30") = "2026-11"`; `monthOfYear("2026-11") = 11` | unitário |
| CA10 | `roundToMultiple`: `185542` com múltiplo `1000` dá `186000`; `44578` dá `45000`; `-185542` dá `-186000`; empate `500` dá `1000` e `-500` dá `-1000`; múltiplo `1` não muda o valor; múltiplo `0` lança `RangeError` | unitário |
| CA11 | `splitProportionally` fecha a soma em `total`, com o resíduo na classe indicada (`CDI` por padrão): `100001` centavos em três pesos iguais com resíduo em `CDI` dá as duas outras partes `33334` e `CDI` `33333`; `total = 0` dá tudo `0`; soma dos pesos `0`, peso negativo ou `residualKey` ausente lançam `RangeError` | unitário |
| CA12 | `assertCents` recusa `1.5`, `NaN`, `Infinity` e `2^53` com `RangeError`, e `sumCents([])` dá `0` | unitário |
| CA13 | os testes de RN-01, RN-02 e RN-03 citam o identificador da regra no nome (`describe` ou `it`) | unitário: `make test` mostra os nomes; o revisor confere com `grep -rn "RN-0[123]" packages/core/test` |
| CA14 | `packages/core/package.json` não tem `dependencies`, e nenhum arquivo de `packages/core/src` importa algo fora de `./` | unitário: teste que lê o `package.json` e varre os `import` de `src` |
| CA15 | `make lint` e `make test` verdes | unitário: os dois comandos na branch; o CI do PR confirma |
| CA16 | o glossário registra `Cents`, `Competence`, `CivilDate`, `AssetClass`, `Methodology`, `MethodologyError`, `addMonths`, `getBlocks`, `splitProportionally` e `roundToMultiple`; a story 2.1 traz checklist marcado, arquivos alterados e evidências | manual: leitura de `docs/dominio/glossario.md` e da story |

## Fora de escopo
- Formatação de valores, datas e competência para exibição (fica em `apps/web`, com `Intl`).
- Ler `config/metodologia-v1.json` do disco no app e escolher a versão ativa: o núcleo só valida o JSON recebido.
- Ordens, ordem mínima e o resíduo de RN-09 (#17, item 8); sinal dos juros (#15); calendário e tipo do plano (#16).
- Mudar valores ou chaves de `config/metodologia-v1.json` (imutável, ADR 0004).
- Remover a função de exemplo `identity`.

## Desenho técnico
**Arquivos e módulos:**
- `packages/core/src/money.ts`: `Cents`, `assertCents`, `sumCents`, `roundToMultiple`, `splitProportionally` e o arredondamento interno com empate para longe de zero.
- `packages/core/src/competence.ts`: `Competence`, `CivilDate`, `parseCompetence`, `isCivilDate`, `competenceFromDate`, `addMonths`, `monthsSince`, `lastDay`, `monthOfYear`.
- `packages/core/src/methodology.ts`: `ASSET_CLASSES`, `AssetClass`, `BlockId`, `Methodology`, `MethodologyError`, `loadMethodology`, `getBlocks`.
- `packages/core/src/index.ts`: exporta os três módulos.
- Testes em `packages/core/test/`: `money.test.ts`, `competence.test.ts`, `methodology.test.ts` (lê o arquivo de config com `node:fs`, permitido nos testes) e `package-purity.test.ts` (CA14). O `methodology-config.test.ts` existente continua.
- `docs/dominio/glossario.md` e `docs/stories/2.1.dinheiro-competencia-e-metodologia.story.md`.

**Dados:** nenhum. Sem banco e sem migração.

**Interfaces:**
```ts
type Cents = number;
assertCents(value: number): asserts value is Cents;
sumCents(values: readonly Cents[]): Cents;
roundToMultiple(value: Cents, multiple: Cents): Cents;
splitProportionally<K extends string>(total: Cents, weights: Readonly<Record<K, number>>, residualKey?: K): Record<K, Cents>;

type Competence = string; // AAAA-MM
type CivilDate = string;  // AAAA-MM-DD
parseCompetence(value: string): Competence;
isCivilDate(value: string): boolean;
competenceFromDate(date: CivilDate): Competence;
addMonths(competence: Competence, months: number): Competence;
monthsSince(later: Competence, earlier: Competence): number;
lastDay(competence: Competence): CivilDate;
monthOfYear(competence: Competence): number;

const ASSET_CLASSES: readonly ["CDI", "IMAB5", "IBOV", "IMAB5P", "IRFM", "GLOBAL"];
type AssetClass = (typeof ASSET_CLASSES)[number];
type BlockId = "anchor" | "inflation" | "brazil" | "world";
loadMethodology(json: unknown): Methodology;   // lança MethodologyError
getBlocks(methodology: Methodology): Readonly<Record<BlockId, readonly AssetClass[]>>;
```

**Decisões:**
- Nomes em inglês (`Cents`, `Competence`, `money.ts`, `competence.ts`, `methodology.ts`, `loadMethodology`, `lastDay`, `monthsSince` e os blocos `anchor`/`inflation`/`brazil`/`world`), com os novos registrados no glossário (recomendação da triagem). O `CLAUDE.md` manda código em inglês, e o glossário já fixa parte desses nomes. Alternativa descartada: `Centavos`/`Competencia`/`dinheiro.ts`, como na story e na visão geral.
- Validação escrita à mão em `methodology.ts`, sem Zod (recomendação da triagem). O Épico 2 exige que o núcleo não importe nada fora de si e da biblioteca padrão, e o ADR 0003 pede núcleo puro. Alternativa descartada: o Zod no núcleo.
- Competência a partir de data civil `AAAA-MM-DD`, nunca de `Date` nem do relógio; `lastDay` devolve `CivilDate` (recomendação da triagem). O ADR 0007 injeta o relógio, e o `CLAUDE.md` manda datas por parâmetro. Alternativa descartada: aceitar `Date` e converter o fuso no núcleo.
- Arredondamento ao múltiplo mais próximo com empate para longe de zero, e resíduo da repartição na classe indicada, `CDI` por padrão (recomendação da triagem). Trata compra e venda de forma simétrica e segue o ADR 0007. Alternativa descartada: `Math.round`, que no empate sobe para `+∞` e trata `-500` diferente de `500`.
- `Cents`, `Competence` e `CivilDate` são aliases de `number` e `string`, validados nas funções de entrada, e não tipos com marca (*branded*). Menos atrito nos cálculos das stories seguintes, e os testes cobrem a validação. Alternativa descartada: tipos com marca, que exigiriam conversão em todo ponto de uso.
- `Methodology` usa campos em camelCase, convertidos das chaves snake_case do JSON, que não mudam. Código em inglês e no estilo do TypeScript; o arquivo continua imutável. Alternativa descartada: expor o objeto com as chaves do JSON.
- Chave a mais no JSON é erro, não é ignorada. Um erro de digitação numa v2 aparece na carga em vez de passar em silêncio. Alternativa descartada: ignorar chaves desconhecidas.
- Todos os problemas num único `MethodologyError` com `issues`. Quem corrige uma config vê tudo de uma vez. Alternativa descartada: parar no primeiro erro.
- As seis classes são obrigatórias em `target_weights`, e o bloco Brasil só pode conter `IBOV`, `IMAB5P` e `IRFM`, sem deixar nenhuma de fora. O RN-02 fixa as classes de Âncora, Inflação e Mundo, e cada classe pertence a um bloco só. Outra composição é uma metodologia nova (ADR 0004). Alternativa descartada: aceitar classes opcionais.

**Fontes da documentação:**
- TypeScript 6.0 e Vitest 5.1 (versões do `package.json` raiz) — nenhuma API nova além das já usadas no repositório; não consultadas.
- gh 2.103.3 — nenhuma flag citada neste desenho.

**ADR:** nenhum. Os ADRs 0003, 0004 e 0007 já cobrem as decisões. O ADR 0007 ainda escreve `Competencia`; o glossário registra o nome em inglês.

## Testes
- CA1 a CA5: `methodology.test.ts`, com o JSON real e variações montadas a partir dele (cópia alterada em memória, sem tocar no arquivo). Nomes com `RN-01` e `RN-02`.
- CA6 a CA9: `competence.test.ts`, com nomes que citam `RN-03`.
- CA10 a CA12: `money.test.ts`.
- CA14: `package-purity.test.ts`.
- CA13 e CA15: `make lint` e `make test`. `make e2e` não muda: a issue não toca tela.

## Passos de produção
nenhum

## Riscos e dúvidas
- Resíduo negativo: quando o peso do `residualKey` é `0` e as outras partes arredondam para cima, a parte residual pode ficar negativa em alguns centavos (ex.: `1` centavo em `A 0,5`, `B 0,5`, `CDI 0` dá `A 1`, `B 1`, `CDI −1`). Esta issue aceita isso, porque a soma fecha. A #17 (ordens, RN-08 "nunca há venda") precisa tratar esse caso, e o teste de CA11 o deixa registrado.
- O ADR 0007 e a visão geral continuam com os nomes em português. Fica para quem padronizar a documentação.

## Histórico
- 2026-11-12: criação.
- 2026-11-12: aprovada.
