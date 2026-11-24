# SPEC-48: adiciona a tela Hoje com conclusão, bloqueios e datas

**Issue:** #48 · **PRD:** F1 (RF-01 a RF-06) · **Classe:** implementacao-complexa · **Tamanho:** M
**Status:** aprovada · **Atualizada em:** 2026-11-23

## Contexto
A F1 é a tela de entrada do app: a conclusão do mês em uma frase, o patrimônio, os quatro blocos, o estado do sinal, as próximas datas e, quando houver bloqueio, o que resolver (RF-01 a RF-06; `docs/ux/telas-e-navegacao.md`, seção 1). Hoje a tela `/` mostra só dados de exemplo (`apps/web/src/example-data`) com o rótulo "valores de exemplo". O núcleo já tem tudo o que ela precisa: a frase e os bloqueios (`monthCompletion` e `planBlockers`, #19), o sinal e o calendário (`cycleState`, `planType`, `nextRebalancing`, `windowMonth`), o Copom (`nextMeeting`, #23). Também já existem a simulação do plano (`buildPlanSimulation`, #46) e, na #47, o repositório de fechamentos (`findActive`). Esta issue liga tudo isso a uma rota e à tela, sem regra financeira nova.

## Objetivo
A tela `/` e a rota `GET /api/hoje` mostram os dados reais do usuário: a frase do mês (RN-25), ou a frase do bloqueio com o caminho para resolvê-lo (RN-23), o patrimônio e o mês da janela, os blocos com peso atual e alvo, o sinal dos juros em uma frase, a próxima reunião do Copom e o próximo rebalanceamento.

## Comportamento esperado

**Meses.** `alvo` = mês de hoje em `America/Sao_Paulo`; `fim` = `alvo − 1` (RN-03), como `planEnd` em `apps/web/src/server/plan/simulation.ts`. O plano usado na frase é o de `buildPlanSimulation` com o aporte padrão das preferências (`defaultContributionCents`) e o modo indicado pela regra, igual ao primeiro cálculo de `/plano`.

**Seção "Este mês" (abertura).** Rótulo "Este mês", conclusão em `<h1>` (componente `Conclusion`), um parágrafo de apoio e uma ação. A frase sai de `monthCompletion` (núcleo), que escolhe pela primeira situação que valer, e o texto é montado na interface:

| Chave do núcleo | Conclusão | Apoio | Ação |
|---|---|---|---|
| `month-closed` | "Mês concluído. Nada a fazer." | "O plano de <alvo por extenso> foi concluído." | "Ver o plano do mês" → `/plano` |
| `blocked` com `no-positions` | "Informe suas posições para começar." | "Sem posições, o plano do mês não é calculado." | "Informar posições" → `/carteira/posicoes` |
| `blocked` com `stale-selic` | "Juros desatualizados." | "O plano volta quando a série da Selic cobrir <fim por extenso>. Último dado: <data do último ponto>." Sem ponto na série: "O plano volta quando a série da Selic cobrir <fim por extenso>. Ainda não há dados da Selic." | nenhuma |
| `brazil-out` | "Levar o bloco Brasil para a Âncora." | "A Selic subiu. O valor do bloco Brasil vai para a Âncora." | "Ver o plano do mês" → `/plano` |
| `brazil-in` | "Recompor o bloco Brasil." | "O bloco Brasil volta à carteira com o peso-alvo." | "Ver o plano do mês" → `/plano` |
| `rebalance` | "Rebalancear a carteira. N ordens." (1 → "1 ordem."; 0 → "Nenhuma ordem.") | "Mês de rebalanceamento: a carteira volta aos pesos-alvo." | "Ver o plano do mês" → `/plano` |
| `contribution` | "Aplicar R$ X. Nenhuma venda." (aporte 0 → "Nada a aplicar. Nenhuma venda.") | "Mês de aporte: o aporte padrão vai para os blocos abaixo do alvo." | "Ver o plano do mês" → `/plano` |

- Por extenso: `competenceInFull` (`apps/web/src/app/(app)/plano/plan-text.ts`), ex.: "outubro de 2026". Data do último ponto: `formatCivilDate` ("27 de out 2026").
- "R$ X": valor sem ",00" quando é inteiro em reais ("R$ 5.000"); com centavos, completo ("R$ 5.000,50").
- `N` conta as classes com ordem executável diferente de zero (o `orderCount` do núcleo).
- Ordem das situações, do núcleo: fechamento ativo vence qualquer bloqueio; depois `no-positions`, que vence `stale-selic`; depois a mudança de sinal, que vence o fechamento de trimestre; depois rebalanceamento; por fim, aporte.
- Avisos (RN-14, RN-23), só nas chaves `brazil-out`, `brazil-in`, `rebalance` e `contribution`, logo abaixo do apoio, com os mesmos textos de `PLAN_MESSAGES`: `stale-positions` ("Suas posições foram atualizadas há mais de 7 dias…" + link "Atualizar posições" → `/carteira/posicoes`) e `pending-positions` ("Há posições sem classe. Elas ficam fora do cálculo.").

**Seção "Patrimônio na estratégia".** Valor total das posições com classe (`summarizePortfolio(...).totalCents`, RN-13), com `formatBRL`. Legenda "Mês N de 36", com `N` = `windowMonth(metodologia, fim)` (RN-18, limitado a 36). Se `fim` for anterior ao mês que antecede `tracking_start` (a janela ainda não existe; o núcleo lança `RangeError`), a legenda some. Link "Evolução" → `/evolucao`.

**Seção "Blocos".** Quatro linhas, na ordem de `BLOCK_ORDER` (`apps/web/src/app/(app)/carteira/block-roles.ts`): Âncora, Inflação, Brasil, Mundo. Cada linha: nome, "<atual> / <alvo>" com `formatPercent` (ex.: "38,1% / 40%") e `AllocationBar` com a marca do alvo. Os alvos são os pesos efetivos do sinal de `fim` (RN-05); com o sinal fora, o Brasil mostra alvo 0%. Sem série cobrindo `fim` (sinal indisponível), os alvos são os da metodologia e a seção mostra antes das linhas a mesma frase da Carteira: "Sinal dos juros indisponível. Os alvos mostrados são os da metodologia, sem a regra dos juros." Com total 0, no lugar das linhas: "Nenhuma posição informada." (sem posições) ou "Nenhuma posição com classe. Mapeie as posições na carteira." (há posições, nenhuma com classe). Link "Abrir carteira" → `/carteira`.

**Seção "Sinal dos juros"** (RN-04, estado de `cycleState(série, fim)`, o que vale para o plano de `alvo`):

| Situação | Frase | Justificativa |
|---|---|---|
| Fora (última mudança é alta, no mês `M`) | "Brasil fora." | "A Selic subiu em <mês de M por extenso>. Sem nova mudança, o bloco volta no plano de <M + 4 por extenso>." |
| Dentro, última mudança é corte | "Brasil dentro." | "A última mudança da Selic foi um corte, em <mês por extenso>." |
| Dentro, última mudança é alta há mais de 2 meses | "Brasil dentro." | "A última alta da Selic foi em <mês por extenso>, há mais de dois meses." |
| Dentro, série sem mudança | "Brasil dentro." | "Nenhuma mudança da Selic na série." |
| Série não cobre `fim` | "Sinal indisponível." | "A série da Selic ainda não cobre <fim por extenso>." |

`M + 4`: uma alta no mês `M` deixa o bloco fora nos fechamentos `M`, `M+1` e `M+2`; em `fim = M+3` ele volta, no plano de `alvo = M+4` (RN-04). Link "Entender o sinal" → `/sinais`.

**Seção "Datas".**
- "Próximo Copom": `nextMeeting(calendário, hoje)` com `config/copom.json`. Formato: mesmo mês "8 e 9 de dez 2026"; meses diferentes no mesmo ano "31 de mar e 1 de abr 2027"; anos diferentes "31 de dez 2026 e 1 de jan 2027"; um dia só "8 de dez 2026". Com a reunião em andamento (`start ≤ hoje ≤ end`, inclusive o último dia), acrescenta " · em andamento". Depois da última reunião cadastrada (`NoUpcomingMeetingError`): "sem data cadastrada".
- "Próximo rebalanceamento": "no fechamento de <mês por extenso, sem ano>", com o mês de `nextRebalancing(fim)` (só o calendário de trimestres; não depende da série). O ano é sempre o de `alvo`, por isso fica de fora.

**Rota `GET /api/hoje`.** Sem corpo nem parâmetros.
- Sem sessão: 401 `nao-autenticado`. Banco fora: 503 `banco-indisponivel`. Toda resposta com `Cache-Control: no-store`. Envelope de erro e log seguem `apps/web/src/server/plan/handlers.ts` (log só com a classe do erro, nunca valores das posições).
- 200 com o `TodayView` (formato em "Interfaces"). A rota devolve chaves e números, nunca texto de interface: o texto é montado na tela.
- A tela não chama a rota por HTTP: ela usa `loadSessionToday`, que chama o mesmo `buildToday` do handler, no padrão de `loadSessionPlan` e `loadSessionPortfolio`.

**Dados de exemplo.** A tela Hoje deixa de importar `example-data` e de mostrar `ExampleNotice`. As outras telas que ainda usam exemplo (Sinais, Evolução, Aprender, e a competência do cabeçalho em `layout.tsx`) ficam como estão.

## Critérios de aceite
| ID | Critério | Verificação |
|---|---|---|
| CA1 | Sem fechamento, com posições, Selic cobrindo `fim`, sinal sem mudança, mês de aporte e aporte padrão R$ 5.000: a tela mostra "Aplicar R$ 5.000. Nenhuma venda.", o apoio do aporte e "Ver o plano do mês" → `/plano`. Com aporte padrão de 500050 centavos, "Aplicar R$ 5.000,50. Nenhuma venda."; com 0, "Nada a aplicar. Nenhuma venda.". Nome do teste cita RN-25. | unitário (texto + página com `loadSessionToday` simulado) |
| CA2 | Mês de rebalanceamento por trimestre, sem mudança de sinal: "Rebalancear a carteira. 3 ordens." quando há 3 classes com ordem executável diferente de zero; com 1, "Rebalancear a carteira. 1 ordem."; com 0, "Rebalancear a carteira. Nenhuma ordem.". Nome cita RN-25. | unitário |
| CA3 | Sinal mudou para fora entre `fim − 1` e `fim`: "Levar o bloco Brasil para a Âncora."; para dentro: "Recompor o bloco Brasil."; vale também quando `fim` fecha um trimestre (a mudança de sinal vence). Nome cita RN-25 e RN-06. | unitário (`buildToday` com série fixa) |
| CA4 | Com fechamento ativo para `alvo`: "Mês concluído. Nada a fazer." e "O plano de <alvo por extenso> foi concluído.", também sem posições ou com a Selic desatualizada. Com só fechamentos reabertos para `alvo`, a frase volta a ser a do plano. Nome cita RN-25 e RN-23. | unitário (`buildToday` com repositório falso) |
| CA5 | Sem posições: "Informe suas posições para começar.", o apoio e o link "Informar posições" → `/carteira/posicoes`, sem "Ver o plano do mês"; vale também com a Selic desatualizada (sem posições vence). Nome cita RN-23. | unitário |
| CA6 | Com posições e a série terminando antes do último dia de `fim`: "Juros desatualizados." e "O plano volta quando a série da Selic cobrir outubro de 2026. Último dado: 27 de out 2026." (com `now` em nov/2026 e último ponto 2026-10-27), sem ação; com a série vazia, "Ainda não há dados da Selic." no lugar do último dado. No limite, com o último ponto exatamente no último dia de `fim`, não há bloqueio. Nome cita RN-23. | unitário |
| CA7 | Com posições atualizadas há mais de 7 dias, a abertura mostra o aviso de posições antigas com o link "Atualizar posições"; com posição pendente, o aviso de posições sem classe; nenhum dos dois aparece com fechamento ativo ou com bloqueio. Nome cita RN-14. | unitário (página) |
| CA8 | "Patrimônio na estratégia" mostra a soma só das posições com classe. Legenda: `now` 2026-11-23 → "Mês 1 de 36"; `now` 2026-12-01T00:00 em São Paulo (`fim` 2026-11) → "Mês 2 de 36"; `now` 2029-12-10 → "Mês 36 de 36"; `now` 2026-09-15 (`fim` antes da janela) → sem legenda e sem erro. Nome cita RN-18. | unitário |
| CA9 | "Blocos" mostra as quatro linhas na ordem Âncora, Inflação, Brasil, Mundo, com "<atual> / <alvo>" e uma barra (`role="img"`) por bloco; com o sinal fora, o Brasil mostra alvo "0%"; com o sinal indisponível, os alvos da metodologia e a frase de sinal indisponível; com total 0, a frase de sem posições ou de nenhuma com classe, sem linhas. Nome cita RN-02 e RN-05. | unitário |
| CA10 | Frase do sinal: alta em 2026-09-17 com `fim` 2026-10 → "Brasil fora." e "A Selic subiu em setembro de 2026. Sem nova mudança, o bloco volta no plano de janeiro de 2027."; corte em 2026-09-17 → "Brasil dentro." e "A última mudança da Selic foi um corte, em setembro de 2026."; alta em 2026-06-17 com `fim` 2026-10 → "A última alta da Selic foi em junho de 2026, há mais de dois meses."; série sem mudança → "Nenhuma mudança da Selic na série."; série sem cobrir `fim` → "Sinal indisponível." e "A série da Selic ainda não cobre outubro de 2026.". Nome cita RN-04. | unitário |
| CA11 | "Próximo Copom": hoje 2026-11-23 → "8 e 9 de dez 2026"; hoje 2026-12-08 e 2026-12-09 → "8 e 9 de dez 2026 · em andamento"; hoje 2026-12-10 → "26 e 27 de jan 2027"; os formatos de meses diferentes, anos diferentes e um dia só, conforme "Seção Datas", com calendário de teste; hoje depois da última reunião cadastrada → "sem data cadastrada", sem erro. Nome cita RN-06. | unitário |
| CA12 | "Próximo rebalanceamento": `now` 2026-11-23 (`fim` 2026-10) → "no fechamento de dezembro"; `now` 2026-12-15 (`fim` 2026-11) → "no fechamento de dezembro"; `now` 2027-01-05 (`fim` 2026-12) → "no fechamento de março"; o valor sai igual com a Selic desatualizada. Nome cita RN-06. | unitário |
| CA13 | `GET /api/hoje` responde 200 com o `TodayView` de "Interfaces" e `Cache-Control: no-store`; 401 `nao-autenticado` sem sessão; 503 `banco-indisponivel` com o banco fora; a resposta não tem texto de interface; nenhum log contém valores das posições. Para a mesma entrada, o handler e `loadSessionToday` devolvem o mesmo `TodayView`. | unitário (handler com deps falsas e `log` espião) |
| CA14 | A tela Hoje não mostra "valores de exemplo" nem importa `example-data`; as telas Sinais, Evolução e Aprender continuam com o rótulo. O smoke (`tests/e2e/smoke.spec.ts`) passa a esperar o rótulo ausente também em `/`. | unitário + e2e |
| CA15 | Ponta a ponta, nos temas claro e escuro: sem posições, `/` mostra "Informe suas posições para começar." e o link leva a `/carteira/posicoes`; depois de cadastrar posições, com a Selic da base do e2e cobrindo `fim`, `/` mostra o patrimônio cadastrado, as quatro barras e uma frase de plano (não de bloqueio). | e2e (`make e2e`) |
| CA16 | `make lint`, `make test` e `make e2e` verdes. | CI e local |

## Fora de escopo
- Competência real no cabeçalho (`layout.tsx`, ainda `EXAMPLE_COMPETENCE`) e dados reais nas telas Sinais (#49), Evolução (#52 a #54) e Aprender.
- Aviso de mudança da Selic depois do fechamento (RN-21, RF-35): #49.
- Tela de frescor dos dados (a rota `/api/saude` continua só JSON). Na Hoje, o frescor da Selic aparece só no apoio do bloqueio `stale-selic`.
- Data de revisão da janela (RF-40) e o restante da Evolução.
- Gravar qualquer coisa: a rota e a tela só leem.
- Prever um rebalanceamento por mudança de sinal na linha "Próximo rebalanceamento" (só o calendário de trimestres).

## Desenho técnico
**Arquivos e módulos:**
- `apps/web/src/server/contracts/today.ts` (novo): tipo `TodayView` (e o esquema Zod, se o padrão de `contracts/plan.ts` pedir).
- `apps/web/src/server/today/today.ts` (novo): `buildToday(input)`, sem I/O e sem relógio. Entrada: posições, série da Selic, preferências, `now`, `hasActiveClose: boolean` e o calendário do Copom. Usa `buildPlanSimulation` (que, depois da #47, recebe `existingClose`), `planBlockers`, `cycleState` (de `fim` e de `fim − 1`), `planType`, `monthCompletion`, `summarizePortfolio`, `effectiveWeights`, `windowMonth`, `nextRebalancing` e `nextMeeting`. Monta o `executable` da frase com as seis classes a partir de `simulation.orders` (zero nas ausentes). Nenhum cálculo financeiro novo.
- `apps/web/src/server/today/handlers.ts` (novo): `handleGetToday(deps)`, com `TodayDeps` injetadas (`getUserId`, `positions`, `readSeries`, `readPreferences`, `monthCloses.findActive`, `now?`, `log?`), envelope e `no-store` como `server/plan/handlers.ts`. `apps/web/src/server/today/deps.ts` (novo): dependências reais.
- `apps/web/src/server/today/session-today.ts` (novo): `loadSessionToday(now?)`, com sessão (redireciona para `/entrar` sem ela, como `loadSessionPlan`) e o mesmo `buildToday`.
- `apps/web/src/app/api/hoje/route.ts` (novo): `GET`, delega a `handleGetToday`.
- `apps/web/src/app/(app)/page.tsx` (alterado): componente de servidor `async`, lê `loadSessionToday()` e monta as cinco seções; sai `ExampleNotice` e `example-data`.
- `apps/web/src/app/(app)/today-text.ts` (novo): textos da tela (tabelas acima), `completionText(view)`, `signalText(view)`, `copomText(meeting, today)`, `rebalancingText(competence)`.
- `apps/web/src/lib/format.ts` (alterado): `formatBRLShort(cents)` ("R$ 5.000" sem centavos; "R$ 5.000,50" com centavos).
- `apps/web/src/app/(app)/plano/plan-text.ts` (alterado, se preciso): exporta o nome do mês por extenso (sem ano) para "no fechamento de dezembro".
- Testes ao lado de cada arquivo; `apps/web/src/app/(app)/page.test.tsx` e `headings.test.tsx` passam a simular `loadSessionToday` (a página vira `async`).
- `tests/e2e/smoke.spec.ts` (alterado): `/` sem rótulo de exemplo. `tests/e2e/today.spec.ts` (novo): CA15, limpando as posições que criar.
- Documentação: `docs/arquitetura/api.md` (resposta de `GET /api/hoje`), `docs/dominio/glossario.md` (seção da SPEC-48) e a story nova `docs/stories/4.5.tela-hoje-conclusao-bloqueios-e-datas.story.md`, a partir de `_modelo.story.md`.

**Dados:** nenhuma tabela nem migração. Lê `positions`, a série da Selic, `preferences` e `month_closes` (da #47).

**Interfaces:**
- `GET /api/hoje` → 200:
  ```json
  {
    "competence": "2026-11",
    "end": "2026-10",
    "completion": { "key": "contribution", "params": { "contributionCents": 500000 } },
    "blockers": [],
    "warnings": ["stale-positions"],
    "totalCents": 12000000,
    "window": { "month": 1, "of": 36 },
    "blocks": [
      { "id": "anchor", "currentWeight": 0.381, "targetWeight": 0.4 }
    ],
    "signal": {
      "state": "inside",
      "lastChange": "2026-09-17",
      "changePp": -0.25,
      "monthsSince": 1
    },
    "selicLastDate": "2026-10-31",
    "nextCopom": { "start": "2026-12-08", "end": "2026-12-09" },
    "nextRebalancing": "2026-12",
    "hasPositions": true
  }
  ```
  - `completion`: o `MonthCompletion` do núcleo, como está.
  - `window`: `null` antes da janela.
  - `blocks`: as quatro linhas na ordem de `BLOCK_ORDER`, ou `null` com total 0. Os `id` são os `BlockId` do núcleo.
  - `signal.state`: `"inside"`, `"outside"` ou `"unavailable"` (série sem cobrir `fim`; os outros campos vêm `null`).
  - `selicLastDate`: data do último ponto da série, ou `null` com a série vazia.
  - `nextCopom`: `null` depois da última reunião cadastrada.
- Nomes novos (glossário): tela Hoje `TodayPage` (já existe); dados da Hoje `TodayView` / `buildToday`; `getToday` (já no glossário) / `handleGetToday`; `loadSessionToday`; há fechamento ativo `hasActiveClose`; último dado da Selic `selicLastDate`; próximo Copom `nextCopom`; próximo rebalanceamento `nextRebalancing` (já no núcleo).

**Decisões:**
- Frase e bloqueios vindos de `monthCompletion` e `planBlockers` do núcleo (#19) (recomendação da triagem) — RN-23 e RN-25 já estão implementadas e testadas lá. Alternativa descartada: remontar a frase na rota, o que duplicaria regra fora do núcleo.
- Rota `GET /api/hoje` com conclusão, bloqueios, patrimônio, blocos, sinal e datas, como prevê `docs/arquitetura/api.md` (recomendação da triagem). A página não faz fetch da própria rota: usa `loadSessionToday`, que chama o mesmo `buildToday` do handler, o padrão já usado em `/plano` e `/carteira`. Alternativa descartada: a página chamar o núcleo direto, que divergiria do mapa de rotas e duplicaria a montagem.
- A frase do bloqueio ocupa o lugar da conclusão (recomendação da triagem). Para `no-positions`, a ação leva a `/carteira/posicoes`. Para `stale-selic` não há link: o app não tem tela de frescor e o usuário não tem o que fazer além de esperar o job diário. Por isso o "ver o frescor" da recomendação vira a data do último dado no próprio apoio. Alternativa descartada: um link para `/sinais`, tela que ainda mostra dados de exemplo até a #49.
- Textos de borda não previstos em RN-25, para você confirmar: "Nenhuma ordem." num rebalanceamento sem ordens executáveis (no lugar de "0 ordens"), "1 ordem." no singular e "Nada a aplicar. Nenhuma venda." com aporte padrão 0 (no lugar de "Aplicar R$ 0"). Alternativa descartada: o texto literal de RN-25 nesses casos.
- Justificativa do sinal em uma frase, com o mês da última mudança e, quando fora, o plano em que o bloco volta (`M + 4`) — RF-04 pede o estado em uma frase, e a data de volta é a dúvida natural. Alternativa descartada: só "Brasil dentro." ou "Brasil fora.", sem justificativa, contra `docs/ux` ("com uma frase de justificativa").
- Avisos de posições antigas e sem classe também na Hoje, com os textos do Plano — a Hoje é a porta de entrada da rotina mensal (`docs/ux`, "Fluxo do mês"), e RN-23 diz que eles geram aviso. Alternativa descartada: avisar só no Plano.
- "R$ 5.000" sem centavos na frase, como no exemplo de RN-25 e em `docs/produto/linguagem-e-avisos.md`; com centavos, o valor completo, para não arredondar dinheiro. Alternativa descartada: `formatBRL` sempre com ",00".
- Reunião em andamento marcada com " · em andamento", e "sem data cadastrada" depois do fim do calendário — `nextMeeting` devolve a reunião em curso e lança erro depois da última, e a tela não pode quebrar nem inventar data. Alternativa descartada: pular para a reunião seguinte no dia da reunião.
- A tela fica sem `ExampleNotice`, e a competência do cabeçalho continua de exemplo — trocar o cabeçalho mexe em todas as telas e fica para quando as outras saírem do exemplo. Alternativa descartada: trocar o cabeçalho aqui, o que aumentaria o escopo.

**Fontes da documentação:**
- next 16.4.6 — doc local `node_modules/next/dist/docs/01-app/03-api-reference/03-file-conventions/route.md` (handler `GET(request: Request)`).
- zod 4.6.7 — não verificada; segue `apps/web/src/server/contracts/plan.ts`.
- react 19 — não verificada; componente de servidor `async`, como `carteira/page.tsx`.
- gh 2.105.0 — nenhum comando do `gh` no desenho técnico.

**ADR:** nenhum.

## Testes
- `server/today/today.test.ts`: CA3, CA4, CA6 (limite do último dia), CA8, CA9 (dados), CA10 (estado e campos), CA11 (escolha da reunião, em andamento, fim do calendário) e CA12, com `now`, série e calendário fixos; nomes citam RN-04, RN-06, RN-18, RN-23 e RN-25.
- `server/today/handlers.test.ts`: CA13, com deps falsas e `log` espião.
- `app/(app)/today-text.test.ts`: os textos de CA1, CA2, CA6, CA10 e CA11 (formatos de data do Copom).
- `lib/format.test.ts`: `formatBRLShort`.
- `app/(app)/page.test.tsx`: CA1, CA4, CA5, CA6, CA7, CA9 e CA14 na página, com `loadSessionToday` simulado. `headings.test.tsx` atualizado.
- `tests/e2e/today.spec.ts`: CA15. `tests/e2e/smoke.spec.ts`: CA14.
- Comandos: `make test`, `make lint`, `make e2e`.

## Passos de produção
nenhum

## Riscos e dúvidas
- Depende da #47 (fechamento do mês), ainda aberta: `month_closes`, `findActive` e o `existingClose` de `buildPlanSimulation`. A implementação só começa depois que a #47 entrar na `main`. Se a interface do repositório mudar lá, o `TodayDeps` acompanha.
- O e2e grava posições na base do e2e. O `today.spec.ts` precisa limpá-las para não quebrar o caso "sem posições" dele mesmo e os outros specs, e precisa começar sem fechamento ativo (o `month-close.spec.ts` da #47 limpa os dele).
- `config/copom.json` só vai até 2027-12-08. Depois disso a linha mostra "sem data cadastrada" até alguém atualizar o calendário (a revisão de dezembro já está anotada no próprio arquivo).

## Histórico
- 2026-11-23: criação.
- 2026-11-23: aprovada pelo usuário (label `spec-aprovada`).
