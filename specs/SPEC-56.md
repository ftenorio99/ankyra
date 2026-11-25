# SPEC-56: adiciona a estimativa de imposto nas vendas

**Issue:** #56 · **PRD:** F9 (RF-23, RN-15; item 29 do fatiamento, M5) · **Fonte do escopo:** `docs/stories/5.5.estimativa-de-imposto-nas-vendas.story.md` · **Classe:** implementacao-simples · **Tamanho:** M
**Status:** aprovada · **Atualizada em:** 2026-11-25

## Contexto
A RN-15 pede que o app mostre, só como informação, o imposto estimado das vendas que o plano sugere: 15% sobre o ganho na venda de ETF, LCI e LCA isentas, e os demais títulos sem estimativa. A simulação do plano (SPEC-43/47, `apps/web/src/server/plan/simulation.ts`) já devolve `estimatedTaxCents: null` à espera desta issue. As ordens são por classe e uma classe pode ter várias posições; pela resposta do usuário na triagem (opção A), a venda de uma classe é dividida entre as posições dela na proporção do valor. O preço atual, que a RN-15 usa, sai de `valor ÷ quantidade`, e a quantidade passa a ser informada no editor de posições (a coluna `quantity` já existe, sem uso).

## Objetivo
Na tela Plano, cada ordem de venda mostra o imposto estimado (RN-15) ou o motivo de não haver estimativa, sem mudar ordens, plano nem fechamento.

## Comportamento esperado

### Tratamento de cada posição (pelo código, normalizado como na RN-13)
| Código | Tratamento |
|---|---|
| Um dos tickers da RN-13: `LFTS11`, `B5P211`, `BOVA11`, `IBOB11`, `IB5M11`, `B5MB11`, `IRFM11`, `WRLD11` | `etf` |
| Começa pela palavra `LCI` ou `LCA` (a mesma regra de palavra inteira de `classifyPosition`: `LCI Banco X`, mas não `LCIX11`) | `exempt` (isenta) |
| Qualquer outro, inclusive `Tesouro Selic`, CDB e posições mapeadas à mão | `not-calculated` (o app não calcula) |

O tratamento vem só do código, nunca da classe: um `BOVA11` mapeado à mão para outra classe continua `etf`.

### Estimativa de uma venda de classe
Entrada: o valor vendido `S` (o módulo do `executableCents` negativo da ordem, em centavos) e as posições da classe (`assetClass` igual à da ordem), cada uma com `valueCents` `V`, `quantity` `q` (inteiro ou `null`) e `averagePriceCents` `A` (ou `null`).

1. **Divisão (opção A):** `S` é repartido entre as posições na proporção de `V`, pelo método do maior resto: cada parte é `floor(S × V / soma(V))`; os centavos que sobram vão, um a um, às posições de maior resto; empate de resto vai à que vem antes na lista recebida. As partes somam exatamente `S`. Posição com `V = 0` recebe 0 e não entra em nenhuma das somas abaixo. Se a classe não tem posição ou `soma(V) = 0`, a venda inteira conta como `notCalculatedCents` e `estimatedCents = null`.
2. **Parte `etf` com `q` e `A`:** imposto da parte `= 15% × s × (V − A × q) / V` quando `V − A × q > 0` (é a fórmula da RN-15 com preço atual `V / q`), arredondado ao centavo com empate para longe de zero; com `V − A × q ≤ 0` (perda ou preço igual ao médio), a parte vale 0 e não abate o ganho de outra parte. O cálculo é feito em inteiros (`BigInt`), sem ponto flutuante.
3. **Parte `etf` sem `q` ou sem `A`:** sem estimativa; o código entra em `missingData`, com o que falta (`quantity`, `averagePrice` ou os dois).
4. **Parte `exempt`:** soma em `exemptCents`. **Parte `not-calculated`:** soma em `notCalculatedCents`.
5. `estimatedCents` é a soma das partes do item 2; é `null` quando nenhuma parte cai no item 2. `R$ 0,00` (todas as partes estimáveis com perda) é diferente de `null` (nenhuma parte estimável).
6. A parte de uma posição pode passar do valor dela quando o arredondamento do lote (RN-09) faz a ordem executável ser maior que a soma da classe; a fórmula vale igual, sem limitar a parte.

### Simulação e tela
- Só ordens com `executableCents < 0` recebem estimativa; as de compra e as zeradas têm `tax: null`. No modo aporte não há venda, logo não há texto de imposto.
- `estimatedTaxCents` da simulação passa a ser a soma dos `estimatedCents` não nulos das vendas, ou `null` quando nenhuma venda tem `estimatedCents`.
- Na tela Plano, cada linha de venda ganha, abaixo do valor, as frases que se aplicam, nesta ordem e cada uma numa frase própria:
  1. `estimatedCents !== null`: "Imposto estimado: R$ 1.234,56" (formato de `formatBRL`; com zero, "Imposto estimado: R$ 0,00").
  2. `exemptCents > 0`: "LCI/LCA: isenta."
  3. `notCalculatedCents > 0`: "Outros títulos: o app não calcula."
  4. `missingData` não vazio: "Sem dados para estimar BOVA11 e IBOB11: informe quantidade e preço médio em Posições." (códigos como gravados, unidos por ", " e o último por " e ").
- Se ao menos uma venda tem `estimatedCents !== null`, a seção Ordens mostra uma vez a nota "Estimativa. Confira com o seu preço médio." (`docs/produto/linguagem-e-avisos.md`).
- Enquanto a simulação recalcula (`status === "loading"`), as frases de imposto não aparecem, como já acontece com o valor ("—").
- A estimativa não muda `computed`, `executable`, a explicação nem o fechamento: `buildMonthClose` grava os mesmos valores de hoje, sem campo de imposto.

### Quantidade no editor de posições
- O editor ganha o campo opcional "Quantidade" em cada linha, depois de "Preço médio". Vazio grava `null`.
- Aceita inteiro de 1 a 1.000.000.000.000, só com dígitos e pontos de milhar opcionais (`1500` ou `1.500`). Vírgula, zero, negativo, texto ou acima do limite mostram abaixo do campo "Quantidade inválida. Use um número inteiro maior que zero." e nada é gravado.
- A API de posições aceita `quantity` (inteiro de 1 a 1.000.000.000.000, ou `null`) no `PUT` (opcional, ausente grava `null`, como `averagePriceCents`) e no `PATCH` (opcional; conta como campo informado na regra "ao menos um campo"), e devolve `quantity: number | null` em cada posição. Fora da faixa: 422 com o envelope de erro de campo atual, campo `quantity`, sem o valor enviado.

## Critérios de aceite
| ID | Critério | Verificação |
|---|---|---|
| CA1 | `taxTreatment` devolve `etf` para os oito tickers (também com caixa e espaços diferentes, ex. ` bova11 `), `exempt` para `LCI Banco X 2028` e `LCA`, e `not-calculated` para `LCIX11`, `Tesouro Selic 2029`, `CDB Banco Y` e `PETR4` (RN-15) | unitário — `packages/core/src/tax.test.ts` |
| CA2 | Venda de ETF com ganho: `BOVA11` com `V = 1.000.000`, `q = 100`, `A = 8.000`, venda `S = 200.000` dá `estimatedCents = 6.000` (15% de 40.000), `exemptCents = 0`, `notCalculatedCents = 0`, `missingData = []` (RN-15) | unitário — `tax.test.ts` |
| CA3 | Borda do ganho: com `A × q = V` (preço igual ao médio) e com `A × q > V` (perda), `estimatedCents = 0`, não `null` (RN-15) | unitário — `tax.test.ts` |
| CA4 | ETF sem dado: sem `q` dá `missingData = [{ code, missing: ["quantity"] }]`, sem `A` dá `["averagePrice"]`, sem os dois dá `["quantity", "averagePrice"]`; nos três, `estimatedCents = null` (RN-15) | unitário — `tax.test.ts` |
| CA5 | Classe mista (opção A): `LCI Banco X` 300.000, `LFTS11` 600.000 (`q = 40`, `A = 14.000`) e `Tesouro Selic 2029` 100.000, venda 100.000, dá partes 30.000 / 60.000 / 10.000, `estimatedCents = 600`, `exemptCents = 30.000`, `notCalculatedCents = 10.000` (RN-15) | unitário — `tax.test.ts` |
| CA6 | Perda não abate ganho: `BOVA11` 1.000.000 (`q = 100`, `A = 8.000`) e `IBOB11` 500.000 (`q = 50`, `A = 12.000`), venda 300.000, dá `estimatedCents = 6.000` (RN-15) | unitário — `tax.test.ts` |
| CA7 | Divisão pelo maior resto: venda de 100 centavos entre três posições de mesmo valor dá 34 / 33 / 33, com o centavo extra na primeira da lista; as partes sempre somam a venda; posição com `V = 0` recebe 0 | unitário — `tax.test.ts` |
| CA8 | Arredondamento: `V = 1.000`, `q = 1`, `A = 900`, venda 100 dá imposto exato 1,5 centavo → `estimatedCents = 2`; valores de até R$ 999.999.999.999,99 não perdem precisão (cálculo em `BigInt`) | unitário — `tax.test.ts` |
| CA9 | Classe sem posição ou com soma zero: a venda inteira vai para `notCalculatedCents` e `estimatedCents = null`, sem lançar erro; venda maior que a soma da classe (lote) é dividida e estimada sem limitar a parte | unitário — `tax.test.ts` |
| CA10 | Na simulação em modo rebalanceamento, cada ordem de venda traz `tax` com os campos acima e as de compra trazem `tax: null`; `estimatedTaxCents` é a soma dos `estimatedCents` não nulos ou `null` sem nenhum; em modo aporte, todas as ordens têm `tax: null` e `estimatedTaxCents = null` (RN-15) | unitário — `apps/web/src/server/plan/simulation.test.ts` |
| CA11 | A estimativa não altera o plano: com e sem `quantity`/`averagePriceCents` nas posições, `computedCents`, `executableCents` e a explicação saem iguais, e `buildMonthClose` grava exatamente os mesmos valores de antes, sem campo de imposto (RN-15, RN-24) | unitário — `simulation.test.ts` e `month-close.test.ts` |
| CA12 | API de posições: `PUT` e `PATCH` gravam e devolvem `quantity`; `PUT` sem `quantity` grava `null`; `PATCH` só com `quantity` é aceito; `quantity` 0, 1,5, -1, texto ou 1.000.000.000.001 dá 422 com campo `quantity`, sem gravar e sem ecoar o valor | unitário — `apps/web/src/server/positions/handlers.test.ts` e `repository.test.ts` (banco de teste) |
| CA13 | Tela Plano (componente): uma venda com estimativa mostra "Imposto estimado: R$ 60,00" e a nota "Estimativa. Confira com o seu preço médio."; uma venda só isenta mostra "LCI/LCA: isenta." e nenhuma nota; uma venda mista mostra as frases na ordem da seção "Simulação e tela"; uma venda sem dados mostra a frase de `missingData` com os códigos unidos por " e "; com `status` `loading`, nenhuma frase de imposto | unitário — `apps/web/src/app/(app)/plano/plan-simulator.test.tsx` |
| CA14 | Editor (componente): o campo "Quantidade" aceita `1.500` e envia `quantity: 1500`; vazio envia `null`; `1,5`, `0`, `abc` e `1.000.000.000.001` mostram "Quantidade inválida. Use um número inteiro maior que zero." sem chamar a API | unitário — `positions-editor.test.tsx` |
| CA15 | Ponta a ponta: o usuário grava `BOVA11` (valor R$ 10.000,00, preço médio R$ 80,00, quantidade 100) e `LCI Banco X` (R$ 1.000,00), abre o Plano, escolhe o modo rebalanceamento, e a linha "Vender" do bloco do `IBOV` mostra "Imposto estimado: R$ …" igual a 3% do valor da venda mostrado na linha (ganho de 20% × 15%), arredondado ao centavo, mais a nota "Estimativa. Confira com o seu preço médio."; voltando ao modo aporte, nenhum texto de imposto aparece | e2e — `tests/e2e/plan.spec.ts` |
| CA16 | Entrada inválida e texto malicioso: no editor, quantidade `<script>alert(1)</script>`, `0` e `1,5` mostram a mensagem do campo, nenhum script roda, e ao recarregar a posição segue sem quantidade | e2e — `tests/e2e/positions.spec.ts` |
| CA17 | Abuso de limite (borda da faixa): quantidade `1.000.000.000.000` é gravada e reaparece ao recarregar; `1.000.000.000.001` mostra a mensagem do campo e nada é gravado | e2e — `tests/e2e/positions.spec.ts` |
| CA18 | Sessão ausente: `PUT /api/posicoes` com `quantity` e `POST /api/plano/simular` sem cookie de sessão respondem 401, e a lista de posições do usuário não muda | e2e — `tests/e2e/positions.spec.ts` |
| CA19 | Duplo envio: dois cliques seguidos em "Salvar" com a quantidade preenchida gravam uma vez; ao recarregar há uma só posição com aquela quantidade | e2e — `tests/e2e/positions.spec.ts` |
| CA20 | Docs: `docs/arquitetura/api.md` descreve `tax` por ordem, `estimatedTaxCents` e `quantity` nas posições, sem o "`null` até a #56"; `docs/dominio/glossario.md` ganha a tabela "Imposto estimado (SPEC-56)" com os termos novos; a story 5.5 tem `Issue: #56`, critérios marcados, arquivos alterados e evidências | revisão — leitura dos três arquivos |
| CA21 | Testes da regra citam `RN-15` no nome; `make lint`, `make test` e `make e2e` verdes | `make lint`, `make test`, `make e2e` |

**Casos adversariais não aplicáveis:** ID de outro usuário na URL ou na API — o app tem um só usuário (ADR 0009), e as rotas de posições já filtram pelo usuário da sessão.

## Fora de escopo
- Preço médio e quantidade vindos do Open Finance ou de CSV (story 7.5).
- Cotação de mercado para o preço atual.
- Gravar a estimativa no fechamento do mês ou mostrá-la no histórico.
- Compensação de prejuízo, isenção de pequenas vendas e cálculo do IR do usuário.
- Escolher de qual posição sai a venda (a divisão é sempre proporcional).
- Estimativa nas ordens hipotéticas da tela Sinais (RN-22).

## Desenho técnico
**Arquivos e módulos:**
- `packages/core/src/tax.ts` (novo) e `tax.test.ts`: `taxTreatment`, `estimateSaleTax`; exportados em `packages/core/src/index.ts`. Reusa a normalização e as listas de `positions.ts` (exportar `TICKERS` e a regra de prefixo, ou uma função `isTickerCode`/`isExemptCode`, sem duplicar listas).
- `apps/web/src/server/plan/simulation.ts`: `PlanPosition` ganha `quantity: number | null` e `averagePriceCents: number | null`; para cada ordem de venda chama `estimateSaleTax` com as posições da classe na ordem recebida.
- `apps/web/src/server/contracts/plan.ts`: `PlanOrderDto.tax`, `OrderTaxDto`, `estimatedTaxCents: number | null`.
- `apps/web/src/server/plan/handlers.ts`, `session-plan.ts`: passam as linhas do repositório com os campos novos (já vêm de `listPositions`).
- `apps/web/src/server/contracts/positions.ts`: `quantity` no `basePositionSchema` e no `positionPatchSchema`, `MAX_QUANTITY = 1_000_000_000_000`, mensagem `quantityInvalid`, `PositionDto.quantity`.
- `apps/web/src/server/positions/repository.ts` e `handlers.ts`: lê e grava `positions.quantity` (a coluna `numeric` volta como texto; converter com `Number` na leitura e gravar como texto do inteiro).
- `apps/web/src/app/(app)/carteira/posicoes/positions-editor.tsx`: campo "Quantidade" e o parse descrito.
- `apps/web/src/app/(app)/plano/plan-simulator.tsx` e `plan-text.ts`: frases de imposto e a nota; estilos existentes (`styles.detail`, `styles.note`), seguindo `docs/design.md`, sem mudá-lo.
- Testes nos arquivos listados nos CAs; fixtures que usam `estimatedTaxCents: null` e `PlanOrderDto` passam a ter `tax`.
- `docs/arquitetura/api.md`, `docs/dominio/glossario.md`, `docs/stories/5.5.estimativa-de-imposto-nas-vendas.story.md`.

**Dados:** sem migração. Usa a coluna `positions.quantity` (`numeric`, nula) da migração `0005_positions`. Sem `CHECK` novo: a faixa é garantida pelo contrato.

**Interfaces:**
```ts
// packages/core/src/tax.ts
export type TaxTreatment = "etf" | "exempt" | "not-calculated";
export function taxTreatment(code: string): TaxTreatment;

export interface TaxPosition {
  code: string;
  valueCents: Cents;
  quantity: number | null;          // inteiro ≥ 1
  averagePriceCents: Cents | null;  // ≥ 1
}
export interface SaleTaxEstimate {
  estimatedCents: Cents | null;
  exemptCents: Cents;
  notCalculatedCents: Cents;
  missingData: { code: string; missing: ("quantity" | "averagePrice")[] }[];
}
/** `saleCents` > 0; lança RangeError para entrada malformada. */
export function estimateSaleTax(saleCents: Cents, positions: readonly TaxPosition[]): SaleTaxEstimate;

// apps/web/src/server/contracts/plan.ts
export type OrderTaxDto = SaleTaxEstimate;   // mesma forma, serializável
export type PlanOrderDto = { assetClass; block; computedCents; executableCents; tax: OrderTaxDto | null };
// PlanSimulation.estimatedTaxCents: number | null
```

**Decisões:**
- Preço atual = `valor ÷ quantidade`, com o campo opcional "Quantidade" no editor (recomendação da triagem) — o modelo de dados já prevê a quantidade, a coluna existe sem migração e a story 7.5 a trata como insumo desta estimativa. Alternativa descartada: campo "Preço atual" digitado, que pede coluna nova.
- ETF = tickers da RN-13; `LCI`/`LCA` pela palavra inicial = isentas; resto = "o app não calcula" (recomendação da triagem) — são as listas que o núcleo já usa. Alternativa descartada: o usuário marcar o tipo de cada posição.
- Base da venda = valor da ordem executável (recomendação da triagem) — é o valor que a tela mostra na linha da ordem. Alternativa descartada: a ordem calculada, antes dos arredondamentos.
- Perda ou preço igual ao médio = R$ 0,00, sem abater o ganho de outra parte (recomendação da triagem) — a RN-15 cobra cada venda de ETF "quando positivo". Alternativa descartada: compensar perdas com ganhos na mesma ordem.
- Venda sem parte estimável = sem número, só o motivo (recomendação da triagem) — a story separa zero, ausente, isenta e não calculada. Alternativa descartada: mostrar R$ 0,00.
- Só na simulação ao vivo, com o aviso "Estimativa. Confira com o seu preço médio." (recomendação da triagem) — o fechamento é imutável (RN-24) e a story pede a exibição na simulação. Alternativa descartada: gravar a estimativa no fechamento.
- Divisão proporcional da venda entre as posições da classe (resposta do usuário na triagem, opção A), com o maior resto e empate pela ordem da lista — fecha a soma em `S` sem resíduo negativo. Alternativa descartada: `splitProportionally` de `money.ts`, que joga o resíduo numa chave fixa e pode deixá-lo negativo.
- Quantidade inteira (1 a 10¹²) — ETFs negociam em cotas inteiras e o inteiro mantém o cálculo exato em `BigInt`. Alternativa descartada: quantidade com casas decimais, que só serviria a títulos que o app não estima.
- Arredondamento por parte, ao centavo e com empate para longe de zero — é a regra que `money.ts` já usa. Alternativa descartada: somar as partes exatas e arredondar uma vez, que pede soma de frações com denominadores diferentes.
- Frases fixas por tipo de parte, sempre na mesma ordem — evita variar o texto entre venda inteira e parte. Alternativa descartada: textos diferentes para venda toda isenta ou toda sem cálculo.

**Fontes da documentação:**
- Sem decisão de biblioteca nova. Zod 4.6.7 (já em uso, `z.number().int().min().max().nullable()`, mesma forma de `averagePriceCents`) — não consultada, padrão já presente em `contracts/positions.ts`.
- `BigInt` — recurso nativo do JavaScript (ES2020), não verificada.

**ADR:** nenhum.

## Testes
- `packages/core/src/tax.test.ts`: CA1 a CA9, com nomes que citam `RN-15`; os números dos CAs são os vetores (conferidos à mão na spec).
- `apps/web/src/server/plan/simulation.test.ts` e `month-close.test.ts`: CA10 e CA11, com posições montadas no teste.
- `apps/web/src/server/positions/handlers.test.ts` e `repository.test.ts`: CA12.
- `plan-simulator.test.tsx` e `positions-editor.test.tsx`: CA13 e CA14.
- `tests/e2e/plan.spec.ts` (CA15) e `tests/e2e/positions.spec.ts` (CA16 a CA19).
- Comandos: `make test`, `make lint`, `make e2e`.

## Passos de produção
nenhum

## Riscos e dúvidas
- `numeric` do Postgres volta como texto pelo driver: a conversão no repositório precisa de teste com o banco (CA12).
- Fixtures de testes existentes com `estimatedTaxCents: null` e ordens sem `tax` precisam de ajuste; é mudança mecânica.
- A estimativa depende de quantidade e preço médio opcionais: é esperado ver vendas com estimativa parcial ou só com o motivo.

## Histórico
- 2026-11-24: criação.
- 2026-11-25: aprovada.
