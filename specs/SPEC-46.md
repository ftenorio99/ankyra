# SPEC-46: adiciona a simulação do plano com recálculo ao digitar

**Issue:** #46 · **PRD:** F3 (RF-20, RF-21, RF-22; RF-26 só na leitura) · **Classe:** implementacao-complexa · **Tamanho:** M
**Status:** implementada · **Atualizada em:** 2026-11-23

## Contexto
A F3 pede informar o aporte e ver as ordens recalculadas na hora (RF-20), com o tipo do plano indicado pela regra e a opção de rebalancear fora do calendário com aviso (RF-21, RN-06, RN-10), e com a explicação das ordens (RF-22, RN-12). O núcleo já tem tudo o que calcula: `computePlan` (RN-07 a RN-09, RN-12), `planType` (RN-06), `cycleState` e `effectiveWeights` (RN-04, RN-05), `planBlockers` (RN-14, RN-23) e `groupByClass` (RN-13). As posições reais existem desde a #44 e a Selic gravada desde a #21. Hoje a tela `/plano` mostra só dados de exemplo (`apps/web/src/example-data/plan.ts`), com o campo e o seletor somente leitura. Esta issue liga o núcleo aos dados reais, pela rota `POST /api/plano/simular` e pela tela, sem gravar nada.

## Objetivo
A tela `/plano` passa a calcular as ordens do mês com as posições, a Selic e as preferências do usuário, recalculando a cada tecla no campo de aporte e a cada troca de modo, sem gravar nada e sem nenhum dado de exemplo.

## Comportamento esperado

**Meses.** `alvo` = mês de hoje em `America/Sao_Paulo`; `fim` = `alvo − 1` (RN-03), como em `buildPortfolio` (`apps/web/src/server/portfolio/session-portfolio.ts`). Estado do sinal = `cycleState(série, fim).state` (RN-04); pesos = `effectiveWeights(metodologia, estado)` (RN-05); tipo indicado pela regra = `planType(série, fim)` (RN-06).

**Carteira atual.** `current[c]` = soma do valor das posições com classe `c` (`groupByClass`). Posições sem classe (fora da estratégia ou pendentes) não entram (RN-13).

**Preferências (RF-26, só leitura).** `contribution` padrão, ordem mínima e múltiplo vêm da linha do usuário em `preferences` (`defaultContributionCents`, `minOrderCents`, `roundLotCents`). Sem linha: aporte padrão R$ 5.000,00 (o padrão da coluna) e `DEFAULT_PLAN_PREFERENCES` do núcleo.

**Bloqueios (RN-23) e avisos (RN-14).** `planBlockers` com as posições, a série, `end = fim`, `existingClose = false` (a tabela de fechamentos nasce na #47) e `today` = data civil de hoje em São Paulo.

| Situação | Tela `/plano` | Rota |
|---|---|---|
| `no-positions` (vale mesmo se a Selic também estiver desatualizada) | Título "Plano do mês", a frase "Nenhuma posição informada." e o link "Informe suas posições para começar →" para `/carteira/posicoes`. Sem campo, seletor nem ordens. | 409 `plano-bloqueado`, `bloqueios: ["no-positions", …]` |
| `stale-selic` (com posições) | Título, a frase "Os juros estão desatualizados. O plano volta quando a série da Selic cobrir <mês de `fim` por extenso>." Sem campo, seletor nem ordens. | 409 `plano-bloqueado`, `bloqueios: ["stale-selic"]` |
| `stale-positions` | Plano calculado normalmente, com o aviso "Suas posições foram atualizadas há mais de 7 dias. Confira antes de enviar as ordens." e o link "Atualizar posições →" | 200, `warnings` inclui `stale-positions` |
| `pending-positions` | Plano calculado normalmente, com o aviso "Há posições sem classe. Elas ficam fora do cálculo." | 200, `warnings` inclui `pending-positions` |
| Posições existem, mas nenhuma tem classe (`current` todo zero) | Plano calculado: `total = aporte`, ordens pelos pesos (RN-08, ramo sem falta) | 200 |

**Abertura (sem bloqueio).**
1. Campo "Quanto você vai aplicar?" (prefixo R$), editável, iniciado com o aporte padrão formatado sem o "R$ " (ex.: "5.000,00").
2. Seletor "Modo" com "Só aportar" (`contribution`) e "Rebalancear tudo" (`rebalance`), editável, com a opção indicada pela regra pré-selecionada.
3. Uma frase abaixo, conforme o modo escolhido e o da regra:

| Modo escolhido | Modo da regra | Frase |
|---|---|---|
| `contribution` | `contribution` | "Só aportar: compra o que está abaixo do alvo, sem vender nada. É o modo da regra neste mês." |
| `rebalance` | `rebalance` | "Rebalancear tudo: compra e vende para voltar aos pesos-alvo. É o modo da regra neste mês, por <motivos>." Motivos: `calendar` → "fechamento de trimestre"; `state-change` → "mudança no sinal dos juros"; os dois → "fechamento de trimestre e mudança no sinal dos juros". |
| `rebalance` | `contribution` | Aviso de RN-10: "Fora do calendário: este é um mês de aporte. O rebalanceamento integral pode gerar vendas e imposto." |
| `contribution` | `rebalance` | Aviso: "Fora da regra: este mês é de rebalanceamento integral. Só aportar não vende o que está acima do alvo." |

A escolha do modo não é gravada (o registro da escolha manual é da #47).

**Ordens.**
- Uma linha por classe com ordem executável diferente de zero, na ordem de `ASSET_CLASSES` (`CDI`, `IMAB5`, `IBOV`, `IMAB5P`, `IRFM`, `GLOBAL`): destino; "Comprar · <bloco>" (ordem > 0) ou "Vender · <bloco>" (ordem < 0); valor absoluto em `formatBRL`.
- Destinos (texto de interface): `CDI` "LCI/LCA ou Tesouro Selic", `IMAB5` "B5P211", `IBOV` "BOVA11", `IMAB5P` "IB5M11", `IRFM` "IRFM11", `GLOBAL` "WRLD11". Blocos: os nomes de `BLOCK_TEXT` (`apps/web/src/app/(app)/carteira/block-roles.ts`).
- Todas as ordens executáveis iguais a zero (ex.: aporte R$ 0,00 em mês de aporte): a seção mostra "Nenhuma ordem neste mês."
- Nota de RN-12 abaixo das ordens, montada assim, cada parte só quando vale:
  - modo `contribution` e `aboveTarget` não vazio: "<destinos, separados por vírgula e o último por "e"> está acima do alvo." (uma classe) ou "… estão acima do alvo." (duas ou mais);
  - `zeroedByMinimum` não vazio: "Valores abaixo de <ordem mínima em `formatBRL`> foram somados à Âncora.";
  - modo `rebalance`: as classes acima do alvo aparecem como vendas, sem a primeira parte.
- Sempre visível na seção: "O app não envia ordens. Execute na sua corretora e marque como concluído." (`docs/produto/linguagem-e-avisos.md`).
- Sem estimativa de imposto (#56).

**Recálculo ao digitar.**
- A cada mudança no campo, o texto passa por `parseBRL` (`apps/web/src/lib/format.ts`). Campo vazio: "Informe o valor." abaixo do campo; texto inválido: "Valor inválido. Use números, com vírgula para os centavos."; nos dois casos, nenhuma requisição sai e a seção de ordens mostra "Informe um valor para ver as ordens."
- Valor válido: a requisição sai 250 ms depois da última tecla (debounce). Troca de modo dispara a requisição na hora, com o último valor válido.
- Enquanto a resposta não chega, as linhas de ordem continuam na tela com os valores trocados por "—" (DESIGN.md, estado "carregando").
- Resposta de uma requisição já substituída por outra é descartada (`AbortController` na anterior): a tela só mostra as ordens do último valor e modo enviados.
- Falha (rede, 5xx, 409 vindo de uma mudança no meio da sessão): a seção mostra "Não foi possível calcular agora. Tente de novo." e as linhas somem até a próxima resposta boa.
- O primeiro cálculo vem do servidor, na renderização da página, com o aporte padrão e o modo da regra: a tela abre já com as ordens, sem requisição do cliente.

**Rota `POST /api/plano/simular`.**
- Exige sessão (401 `nao-autenticado`). Corpo `{ contributionCents, mode? }`: `contributionCents` inteiro de 0 a 99.999.999.999.999; `mode` `"contribution"` ou `"rebalance"`, opcional (ausente = o da regra). Corpo que não é JSON: 400 `json-invalido`. Campo fora do esquema: 422 `dados-invalidos`. Soma da carteira e do aporte que o núcleo recusa (`RangeError`): 422 `dados-invalidos`. Banco fora: 503 `banco-indisponivel`.
- Não grava nada; resposta com `Cache-Control: no-store`.
- Mensagens de erro nunca repetem valores do corpo nem das posições, e nada do corpo vai para log.

## Critérios de aceite
| ID | Critério | Verificação |
|---|---|---|
| CA1 | `buildPlanSimulation` com a carteira do vetor V2 (`docs/dominio/vetores-de-teste.md`), aporte R$ 5.000, sinal dentro, mês de aporte e preferências padrão devolve as ordens executáveis do vetor (CDI R$ 2.690, IBOV R$ 1.860, IRFM R$ 450), `aboveTarget` com `IMAB5P` e `GLOBAL`, `zeroedByMinimum` com `IMAB5` e `estimatedTaxCents: null`; a nota da tela fica "IB5M11 e WRLD11 estão acima do alvo. Valores abaixo de R$ 100,00 foram somados à Âncora.". Com o mesmo vetor e `mode: "rebalance"`, as ordens são as do vetor V3. Nome do teste cita RN-08 e RN-09. | unitário |
| CA2 | Sem `mode` no corpo, `planType` e `mode` da resposta são o tipo indicado por `planType(série, fim)`; com `fim` em março/junho/setembro/dezembro, `ruleIndicatedType` é `rebalance` com motivo `calendar`; com troca de estado entre `fim − 1` e `fim`, motivo `state-change`; os dois juntos quando valem. Nome do teste cita RN-06. | unitário |
| CA3 | `mode: "rebalance"` num mês de aporte calcula por RN-07 (pode haver ordem negativa) e devolve `outsideCalendar: true`; `mode: "contribution"` num mês de rebalanceamento calcula por RN-08 e devolve `outsideCalendar: true`; modo igual ao da regra devolve `false`. Nome do teste cita RN-10. | unitário |
| CA4 | Com o estado `outside` em `fim`, as ordens executáveis das classes do bloco Brasil são zero e o valor vai para `CDI` (pesos de RN-05). Nome do teste cita RN-05. | unitário |
| CA5 | Preferências: com linha em `preferences` (ex.: mínimo R$ 500, múltiplo R$ 100), a simulação usa esses valores e o aporte padrão da linha; sem linha, usa R$ 5.000 e `DEFAULT_PLAN_PREFERENCES`. | unitário (repositório com banco de teste) |
| CA6 | Posições sem classe não entram em `current`; com todas sem classe, `total = aporte` e as ordens seguem os pesos; `warnings` traz `pending-positions` quando há posição pendente e `stale-positions` quando a mais recente tem mais de 7 dias em relação a hoje (8 dias avisa; 7 não). Nome do teste cita RN-14. | unitário |
| CA7 | Sem posições, a rota responde 409 `plano-bloqueado` com `bloqueios` começando por `no-positions`; com posições e a Selic sem cobrir o último dia de `fim`, 409 com `["stale-selic"]`; com a Selic cobrindo exatamente o último dia de `fim`, 200. Nome do teste cita RN-23. | unitário (handler) |
| CA8 | A rota responde 401 sem sessão, 400 para corpo que não é JSON, 422 para `contributionCents` negativo, fracionário, acima de 99.999.999.999.999 ou `mode` desconhecido, 422 quando o núcleo recusa a soma, e 503 com o banco fora; nenhuma mensagem nem log contém o valor enviado. | unitário (handler) |
| CA9 | `contributionCents: 0` responde 200: em mês de aporte, todas as ordens executáveis são zero e a tela mostra "Nenhuma ordem neste mês."; em rebalanceamento, as ordens somam zero. | unitário |
| CA10 | A tela sem bloqueio abre com o campo editável no aporte padrão, o modo da regra marcado, a frase do modo da tabela, as linhas de ordem (destino, "Comprar · bloco"/"Vender · bloco", valor) e a nota de RN-12 conforme as regras de montagem; não há rótulo "valores de exemplo" nem a seção "Antes de concluir". | unitário (componente) |
| CA11 | Trocar o modo para o diferente do da regra troca a frase pelo aviso correspondente da tabela; voltar ao modo da regra devolve a frase. | unitário (componente) |
| CA12 | Digitar no campo: nenhuma requisição antes de 250 ms sem tecla; uma só requisição depois; campo vazio mostra "Informe o valor." e texto inválido a mensagem de valor inválido, sem requisição; durante a espera os valores viram "—". | unitário (componente, com relógio falso e `fetch` simulado) |
| CA13 | Duas requisições em sequência, com a primeira respondendo depois da segunda: a tela mostra só as ordens da segunda. | unitário (componente) |
| CA14 | Falha da requisição mostra "Não foi possível calcular agora. Tente de novo." e esconde as linhas; a próxima resposta boa as devolve. | unitário (componente) |
| CA15 | Os estados bloqueados da tela: sem posições mostra "Nenhuma posição informada." e o link para `/carteira/posicoes`; Selic desatualizada mostra a frase com o mês de `fim`; nos dois, sem campo, seletor nem ordens. | unitário (página) |
| CA16 | Ponta a ponta: com posições gravadas e uma série da Selic que cobre `fim`, abrir `/plano`, ver as ordens do aporte padrão, digitar outro valor e ver as ordens mudarem sem clicar em nada; trocar para "Rebalancear tudo" num mês de aporte mostra o aviso de RN-10; nos temas claro e escuro. | e2e (`make e2e`) |
| CA17 | `make lint` e `make test` verdes, `make e2e` verde. | CI e local |

## Fora de escopo
- Edição do aporte padrão, da ordem mínima e do múltiplo (`PUT /api/preferencias`, tela Perfil): #50.
- Estimativa de imposto das vendas (RN-15): #56. `estimatedTaxCents` sai sempre `null`.
- Concluir o mês: caixas de conferência, botão "Concluir o mês", `POST /api/plano/concluir`, fechamento imutável, registro da escolha manual de modo e o bloqueio `month-closed`: #47.
- Confirmação explícita de posições antigas antes de gerar ordens (RN-14): aqui é só o aviso; a caixa "Conferi as posições" é da #47.
- Tela Hoje usando a simulação real (RN-25): story 4.5.

## Desenho técnico
**Arquivos e módulos:**
- `apps/web/src/server/contracts/plan.ts` (novo): `simulatePlanSchema` (Zod) do corpo e os tipos `PlanSimulation`, `PlanOrderDto`, `PlanBlockedResponse`.
- `apps/web/src/server/plan/simulation.ts` (novo): `buildPlanSimulation(input)` puro de I/O — recebe posições, série, preferências, `now`, aporte e modo opcional; devolve `{ blocked: PlanBlocker[] } | { simulation: PlanSimulation }`. Usa só funções de `@ankyra/core`; nenhum cálculo financeiro novo no app.
- `apps/web/src/server/plan/preferences.ts` (novo): `readPlanPreferences(db, userId)` lê a linha de `preferences` e aplica os padrões.
- `apps/web/src/server/plan/handlers.ts` e `deps.ts` (novos): `handleSimulatePlan(request, deps)`, no padrão de `server/positions/handlers.ts` (deps injetadas, envelope `erro` / `codigo` / `mensagem`, `no-store`).
- `apps/web/src/server/plan/session-plan.ts` (novo): `loadSessionPlan(now?)` para a página, com a mesma montagem do handler e o modo da regra.
- `apps/web/src/app/api/plano/simular/route.ts` (novo): `POST` delega ao handler.
- `apps/web/src/app/(app)/plano/page.tsx` (alterado): componente de servidor; lê `loadSessionPlan`, mostra o estado bloqueado ou passa a simulação inicial ao cliente; tira `ExampleNotice`, os dados de exemplo e a seção "Antes de concluir".
- `apps/web/src/app/(app)/plano/plan-simulator.tsx` (novo, cliente): campo, seletor, frase, ordens, nota, debounce e descarte; substitui `plan-inputs.tsx` (removido).
- `apps/web/src/app/(app)/plano/plan-text.ts` (novo): destinos por classe, frases do modo, avisos e montagem da nota de RN-12.
- Testes ao lado de cada arquivo; `apps/web/src/app/(app)/plano/page.test.tsx` reescrito; `tests/e2e/plan.spec.ts` (novo) e um helper `tests/e2e/helpers/selic.ts` que grava na base do e2e um ponto da meta Selic com a data de hoje, para a série cobrir `fim`.
- `docs/arquitetura/api.md`: corpo e exemplo de `POST /api/plano/simular` com os nomes desta spec. `docs/dominio/glossario.md`: seção da SPEC-46 com os termos abaixo, tirando `modo` de "Termos ainda sem nome em inglês".
- `apps/web/src/example-data/plan.ts` fica, porque ainda é usado fora do Plano.

**Dados:** nenhuma tabela nova nem migração. Lê `positions`, `selic_target` e `preferences`.

**Interfaces:**
- `POST /api/plano/simular`, corpo `{ "contributionCents": 500000, "mode": "rebalance" }` (`mode` opcional). Resposta 200:
  ```json
  {
    "competence": "2026-11",
    "planType": "contribution",
    "ruleIndicatedType": "contribution",
    "ruleReasons": [],
    "outsideCalendar": false,
    "signalState": "inside",
    "contributionCents": 500000,
    "orders": [
      { "assetClass": "CDI", "block": "anchor", "computedCents": 260241, "executableCents": 269000 }
    ],
    "explanation": { "aboveTarget": ["IMAB5P", "GLOBAL"], "zeroedByMinimum": [], "addedToAnchorCents": 9639 },
    "preferences": { "minOrderCents": 10000, "roundLotCents": 1000 },
    "warnings": [],
    "estimatedTaxCents": null
  }
  ```
  `orders` traz as classes com `computedCents` ou `executableCents` diferente de zero, na ordem de `ASSET_CLASSES`; `block` é o `BlockId` da classe. 409: `{ "erro": { "codigo": "plano-bloqueado", "mensagem": "O plano não pode ser calculado agora.", "bloqueios": ["no-positions"] } }`.
- Nomes novos (glossário): simulação do plano `PlanSimulation` / `buildPlanSimulation`; modo `mode` (valores de `PlanKind`); tipo indicado pela regra `ruleIndicatedType`; motivos da regra `ruleReasons`; fora do calendário `outsideCalendar`; ordem do plano `PlanOrderDto`; simulador do plano `PlanSimulator`.

**Decisões:**
- Preferências lidas da tabela `preferences`, com `DEFAULT_PLAN_PREFERENCES` e R$ 5.000 sem linha (recomendação da triagem) — a edição é a #50. Alternativa descartada: construir a edição aqui, o que duplicaria a #50.
- `estimatedTaxCents` sempre `null` e nenhuma linha de imposto na tela (recomendação da triagem) — o cálculo é a #56. Alternativa descartada: calcular aqui, invertendo a ordem do fatiamento.
- Concluir o mês fora; a seção "Antes de concluir" sai da tela (recomendação da triagem) — é a #47. Alternativa descartada: manter as caixas desabilitadas, que prometem uma ação que a tela ainda não tem.
- Contratos Zod em `apps/web/src/server/contracts/plan.ts` e resposta com os campos do exemplo de `docs/arquitetura/api.md` (recomendação da triagem), **com chaves em inglês** (`competence`, `orders`, `assetClass`, `block`, `explanation`, `mode`) e o envelope de erro em português, como em `positions.ts` — a regra do projeto pede código em inglês e o glossário deixou `modo` para a primeira issue que o usasse. Alternativa descartada: as chaves em português do exemplo (`competencia`, `ordens`, `classe`, `destino`), que contrariam a regra de idioma. O `destino` sai da API, porque é texto de interface e fica em `plan-text.ts`.
- Modo diferente do da regra mostra o aviso no lugar da frase, sem gravar a escolha (recomendação da triagem). A spec estende a regra ao caso inverso ("Só aportar" num mês de rebalanceamento), com o aviso "Fora da regra…", porque a UX pede aviso para qualquer modo diferente do da regra e RN-10 só redige o caso do rebalanceamento.
- Destinos com um código por classe (`B5P211`, `BOVA11`, `IB5M11`, `IRFM11`, `WRLD11`) e "LCI/LCA ou Tesouro Selic" para o `CDI` — seguem os dados de exemplo e o exemplo de `api.md`. Alternativa descartada: o texto longo de `vehicles` da metodologia, que não cabe numa linha de ordem.
- Primeiro cálculo no servidor e recálculo no cliente com debounce de 250 ms e `AbortController` — a tela abre pronta e não mostra ordens de um valor substituído. Alternativa descartada: `useDeferredValue` sem rede, que exigiria levar posições e série ao cliente e duplicar a montagem do servidor.
- Posições com mais de 7 dias geram aviso e o plano é calculado (RN-14) — a simulação não grava nada, e a confirmação fica na caixa "Conferi as posições" da #47. Alternativa descartada: esconder as ordens até uma confirmação nesta tela.

**Fontes da documentação:**
- next 16.4.6 — doc local `node_modules/next/dist/docs/01-app/01-getting-started/15-route-handlers.md` (route handlers; `POST` não tem cache).
- zod 4.6.7 — não verificada; segue o uso já existente em `apps/web/src/server/contracts/positions.ts`.
- react 19.3.1 — não verificada (`useEffect`, `AbortController` do navegador).
- gh 2.105.0 — nenhum comando do `gh` no desenho técnico.

**ADR:** nenhum.

## Testes
- `server/plan/simulation.test.ts`: CA1 a CA4, CA6 e CA9, com nomes que citam RN-05, RN-06, RN-08, RN-09, RN-10 e RN-14; `now` e série fixos.
- `server/plan/preferences.test.ts`: CA5, com o banco de teste já usado por `positions/repository.test.ts`.
- `server/plan/handlers.test.ts`: CA7 e CA8, com deps falsas (sessão, repositórios, `log` espião).
- `app/(app)/plano/plan-simulator.test.tsx`: CA10 a CA14, com `vi.useFakeTimers()` e `fetch` simulado.
- `app/(app)/plano/page.test.tsx`: CA10 (montagem inicial) e CA15, com `loadSessionPlan` simulado.
- `tests/e2e/plan.spec.ts`: CA16.
- Comandos: `make test`, `make lint`, `make e2e`.

## Passos de produção
nenhum

## Riscos e dúvidas
- O e2e precisa da Selic cobrindo `fim`; o helper grava um ponto com a data de hoje na base descartável do e2e, nunca na de desenvolvimento.
- Na virada do mês, `fim` muda e a série pode deixar de cobrir: a tela passa a mostrar o bloqueio `stale-selic` até o job da Selic rodar, o que é o comportamento de RN-23.

## Histórico
- 2026-11-23: criação.
- 2026-11-23: aprovada.
- 2026-11-23: implementada.
