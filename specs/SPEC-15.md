# SPEC-15: adiciona o sinal dos juros e os pesos efetivos

**Issue:** #15 · **PRD:** F4 (item 6 do fatiamento; RN-04, RN-05, RN-21, RN-22; RF-30, RF-33, RF-35) · **Classe:** implementacao-simples · **Tamanho:** M
**Status:** rascunho · **Atualizada em:** 2026-11-16

## Contexto
Segunda issue do M2 · Núcleo da metodologia (story 2.2). A SPEC-14 entregou dinheiro, competência e a carga da metodologia. Falta a regra que decide se o bloco Brasil está dentro ou fora (RN-04) e os pesos que valem no mês (RN-05). O tipo do plano (#16), as ordens (#17), a série teórica (#18) e a tela Sinais (item 22 do PRD) dependem dela. O núcleo é puro e testado contra os vetores S1 a S9 de `docs/dominio/vetores-de-teste.md` (ADR 0003).

## Objetivo
`packages/core` passa a exportar o estado do ciclo da Selic com a sua justificativa, os pesos efetivos do mês, a mudança ocorrida depois do fechamento e a simulação de uma mudança hipotética, em funções puras que reproduzem os vetores S1 a S9.

## Comportamento esperado

### Série da Selic
1. `SelicPoint` é `{ date, value }`: `date` é uma `CivilDate` e `value` é a meta Selic em % ao ano (ex.: `15` ou `14.75`). `SelicSeries` é uma lista somente leitura de `SelicPoint`, em ordem crescente de data.
2. A série pode ser diária (um ponto por dia) ou só com os dias de mudança: o resultado é o mesmo, porque **mudança** é um ponto cujo `value` é diferente do `value` do ponto anterior da série. O primeiro ponto nunca é mudança, porque não tem anterior.
3. Toda função que recebe uma série a valida antes de calcular e lança `RangeError` quando:
   - um `date` não é `CivilDate` válida;
   - um `value` não é um número finito, é negativo ou tem mais de 2 casas decimais (ex.: `15.001`);
   - uma data repete a anterior (dia repetido) ou é menor que a anterior (fora de ordem).

   A mensagem cita a posição do ponto e o problema, em português (ex.: `série da Selic: ponto 3 (2025-06-18) fora de ordem`).
4. Série vazia é válida e não tem mudanças.
5. Nenhuma função confere se a série cobre o último dia do mês avaliado. O bloqueio "Juros desatualizados" é a RN-23 (#19).

### Estado do ciclo (RN-04): `cycleState(selicSeries, month)`
6. Considera só as mudanças com data **até o último dia** de `month`, inclusive: uma mudança no dia `lastDay(month)` entra, e uma no dia 1 do mês seguinte fica de fora.
7. Sem mudança considerada (série vazia, de um ponto, de valor constante ou só com mudanças depois de `month`): devolve `{ state: "inside", lastChange: null, changePp: null, monthsSince: null }`.
8. Com mudança: `lastChange` é a data da mudança considerada mais recente, `changePp` é `value` dela menos o `value` do ponto anterior, arredondado a 2 casas (ex.: `0.25`, `-0.5`), e `monthsSince` é o número de meses entre o mês de `lastChange` e `month` (mesmo mês = 0, nunca negativo).
9. `state` é `"outside"` quando `changePp > 0` **e** `monthsSince ≤ 2` (0, 1 e 2 dão fora; 3 dá dentro). Nos outros casos, `"inside"`.
10. `month` inválido lança `RangeError` (o de `parseCompetence`).

### Pesos efetivos (RN-05): `effectiveWeights(methodology, state)`
11. Com `"inside"`: devolve os pesos de `methodology.targetWeights`, iguais.
12. Com `"outside"`: cada classe de `methodology.brazilBlock` fica com peso `0`, `CDI` recebe o próprio peso mais a soma dos pesos do bloco Brasil, e as outras classes não mudam. Na v1: `CDI 0,60 · IMAB5 0,20 · IBOV 0 · IMAB5P 0 · IRFM 0 · GLOBAL 0,20`.
13. Devolve sempre um objeto novo e não altera `methodology`. Os pesos são `number`, sem arredondamento: na v1, a soma em ponto flutuante dá `0.6000000000000001` para `CDI`, e os testes comparam com a tolerância de `1e-9`, a mesma da SPEC-14.
14. `state` diferente de `"inside"` e `"outside"` lança `RangeError`.

### Mudança depois do fechamento (RN-21): `changeAfterClose(selicSeries, end)`
15. Devolve a mudança mais recente com data **depois** do último dia de `end`, como `{ date, changePp }`, com `changePp` calculado como no item 8. Uma mudança no próprio dia `lastDay(end)` não entra: ela já foi considerada no fechamento.
16. Sem mudança depois de `end`: devolve `null`.
17. Com mais de uma mudança depois de `end`: devolve a mais recente.

### Simulação (RN-22): `simulateChange(selicSeries, { date, changePp })`
18. Devolve uma série nova: os pontos da original e, no fim, o ponto `{ date, value }`, com `value` igual ao `value` do último ponto mais `changePp`, arredondado a 2 casas. A série original e os seus pontos não são alterados.
19. `changePp` pode ser positivo (alta) ou negativo (corte). O resultado pode entrar em `cycleState` e em outra chamada de `simulateChange`.
20. Lança `RangeError` quando: a série é vazia (não há valor de partida); `date` não é `CivilDate` válida ou não é posterior à data do último ponto; `changePp` não é finito, é `0` ou tem mais de 2 casas decimais (ex.: `0.004`); o `value` resultante é negativo.

### Pacote e documentação
21. `src/index.ts` exporta os tipos e as funções acima. `packages/core/package.json` continua sem `dependencies`.
22. O glossário ganha os nomes novos, e a story 2.2 é atualizada com checklist, arquivos alterados e evidências.

## Critérios de aceite
| ID | Critério | Verificação |
|---|---|---|
| CA1 | `cycleState` reproduz os vetores S1 a S9: `state`, `lastChange`, `changePp` e `monthsSince` de cada linha (S1: `inside` com os três campos `null`; S2 a S4: `outside` com n 0, 1 e 2; S5: `inside` com n 3; S6: `inside`, `-0.25`, n 1; S7: `inside`, `lastChange` `2026-09-17`, n 2; S8: `outside`, n 0; S9: `inside`, `-0.25`, n 0) | unitário, um teste por vetor, com o número do vetor e `RN-04` no nome |
| CA2 | Série com dia repetido e série fora de ordem lançam `RangeError`, com a posição do ponto na mensagem, em `cycleState`, `changeAfterClose` e `simulateChange` | unitário |
| CA3 | Ponto com `date` inválida (`2026-02-30`) ou com `value` `NaN`, `Infinity`, negativo ou com mais de 2 casas (`15.001`) lança `RangeError` | unitário |
| CA4 | Limite do mês: uma alta no dia `lastDay(month)` dá `outside` com `monthsSince` 0 para `month`; a mesma alta no dia 1 do mês seguinte é ignorada para `month` (`inside`, campos `null`) | unitário |
| CA5 | Série vazia, de um ponto só e de valor constante dão `inside` com os três campos `null`; série diária e série só com os dias de mudança dão o mesmo resultado para as mesmas mudanças | unitário |
| CA6 | `changePp` sai arredondado a 2 casas: de `13.75` para `13.65` dá `-0.1` | unitário |
| CA7 | `effectiveWeights` da v1 com `outside`: `CDI` 0,60, `IBOV`, `IMAB5P` e `IRFM` exatamente `0`, `IMAB5` 0,20, `GLOBAL` 0,20 e soma 1, com tolerância de `1e-9` nos valores não nulos | unitário, com `RN-05` no nome |
| CA8 | `effectiveWeights` com `inside` devolve os pesos-alvo iguais; nos dois estados o objeto devolvido é novo e `methodology.targetWeights` não muda; estado desconhecido lança `RangeError` | unitário |
| CA9 | Propriedade: depois de uma alta sem nova mudança, o estado é `outside` exatamente nos meses com `monthsSince` 0, 1 e 2 e `inside` do 3 em diante, para altas em todos os meses de um ano e nos 12 meses seguintes a cada uma | unitário, casos gerados por laço |
| CA10 | Propriedade: quando a última mudança considerada é um corte, o estado é `inside` em qualquer mês a partir do mês do corte, inclusive com uma alta antes dele | unitário, casos gerados por laço |
| CA11 | `changeAfterClose`: devolve `{ date, changePp }` da mudança depois de `lastDay(end)`; devolve `null` sem mudança depois de `end`; uma mudança no próprio `lastDay(end)` dá `null`; com duas mudanças depois de `end`, devolve a mais recente | unitário, com `RN-21` no nome |
| CA12 | `simulateChange` devolve uma série nova com o ponto somado no fim (`15` com `+0.25` dá `15.25`) e não altera a original (série e pontos congelados com `Object.freeze` passam sem erro e continuam iguais); o resultado dá `outside` em `cycleState` no mês da alta simulada | unitário, com `RN-22` no nome |
| CA13 | `simulateChange` lança `RangeError` com série vazia, `date` igual ou anterior à do último ponto, `date` inválida, `changePp` `0`, não finito ou com mais de 2 casas (`0.004`), e `value` resultante negativo | unitário |
| CA14 | `src/index.ts` exporta `cycleState`, `effectiveWeights`, `changeAfterClose`, `simulateChange` e os tipos; o teste de pureza do pacote (`package-purity.test.ts`) continua verde | unitário |
| CA15 | `make lint` e `make test` verdes | unitário: os dois comandos na branch; o CI do PR confirma |
| CA16 | O glossário registra `inside`/`outside`, `SignalState`, `SelicPoint`, `SelicSeries`, `CycleState`, `SelicChange` e o arquivo `signal.ts`, e tira `dentro` e `fora` dos "Termos ainda sem nome em inglês"; a story 2.2 traz checklist marcado, arquivos alterados e evidências | manual: leitura de `docs/dominio/glossario.md` e da story |

## Fora de escopo
- Buscar a série da Selic (Épico 3: #20 e #21).
- Conferir se a série cobre o fim do mês e bloquear o plano (RN-23, #19).
- Tipo do plano e mudança de estado entre dois meses (RN-06, #16); ordens e quanto iria do bloco Brasil para a Âncora na simulação (RN-07, #17).
- Calendário do Copom e a data da próxima reunião (#23): `simulateChange` recebe a data por parâmetro.
- Textos e tela Sinais (item 22 do PRD).
- Mudar `config/metodologia-v1.json` ou os vetores de teste.

## Desenho técnico
**Arquivos e módulos:**
- `packages/core/src/signal.ts` (novo): tipos e as quatro funções, mais a validação interna da série e a lista interna de mudanças, usada por `cycleState` e `changeAfterClose`. Usa `isCivilDate`, `competenceFromDate`, `lastDay`, `monthsSince` e `parseCompetence` de `competence.ts`, e `AssetClass`, `ASSET_CLASSES` e `Methodology` de `methodology.ts`.
- `packages/core/src/index.ts`: exporta o módulo novo.
- `packages/core/test/signal.test.ts` (novo).
- `docs/dominio/glossario.md` e `docs/stories/2.2.sinal-dos-juros.story.md`.
- `methodology.ts`, `money.ts` e `competence.ts` não mudam.

**Dados:** nenhum. Sem banco e sem migração.

**Interfaces:**
```ts
interface SelicPoint { readonly date: CivilDate; readonly value: number } // meta em % a.a.
type SelicSeries = readonly SelicPoint[];
type SignalState = "inside" | "outside";

interface CycleState {
  state: SignalState;
  lastChange: CivilDate | null;
  changePp: number | null;
  monthsSince: number | null;
}
interface SelicChange { date: CivilDate; changePp: number }

cycleState(selicSeries: SelicSeries, month: Competence): CycleState;
effectiveWeights(methodology: Methodology, state: SignalState): Record<AssetClass, number>;
changeAfterClose(selicSeries: SelicSeries, end: Competence): SelicChange | null;
simulateChange(selicSeries: SelicSeries, change: SelicChange): SelicSeries;
```

**Decisões:**
- Estado com o nome `state` e os valores `"inside"` e `"outside"` (recomendação da triagem). O glossário manda a primeira issue que usar `dentro` e `fora` no código dar o nome, e os dados de exemplo da story 1.4 já usam `inside`. Alternativa descartada: `in` / `out`.
- Arquivo `signal.ts` e ponto da série `{ date, value }`, e não `sinal.ts` e `{ data, valor }` da story (recomendação da triagem). O `CLAUDE.md` pede código e arquivos em inglês e vale onde a documentação antiga o contradiz. Alternativa descartada: os nomes da story.
- `cycleState` não confere a cobertura da série (recomendação da triagem). O bloqueio "Juros desatualizados" é a RN-23, da story 2.6 (#19). Alternativa descartada: recusar aqui a série que não chega ao fim do mês, o que duplicaria a regra.
- O primeiro ponto da série não é mudança (recomendação da triagem). A RN-04 define mudança como valor diferente do dia anterior, e o primeiro ponto não tem anterior. Alternativa descartada: tratar o primeiro ponto como mudança a partir de zero.
- Série vazia é aceita e dá `inside`. A RN-04 diz "sem mudanças: dentro", e o vetor S1 é "nenhuma na série". Alternativa descartada: recusar a série vazia; quem precisa recusar é o bloqueio da RN-23.
- `changeAfterClose` devolve a mudança mais recente quando há mais de uma depois de `end`. É a mesma escolha da RN-04 ("a mudança mais recente") e é a que o próximo fechamento vai avaliar. Alternativa descartada: devolver a primeira, ou a lista inteira.
- `simulateChange` aceita alta e corte, e recusa `changePp` igual a `0`. A story define a assinatura com `changePp` livre, e o vetor S9 usa um corte hipotético depois de uma alta hipotética; um ponto sem variação não é mudança pela RN-04. Alternativa descartada: aceitar só alta, como o texto da RN-22.
- `changePp` e o `value` simulado arredondados a 2 casas. A meta Selic tem 2 casas, e a subtração em ponto flutuante devolve valores como `-0.09999999999999964`. O sinal da mudança (alta ou corte) sai da comparação dos valores originais, antes do arredondamento. Alternativa descartada: guardar a meta em centésimos inteiros, que mudaria o formato da série combinado na story.
- Pesos efetivos sem arredondamento, conferidos com tolerância de `1e-9`. É a tolerância que a SPEC-14 já usa para a soma dos pesos. Alternativa descartada: arredondar os pesos a um número fixo de casas, que criaria uma regra que a RN-05 não tem.
- Meta e variação com no máximo 2 casas decimais, recusadas com `RangeError` quando têm mais. A meta Selic tem 2 casas, e sem essa recusa uma alta de 0,001 pp sairia como `outside` com `changePp: 0`, e uma simulação de 0,004 pp devolveria um ponto que não é mudança. Alternativa descartada: aceitar e comparar os valores já arredondados, o que contrariaria a RN-04 (mudança é valor diferente do dia anterior).
- Erros da série como `RangeError`, sem classe própria. `competence.ts` e `money.ts` já usam `RangeError` para entrada inválida. Alternativa descartada: uma classe `SelicSeriesError` com lista de problemas, como o `MethodologyError`; aqui o primeiro problema basta.
- Testes por propriedade com casos gerados por laço no Vitest, sem biblioteca nova. O repositório não tem `fast-check`, e os dois enunciados cabem numa enumeração determinística. Alternativa descartada: acrescentar `fast-check` como dependência de desenvolvimento.

**Fontes da documentação:**
- TypeScript 6.0 e Vitest 5.1 (versões do `package.json` raiz) — nenhuma API nova além das já usadas no repositório; não consultadas.
- gh 2.103.3 — nenhuma flag citada neste desenho.

**ADR:** nenhum. Os ADRs 0003, 0004 e 0007 já cobrem as decisões.

## Testes
Tudo em `packages/core/test/signal.test.ts`, rodado por `make test`:
- CA1: um `it` por vetor (`S1` a `S9`), com `RN-04` no `describe`. Os vetores dão a data e a variação, e não o nível da Selic: o teste escolhe um nível de partida qualquer (ex.: `14.75`), o que não altera vetor nenhum. S7, S8 e S9 montam as mudanças hipotéticas com `simulateChange`.
- CA2 a CA6: casos de validação e de borda de `cycleState`.
- CA7 e CA8: `effectiveWeights` com a metodologia v1 carregada do arquivo por `loadMethodology`, com `RN-05` no nome.
- CA9 e CA10: laços que geram as séries e os meses.
- CA11: `changeAfterClose`, com `RN-21` no nome. CA12 e CA13: `simulateChange`, com `RN-22` no nome.
- CA14: `package-purity.test.ts`, já existente, e os próprios imports de `../src` no teste novo.
- CA15: `make lint` e `make test`. `make e2e` não muda: a issue não toca tela.

## Passos de produção
nenhum

## Riscos e dúvidas
- A #28 altera `methodology.ts` e `money.ts`. Esta issue não toca esses arquivos, mas as duas mexem em `packages/core` e em `index.ts` pode haver conflito simples; a segunda a entrar faz o rebase.
- `CDI` efetivo na v1 é `0.6000000000000001` em ponto flutuante. A #17 arredonda as metas ao centavo, então o desvio não chega às ordens, mas a comparação exata com `0.6` falha: use a tolerância.

## Histórico
- 2026-11-16: criação.
- 2026-11-16: aprovada.
- 2026-11-16: mudança (alterar) — a pedido do usuário, depois das sugestões da revisão automática do PR #29: meta e variação com mais de 2 casas decimais passam a ser recusadas. CAs: incluídos nenhum; removidos nenhum; alterados CA3 e CA13. Código já na branch: `packages/core/src/signal.ts` e `packages/core/test/signal.test.ts` (commit `625a67e`).
