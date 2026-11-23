# SPEC-47: adiciona a conclusão do mês, o fechamento imutável e o histórico

**Issue:** #47 · **PRD:** F3 (RF-24, RF-25) · **Classe:** implementacao-complexa · **Tamanho:** G
**Status:** aprovada · **Atualizada em:** 2026-11-23

## Contexto
A F3 termina com "concluir o mês e consultar meses concluídos" (RF-24, RF-25). RN-24 pede um registro imutável do mês, com a versão da metodologia, o estado do sinal e a justificativa, o tipo do plano, as posições usadas, o aporte e as ordens calculadas e executáveis, e só deixa reabrir por ação explícita e registrada. A #46 entregou a simulação em `/plano` (`buildPlanSimulation`, `POST /api/plano/simular`) sem gravar nada e com `existingClose: false` fixo à espera desta issue. Aqui nascem a tabela, a conclusão, a reabertura, o bloqueio `month-closed` no Plano e a tela `/plano/historico`. A frase "Mês concluído. Nada a fazer." da tela Hoje (RN-25) é da #48, que usa o repositório criado aqui.

## Objetivo
O usuário marca as três caixas de conferência e conclui o mês em `/plano`; o app grava um fechamento que o código não regrava, mostra esse fechamento somente leitura até uma reabertura explícita e lista todos os fechamentos em `/plano/historico`.

## Comportamento esperado

**Meses.** `alvo` = mês de hoje em `America/Sao_Paulo`; `fim` = `alvo − 1` (RN-03), como em `planEnd` (`apps/web/src/server/plan/simulation.ts`). Fechamento **ativo** = o fechamento do usuário com `reopenedAt` nulo. Há no máximo um ativo por competência.

**Tela `/plano`, sem fechamento ativo para `alvo`.** Tudo como na SPEC-46 (bloqueios, campo, modo, ordens, nota) e, depois das ordens e do aviso "O app não envia ordens…", uma seção nova:
1. Rótulo "Antes de concluir" e três caixas, nesta ordem: "Conferi as posições", "Enviei as ordens", "As ordens foram executadas". Todas começam desmarcadas e não são gravadas.
2. Botão "Concluir o mês". Ele fica desabilitado enquanto: alguma caixa está desmarcada; o campo está vazio ou inválido; a simulação está carregando ou com erro; uma conclusão já foi enviada e não respondeu.
3. Clicar envia `POST /api/plano/concluir` com `competence` = `simulation.competence`, o último `contributionCents` válido e o modo escolhido. O botão desabilita na hora (o segundo clique não envia nada).
4. Resposta 200 ou 201: `router.refresh()`; a página volta com o fechamento somente leitura.
5. 409 `competencia-diferente`: "O mês mudou. Recarregue a página para ver o plano do mês novo." 409 `plano-bloqueado`: `router.refresh()` (a página mostra o bloqueio). Qualquer outra falha: "Não foi possível concluir agora. Tente de novo."; as caixas continuam marcadas e o botão volta a habilitar.
6. Nos estados bloqueados da SPEC-46 não há seção "Antes de concluir".
7. No fim da tela, em todos os estados (bloqueado, simulação e fechamento), o link "Meses concluídos →" para `/plano/historico`.

**Tela `/plano`, com fechamento ativo para `alvo`.** Vale mesmo que hoje haja `no-positions` ou `stale-selic`: o fechamento aparece no lugar do bloqueio e do simulador.
- Rótulo "Plano do mês"; conclusão "Mês concluído."; apoio "<competência por extenso> concluído em <dd/mm/aaaa>." (data de `concludedAt` em São Paulo; competência por `competenceInFull`).
- Linhas: "Modo: Só aportar" ou "Modo: Rebalancear tudo", com " · fora da regra" quando `outsideCalendar`; "Sinal dos juros: Brasil dentro." ou "Brasil fora."; "Aporte: <formatBRL>"; "Carteira antes do aporte: <formatBRL de valueBeforeCents>".
- Ordens: as executáveis diferentes de zero, na ordem de `ASSET_CLASSES`, no formato do simulador (destino de `DESTINATIONS`, "Comprar · <bloco>"/"Vender · <bloco>", valor absoluto). Todas zero: "Nenhuma ordem neste mês."
- Sem campo, seletor, caixas nem botão de concluir.
- Botão "Reabrir o mês". Clicar mostra no lugar dele a frase "O fechamento fica no histórico, marcado como reaberto, e o plano volta a ser calculado." e dois botões, "Confirmar reabertura" e "Cancelar". "Cancelar" volta ao botão inicial sem requisição. "Confirmar reabertura" envia `POST /api/plano/fechamentos/<alvo>/reabrir`, desabilita enquanto espera e, com 200, faz `router.refresh()` (a tela volta ao simulador). Falha: "Não foi possível reabrir agora. Tente de novo."

**Tela `/plano/historico`.**
- Rótulo "Meses concluídos". Uma linha por fechamento, ativo ou reaberto, por `competence` decrescente e, na mesma competência, por `concludedAt` decrescente.
- Cada linha: "<competência por extenso> · <Só aportar | Rebalancear tudo> · <formatBRL do aporte>". Fechamento reaberto acrescenta "Reaberto em <dd/mm/aaaa>" (São Paulo).
- Cada linha é um `<details>`: aberto, mostra o mesmo bloco somente leitura da tela `/plano` (modo, sinal, aporte, carteira antes, ordens), sem o botão de reabrir.
- Sem fechamentos: "Nenhum mês concluído ainda." e o link "Ir para o plano →" para `/plano`.
- Link "← Plano do mês" para `/plano` no topo.

**Simulação e bloqueio `month-closed` (RN-23).** `buildPlanSimulation` passa a receber `existingClose: boolean` e o repassa a `planBlockers`. O handler de `POST /api/plano/simular` e `loadSessionPlan` informam se há fechamento ativo para `alvo`. Com fechamento ativo, a simulação responde 409 `plano-bloqueado` com `month-closed` entre os `bloqueios`, na ordem do núcleo.

**Conclusão: `POST /api/plano/concluir`.** Corpo `{ competence, contributionCents, mode }`, todos obrigatórios: `competence` no formato `AAAA-MM`; `contributionCents` inteiro de 0 a `MAX_CONTRIBUTION_CENTS`; `mode` `"contribution"` ou `"rebalance"`. Passos, nesta ordem:
1. Sem sessão: 401 `nao-autenticado`. Corpo que não é JSON: 400 `json-invalido`. Fora do esquema: 422 `dados-invalidos`.
2. `competence` diferente de `alvo`: 409 `competencia-diferente`.
3. Já existe fechamento ativo para `alvo`: 200 com esse fechamento, sem gravar nada, mesmo que aporte ou modo do corpo sejam outros e mesmo que hoje haja bloqueio (idempotência por competência).
4. O servidor recalcula o plano com `buildPlanSimulation` (posições, série, preferências, `now`, aporte e modo do corpo). Nunca grava ordens vindas do cliente.
5. Bloqueio (`no-positions`, `stale-selic`): 409 `plano-bloqueado` com `bloqueios`. Núcleo recusa a soma (`RangeError`): 422 `dados-invalidos`.
6. Grava o fechamento e responde 201 com ele. Se a gravação bater no índice único (dois cliques ou duas abas ao mesmo tempo), lê o ativo e responde 200 com ele: nunca há dois ativos nem erro para o usuário.
7. Banco fora: 503 `banco-indisponivel`. Toda resposta com `Cache-Control: no-store`. Mensagens e logs nunca contêm valores do corpo, das posições nem do fechamento.

**O que o fechamento grava (RN-24).**

| Campo | Origem |
|---|---|
| `competence` | `alvo` |
| `methodologyVersion` | `version` da metodologia carregada no cálculo (`"v1"`) |
| `signalState`, `signalLastChange`, `signalChangePp` | `cycleState(série, fim)`: `state`, `lastChange`, `changePp` (os dois últimos nulos sem mudança na série) |
| `planType` | modo usado no cálculo (o do corpo) |
| `outsideCalendar` | `planType` diferente de `planType(série, fim).type` (RN-10): registra a escolha manual |
| `contributionCents` | do corpo |
| `valueBeforeCents` | soma de `groupByClass(...).byClass` (só posições com classe, as usadas no cálculo) |
| `positions` | `{ items: [{ code, assetClass, mapping, valueCents }] , byClass }`: todas as posições lidas, inclusive as pendentes, e a soma por classe |
| `computedOrders`, `executableOrders` | `plan.computed` e `plan.executable`, com as seis classes (zeros inclusive) |
| `minOrderCents`, `roundLotCents` | preferências usadas no arredondamento (RN-09) |
| `concludedAt` | `now` |
| `reopenedAt` | nulo |

**Reabertura: `POST /api/plano/fechamentos/:competence/reabrir`.** Sem corpo.
- 401 sem sessão. `:competence` fora do formato `AAAA-MM`: 422 `dados-invalidos`.
- Sem fechamento ativo para `:competence`: 404 `fechamento-inexistente`.
- Fechamento ativo de competência diferente de `alvo`: 409 `fechamento-passado` (só o mês corrente reabre; um mês passado reaberto não teria como ser concluído de novo).
- Senão: grava `reopenedAt = now` no ativo, que vira reaberto, e responde 200 com ele. É a única alteração permitida num fechamento. Depois, `alvo` fica sem ativo e uma nova conclusão cria um registro novo; o reaberto continua no histórico.

**Consultas.**
- `GET /api/plano/fechamentos`: `{ "closes": MonthClose[] }`, ativos e reabertos, na ordem do histórico. Sem fechamentos: `{ "closes": [] }`.
- `GET /api/plano/fechamentos/:competence`: o fechamento ativo da competência (200) ou 404 `fechamento-inexistente` (inclusive quando só há reabertos). Formato inválido: 422 `dados-invalidos`.
- Ambas: 401 sem sessão, 503 com o banco fora, `no-store`.

**Imutabilidade.** O repositório expõe só `findActive`, `list`, `insert` e `reopen`; não há função que altere outra coluna nem que apague fechamento. No banco, um gatilho recusa qualquer `UPDATE` que mude coluna diferente de `reopened_at` ou que mexa num registro já reaberto.

## Critérios de aceite
| ID | Critério | Verificação |
|---|---|---|
| CA1 | Concluir com posições, Selic cobrindo `fim`, aporte R$ 5.000 e o modo da regra responde 201 e grava um fechamento com todos os campos da tabela "O que o fechamento grava": `computedOrders` e `executableOrders` iguais aos de `buildPlanSimulation` com a mesma entrada, `methodologyVersion` `"v1"`, `signalLastChange`/`signalChangePp` iguais aos de `cycleState(série, fim)` e `valueBeforeCents` igual à soma das posições com classe. Nome do teste cita RN-24. | unitário (handler + repositório com banco de teste) |
| CA2 | Concluir com `mode` diferente do indicado pela regra grava `outsideCalendar: true`; com o modo da regra, `false`. Nome do teste cita RN-10. | unitário |
| CA3 | Segunda chamada de conclusão para a mesma competência, com aporte e modo diferentes, responde 200 com o fechamento da primeira, sem alterar nem criar registro (a tabela continua com uma linha, igual à anterior). | unitário (banco de teste) |
| CA4 | Duas conclusões simultâneas da mesma competência (`Promise.all`) gravam um só fechamento ativo; uma responde 201 e a outra 200 com o mesmo `id`. | unitário (banco de teste) |
| CA5 | `competence` diferente de `alvo` (o mês anterior ou o seguinte) responde 409 `competencia-diferente` e não grava nada; no limite, com `now` = 2026-12-01T00:00 em São Paulo e `competence` `"2026-11"`, também 409. | unitário (handler) |
| CA6 | Conclusão sem posições responde 409 `plano-bloqueado` com `no-positions`; com a Selic sem cobrir `fim`, 409 com `stale-selic`; nada é gravado. Com fechamento ativo e Selic hoje desatualizada, responde 200 com o fechamento (CA3 vence o bloqueio). Nome do teste cita RN-23. | unitário (handler) |
| CA7 | A conclusão responde 401 sem sessão, 400 para corpo que não é JSON, 422 para `competence` fora de `AAAA-MM` (ex.: `"2026-13"`, `"26-11"`), `contributionCents` negativo, fracionário ou acima do máximo, `mode` ausente ou desconhecido, 422 quando o núcleo recusa a soma, e 503 com o banco fora; nenhuma mensagem nem log contém valores do corpo ou das posições. | unitário (handler) |
| CA8 | Um `UPDATE` direto que muda qualquer coluna diferente de `reopened_at` (ex.: `contribution_cents`, `executable_orders`) falha no banco; mudar `reopened_at` de nulo para uma data passa; mudar `reopened_at` de um registro já reaberto falha. O repositório não exporta função de alteração além de `reopen` nem de exclusão. Nome do teste cita RN-24. | unitário (banco de teste) |
| CA9 | Reabrir o fechamento ativo de `alvo` responde 200, grava `reopenedAt` e nada mais; depois, `GET /api/plano/fechamentos/<alvo>` responde 404, uma nova conclusão responde 201 com outro `id`, e `GET /api/plano/fechamentos` traz os dois, o novo primeiro. Nome do teste cita RN-24. | unitário (banco de teste) |
| CA10 | Reabrir sem fechamento ativo responde 404 `fechamento-inexistente`; reabrir um ativo de competência anterior a `alvo` responde 409 `fechamento-passado` sem gravar; formato inválido, 422; sem sessão, 401. | unitário (handler) |
| CA11 | `GET /api/plano/fechamentos` devolve ativos e reabertos por `competence` decrescente e, na mesma competência, `concludedAt` decrescente; sem fechamentos, `{ "closes": [] }`. `GET /api/plano/fechamentos/:competence` devolve o ativo ou 404, e 422 para formato inválido. | unitário (handler) |
| CA12 | Com fechamento ativo para `alvo`, `POST /api/plano/simular` responde 409 `plano-bloqueado` com `month-closed` em `bloqueios`; sem ativo (inclusive com só reabertos), responde como na SPEC-46. Nome do teste cita RN-23. | unitário (handler) |
| CA13 | A seção "Antes de concluir" mostra as três caixas desmarcadas e o botão desabilitado; o botão só habilita com as três marcadas, campo válido e simulação pronta; volta a desabilitar com campo vazio, carregamento ou erro da simulação. | unitário (componente) |
| CA14 | Clicar em "Concluir o mês" envia uma só requisição com `competence`, o último aporte válido e o modo escolhido, mesmo com dois cliques seguidos; 201 chama `router.refresh()`; 409 `competencia-diferente` mostra a frase de mês mudado; outra falha mostra "Não foi possível concluir agora. Tente de novo." e mantém as caixas marcadas. | unitário (componente, `fetch` e `useRouter` simulados) |
| CA15 | Com fechamento ativo, `/plano` mostra "Mês concluído.", a data, modo (com " · fora da regra" quando vale), sinal, aporte, carteira antes, as ordens executáveis (ou "Nenhuma ordem neste mês.") e o botão "Reabrir o mês", sem campo, seletor nem caixas; vale também com `stale-selic` ou sem posições hoje. | unitário (página, `loadSessionPlan` simulado) |
| CA16 | "Reabrir o mês" pede confirmação; "Cancelar" volta sem requisição; "Confirmar reabertura" envia uma requisição e, com 200, chama `router.refresh()`; falha mostra "Não foi possível reabrir agora. Tente de novo." | unitário (componente) |
| CA17 | `/plano/historico` lista os fechamentos na ordem de CA11, com competência por extenso, modo e aporte; os reabertos mostram "Reaberto em <dd/mm/aaaa>"; abrir uma linha mostra o bloco somente leitura sem botão de reabrir; sem fechamentos, "Nenhum mês concluído ainda." e o link para `/plano`. O link "Meses concluídos →" aparece em `/plano` nos estados bloqueado, simulação e fechamento. | unitário (página) |
| CA18 | Datas da tela em São Paulo: um fechamento com `concludedAt` 2026-12-01T01:30Z mostra "30/11/2026". | unitário |
| CA19 | Ponta a ponta: com posições e Selic cobrindo `fim`, abrir `/plano`, marcar as três caixas, concluir, ver "Mês concluído."; abrir `/plano/historico` e ver o mês; voltar, reabrir com confirmação e ver o simulador de novo; no histórico, o mês aparece como reaberto. Nos temas claro e escuro. | e2e (`make e2e`) |
| CA20 | `make lint`, `make test` e `make e2e` verdes; a migração aplica do zero na base de teste (`make db-migrate`). | CI e local |

## Fora de escopo
- Frase "Mês concluído. Nada a fazer." e o restante da tela Hoje (RN-25, RF-01 a RF-06): #48. Ela usa `findActive` deste repositório.
- Valor mensal da carteira e aporte líquido (tabela `valores_mensais`, RN-17): #53.
- Exportar fechamentos em CSV (`GET /api/exportar`, RF-65).
- Tela própria por mês (`/plano/[AAAA-MM]` do mapa de telas): o detalhe abre dentro do histórico.
- Gravar as caixas de conferência, a explicação de RN-12 e a estimativa de imposto no fechamento.
- Reabrir meses passados.

## Desenho técnico
**Arquivos e módulos:**
- `apps/web/src/db/schema.ts` (alterado): tabela `monthCloses` (`month_closes`).
- `apps/web/drizzle/0006_month_closes.sql` (gerado por `npm run db:generate -w @ankyra/web`) e `apps/web/drizzle/0007_month_closes_immutable.sql` (migração customizada, `drizzle-kit generate --custom --name month_closes_immutable`) com a função `month_closes_guard()` e o gatilho `BEFORE UPDATE`; `drizzle/meta/` atualizado pelo `drizzle-kit`.
- `apps/web/src/server/contracts/month-close.ts` (novo): `completeMonthSchema` (Zod), `competenceSchema` (`^[0-9]{4}-(0[1-9]|1[0-2])$`) e o tipo `MonthClose`.
- `apps/web/src/server/plan/month-close-repository.ts` (novo): `createMonthCloseRepository(db)` com `findActive(userId, competence)`, `list(userId)`, `insert(userId, values)` (lança `MonthCloseConflictError` ao bater no índice único, código Postgres `23505`) e `reopen(userId, id, now)`; nada mais.
- `apps/web/src/server/plan/month-close.ts` (novo): `buildMonthClose(input)` puro de I/O — com a mesma entrada de `buildPlanSimulation` devolve `{ blocked } | { values }`, os valores a gravar da tabela "O que o fechamento grava". Só chama funções de `@ankyra/core` e `buildPlanSimulation`; nenhum cálculo financeiro novo.
- `apps/web/src/server/plan/simulation.ts` (alterado): `existingClose` na entrada, repassado a `planBlockers`; exporta a metodologia carregada (ou sua `version`) para o fechamento.
- `apps/web/src/server/plan/handlers.ts` (alterado): `handleSimulatePlan` lê o ativo; novos `handleCompleteMonth`, `handleListMonthCloses`, `handleGetMonthClose`, `handleReopenMonth`, no mesmo padrão (deps injetadas, envelope `erro`/`codigo`/`mensagem`, `no-store`, log só com a classe do erro). `deps.ts` ganha `monthCloses`.
- `apps/web/src/server/plan/session-plan.ts` (alterado): `loadSessionPlan` devolve também `{ status: "closed", close: MonthClose }`; novo `loadSessionMonthCloses()` para o histórico.
- Rotas (novas): `apps/web/src/app/api/plano/concluir/route.ts` (`POST`), `apps/web/src/app/api/plano/fechamentos/route.ts` (`GET`), `apps/web/src/app/api/plano/fechamentos/[competence]/route.ts` (`GET`), `apps/web/src/app/api/plano/fechamentos/[competence]/reabrir/route.ts` (`POST`), com `RouteContext` e `await ctx.params`.
- `apps/web/src/app/(app)/plano/page.tsx` (alterado): estado `closed` e o link "Meses concluídos →".
- `apps/web/src/app/(app)/plano/plan-simulator.tsx` (alterado): seção "Antes de concluir" e o envio; ou um componente `completion-checklist.tsx` (novo) que recebe o último aporte válido, o modo e o estado da simulação.
- `apps/web/src/app/(app)/plano/month-close-view.tsx` (novo, servidor): bloco somente leitura, usado em `/plano` e no histórico. `reopen-month.tsx` (novo, cliente): botão, confirmação e envio.
- `apps/web/src/app/(app)/plano/historico/page.tsx` (novo).
- `apps/web/src/app/(app)/plano/plan-text.ts` (alterado): textos novos (caixas, mensagens, rótulos de modo, `formatCivilDateBR` para dd/mm/aaaa em São Paulo, se não houver equivalente em `lib/format.ts`).
- Testes ao lado de cada arquivo; `tests/e2e/month-close.spec.ts` (novo), que limpa os fechamentos da base do e2e no `afterEach` (helper `tests/e2e/helpers/month-closes.ts`, só na base descartável do e2e).
- Documentação: `docs/arquitetura/api.md` (corpos e respostas das quatro rotas, com os nomes desta spec), `docs/arquitetura/modelo-de-dados.md` (`month_closes` no lugar de `fechamentos`, com o índice único parcial e o gatilho), `docs/dominio/glossario.md` (seção da SPEC-47) e a story nova `docs/stories/4.4.concluir-o-mes-fechamento-e-historico.story.md`, criada a partir de `_modelo.story.md`.

**Dados:** tabela `month_closes`, migrações `0006` e `0007`.

| Coluna | Tipo | Observação |
|---|---|---|
| `id` | uuid, PK, `defaultRandom()` | |
| `user_id` | text, FK `user.id`, `on delete cascade` | |
| `competence` | text | `CHECK` `^[0-9]{4}-(0[1-9]\|1[0-2])$` |
| `methodology_version` | text | |
| `signal_state` | text | `CHECK IN ('inside','outside')` |
| `signal_last_change` | date, nulo | `mode: "string"` |
| `signal_change_pp` | numeric(6,2), nulo | trafega como texto no banco; `number` no DTO |
| `plan_type` | text | `CHECK IN ('contribution','rebalance')` |
| `outside_calendar` | boolean | |
| `contribution_cents` | bigint | `CHECK >= 0` |
| `value_before_cents` | bigint | `CHECK >= 0` |
| `positions` | jsonb | `{ items, byClass }` |
| `computed_orders` | jsonb | `Record<AssetClass, number>` |
| `executable_orders` | jsonb | `Record<AssetClass, number>` |
| `min_order_cents`, `round_lot_cents` | bigint | |
| `concluded_at` | timestamptz | |
| `reopened_at` | timestamptz, nulo | única coluna alterável |

Índices: único parcial `month_closes_active_idx` em (`user_id`, `competence`) `WHERE reopened_at IS NULL`; `month_closes_user_id_idx` em `user_id`.

**Interfaces:**
- `POST /api/plano/concluir`, corpo `{ "competence": "2026-11", "contributionCents": 500000, "mode": "contribution" }`. 201 (novo) ou 200 (já existia):
  ```json
  {
    "id": "…",
    "competence": "2026-11",
    "methodologyVersion": "v1",
    "signal": { "state": "inside", "lastChange": "2026-09-18", "changePp": -0.25 },
    "planType": "contribution",
    "outsideCalendar": false,
    "contributionCents": 500000,
    "valueBeforeCents": 12000000,
    "positions": { "items": [{ "code": "BOVA11", "assetClass": "IBOV", "mapping": "automatic", "valueCents": 2000000 }], "byClass": { "CDI": 0, "IMAB5": 0, "IBOV": 2000000, "IMAB5P": 0, "IRFM": 0, "GLOBAL": 0 } },
    "computedOrders": { "CDI": 260241, "IMAB5": 0, "IBOV": 0, "IMAB5P": 0, "IRFM": 0, "GLOBAL": 0 },
    "executableOrders": { "CDI": 269000, "IMAB5": 0, "IBOV": 0, "IMAB5P": 0, "IRFM": 0, "GLOBAL": 0 },
    "preferences": { "minOrderCents": 10000, "roundLotCents": 1000 },
    "concludedAt": "2026-11-23T14:00:00.000Z",
    "reopenedAt": null
  }
  ```
- Erros novos: 409 `competencia-diferente` ("A competência não é a do mês corrente."), 404 `fechamento-inexistente` ("Não há fechamento ativo para esta competência."), 409 `fechamento-passado` ("Só o mês corrente pode ser reaberto."). Os demais seguem `handlers.ts`.
- Nomes novos (glossário): fechamento do mês `MonthClose` / tabela `month_closes`; concluir o mês `completeMonth` (já no glossário) / `handleCompleteMonth`; reabrir o mês `reopenMonth` / `handleReopenMonth`; fechamento ativo `findActive`; concluído em `concludedAt`; reaberto em `reopenedAt`; carteira antes do aporte `valueBeforeCents`; ordens calculadas `computedOrders`; ordens executáveis `executableOrders`; justificativa do sinal `signal.lastChange` / `signal.changePp`; lista de conferência `CompletionChecklist`; histórico `MonthCloseHistory`.

**Decisões:**
- Reabertura nesta issue, com `POST /api/plano/fechamentos/:competence/reabrir` gravando `reopenedAt` (recomendação da triagem) — RN-24 exige a ação explícita e registrada e `api.md` já lista a rota. Alternativa descartada: deixar a reabertura para outra issue, o que deixaria um mês concluído por engano sem saída.
- Rotas de `docs/arquitetura/api.md` (`POST /api/plano/concluir`, `GET /api/plano/fechamentos`, `GET /api/plano/fechamentos/:competencia`) mantidas em português, como as demais rotas do app, com corpo e resposta em inglês (`competence`, `contributionCents`, `mode`) (recomendação da triagem). Alternativa descartada: rotas com nomes novos em inglês, que divergiriam das outras rotas já publicadas.
- Fechamento somente leitura em `/plano` com link para `/plano/historico`, e o detalhe de cada mês dentro do histórico, num `<details>` (recomendação da triagem). Alternativa descartada: tela de detalhe própria por mês (`/plano/[AAAA-MM]`).
- Valor mensal da carteira e aporte líquido fora (recomendação da triagem) — pertencem à #53; fica só o que RN-24 lista.
- Índice único **parcial** (só ativos), em vez do único simples de `modelo-de-dados.md` — com a reabertura, a nova conclusão da mesma competência precisa de outro registro, porque o reaberto não pode ser regravado. Alternativa descartada: apagar ou regravar o reaberto, que fere RN-24.
- Imutabilidade em duas camadas: repositório sem função de alteração e gatilho no banco — o gatilho protege também de um `UPDATE` futuro escrito por engano. Alternativa descartada: só a disciplina do código, que nenhum teste pega quando alguém acrescenta uma função nova.
- O servidor recalcula o plano na conclusão e ignora qualquer ordem enviada pelo cliente — o registro sai da mesma montagem da simulação. Alternativa descartada: gravar o que a tela mostrou, que abriria espaço para um registro inconsistente.
- Caixas de conferência só na tela, sem ir ao servidor — RN-24 não as lista no registro, e o servidor não tem como saber se as ordens foram executadas. Alternativa descartada: exigir `confirmations` no corpo, uma verificação só aparente.
- Idempotência antes dos bloqueios: o ativo existente é devolvido mesmo que hoje haja bloqueio — um segundo clique depois de a Selic vencer não deve virar erro. Corrida resolvida pelo índice único e releitura (`23505`), sem depender da opção de alvo parcial do `onConflictDoNothing`.
- Só o mês corrente reabre — a conclusão só aceita `alvo`, então um mês passado reaberto ficaria sem fechamento ativo para sempre. Alternativa descartada: reabrir qualquer mês.
- Fechamento ativo vence os bloqueios na tela `/plano` — o mês está concluído, e mostrar "juros desatualizados" no lugar dele esconderia o registro.

**Fontes da documentação:**
- next 16.4.6 — doc local `node_modules/next/dist/docs/01-app/03-api-reference/03-file-conventions/route.md` (`RouteContext`, `await ctx.params`) e `node_modules/next/dist/docs/01-app/03-api-reference/04-functions/use-router.md` (`router.refresh()`).
- drizzle-orm 0.45.4 — Context7 `/drizzle-team/drizzle-orm/0.45.4` (índice com `.where(sql…)`; `onConflictDoNothing`). drizzle-kit 0.31.11 — não verificada (`generate --custom`, já usado pelo projeto só no modo padrão).
- zod 4.6.7 — não verificada; segue `apps/web/src/server/contracts/plan.ts`.
- react 19.3.1 — não verificada.
- gh 2.105.0 — nenhum comando do `gh` no desenho técnico.

**ADR:** nenhum. A mudança do índice e o gatilho ficam registrados em `docs/arquitetura/modelo-de-dados.md`.

## Testes
- `server/plan/month-close.test.ts`: CA1 (valores gravados) e CA2, com `now` e série fixos; nomes citam RN-24 e RN-10.
- `server/plan/month-close-repository.test.ts`: CA3, CA4, CA8 e CA9, com o banco de teste de `positions/repository.test.ts`; CA8 roda `UPDATE` direto em SQL.
- `server/plan/handlers.test.ts`: CA5, CA6, CA7, CA10, CA11 e CA12, com deps falsas e `log` espião; nomes citam RN-23 e RN-24.
- `app/(app)/plano/plan-simulator.test.tsx` (ou `completion-checklist.test.tsx`): CA13 e CA14. `reopen-month.test.tsx`: CA16.
- `app/(app)/plano/page.test.tsx`: CA15 e o link de CA17. `app/(app)/plano/historico/page.test.tsx`: CA17. `plan-text.test.ts`: CA18.
- `tests/e2e/month-close.spec.ts`: CA19.
- Comandos: `make db-migrate`, `make test`, `make lint`, `make e2e`.

## Passos de produção
- Rodar as migrações `0006_month_closes` e `0007_month_closes_immutable` no banco de produção, pelo processo de deploy já usado nas migrações anteriores (criam uma tabela vazia, a função e o gatilho; não alteram dado existente).

## Riscos e dúvidas
- A migração customizada `0007` não entra no snapshot do `drizzle-kit`; uma geração futura não deve apagá-la. O teste de CA8 falha se o gatilho sumir.
- O e2e grava fechamentos na base do e2e; o `afterEach` precisa limpá-los para não bloquear o `plan.spec.ts` com `month-closed`. Como o gatilho só cobre `UPDATE`, o `DELETE` de limpeza funciona.
- Na virada do mês, `alvo` muda: um fechamento de novembro deixa de aparecer em `/plano` em dezembro, como deve, e fica no histórico.

## Histórico
- 2026-11-23: criação.
- 2026-11-23: aprovada (label `spec-aprovada`); implementada na mesma branch.
