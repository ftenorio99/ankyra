# SPEC-49: adiciona a tela Sinais com justificativa, histórico e simulação

**Issue:** #49 · **PRD:** F4 (RF-30, RF-31, RF-32, RF-33, RF-35) · **Classe:** implementacao-simples · **Tamanho:** M
**Status:** aprovada · **Atualizada em:** 2026-11-23

## Contexto
A F4 pede que o usuário veja o estado do sinal dos juros e o porquê (RF-30, RN-04), a regra em três passos (RF-31), as últimas decisões da Selic e a próxima reunião (RF-32), a simulação "e se o Copom subir?" (RF-33, RN-22) e o aviso de mudança da Selic depois do fechamento (RF-35, RN-21). O núcleo já tem `cycleState`, `effectiveWeights`, `changeAfterClose` e `simulateChange` (#15), `nextMeeting` e `loadCopomCalendar` (#23) e `computePlan` e `groupByClass`. A série da Selic é gravada pela #21, e as posições existem desde a #44. Hoje a tela `/sinais` mostra só dados de exemplo (`EXAMPLE_SIGNAL`, em `apps/web/src/example-data/signal.ts`) com o rótulo "valores de exemplo".

## Objetivo
A tela `/sinais` mostra o sinal dos juros real do usuário: conclusão, justificativa, aviso de RN-21, a regra, as últimas decisões do Copom, a próxima reunião e a simulação de uma alta na próxima reunião, sem gravar nada e sem nenhum dado de exemplo.

## Comportamento esperado

**Meses e datas.** `hoje` = data civil de agora em `America/Sao_Paulo`; `fim` = `planEnd(now)` (`apps/web/src/server/plan/simulation.ts`), o mês anterior ao de `hoje` (RN-03); `alvo` = `fim + 1`. Estado = `cycleState(série, fim)`; estado anterior = `cycleState(série, fim − 1).state`.

**Série desatualizada (RN-23).** A série cobre `fim` quando o último ponto tem data ≥ último dia de `fim` (mesma regra de `planBlockers` e de `buildPortfolio`). Sem cobrir (inclusive série vazia):
- a abertura mostra o rótulo "Sinal dos juros" e só a frase "Os juros estão desatualizados. O sinal volta quando a série da Selic cobrir <`fim` por extenso, ex.: "outubro de 2026">." Sem conclusão, justificativa, aviso de RN-21 nem link de simulação;
- as seções "A regra", "Selic recente" e "O que o mercado espera" aparecem normalmente.

Posições não bloqueiam a tela: o sinal não depende delas. Só o valor da simulação depende.

**Abertura (série em dia).** Rótulo "Sinal dos juros", conclusão (primeira frase grande, resto em seguida, componente `Conclusion`), justificativa, aviso de RN-21 quando houver e o link de simulação.

| Estado anterior → estado | Conclusão |
|---|---|
| dentro → dentro | "Nada a fazer. O bloco Brasil fica." |
| fora → dentro | "Brasil volta. O plano deste mês rebalanceia a carteira." |
| dentro → fora | "Brasil sai. O plano deste mês leva o bloco para a Âncora." |
| fora → fora | "Brasil continua fora. O valor fica na Âncora." |

Justificativa (RF-30), com `lastChange` e `changePp` do estado; `X` = `|changePp|` com duas casas e vírgula (ex.: "0,25"); data em `formatCivilDate`:

| Situação | Justificativa |
|---|---|
| `lastChange` nulo | "Não há mudança da meta Selic na série gravada." |
| `changePp < 0` | "A última mudança da Selic foi um corte de X pp, em <data>." |
| `changePp > 0` e estado fora | "A última mudança da Selic foi uma alta de X pp, em <data>. O bloco volta no fechamento de <mês de `lastChange` + 3 por extenso, sem ano>, se não houver nova alta." |
| `changePp > 0` e estado dentro | "A última mudança da Selic foi uma alta de X pp, em <data>, e já passaram os dois meses seguintes." |

**Aviso de RN-21.** `changeAfterClose(série, fim)` não nulo: abaixo da justificativa, "A Selic mudou em <data> (<alta | corte> de X pp). A regra será reavaliada no fechamento de <`alvo` por extenso, sem ano>. O plano deste mês não muda." Uma mudança com data igual ao último dia de `fim` já entrou no fechamento e não gera aviso (comportamento do núcleo).

**A regra (RF-31).** Lista numerada, fixa, com o texto atual de `EXAMPLE_SIGNAL.rule`:
1. "Se o Copom sobe a Selic, o bloco Brasil sai da carteira e o valor vai para a Âncora."
2. "O bloco fica fora no mês da alta e nos dois meses seguintes."
3. "Sem nova alta nesse prazo, ou com um corte, o bloco volta."

**Selic recente (RF-32).**
- As 3 últimas reuniões de `config/copom.json` com `end < hoje` (uma reunião em andamento ainda não decidiu), da mais antiga para a mais recente. Rótulo: "Reunião de <dias>"; valor: a decisão.
- Decisão de uma reunião, por `meetingDecision(série, reunião)` no núcleo (`Y` = meta com duas casas, ex.: "14,75%"):

  | Situação na série | Decisão | Texto |
  |---|---|---|
  | Primeira mudança com data em `(end, end + 7 dias]` é alta | `rise` | "alta de X pp, para Y" |
  | Idem, corte | `cut` | "corte de X pp, para Y" |
  | Nenhuma mudança nessa janela e a série tem ponto com data > `end` | `hold` | "manutenção em Y" (Y = valor do último ponto com data ≤ `end`) |
  | A série não tem ponto com data > `end`, ou não tem ponto com data ≤ `end` | `pending` | "aguardando o dado do Banco Central" |

  A janela é inclusiva nos 7 dias depois de `end` e exclui o próprio `end`, porque a nova meta passa a valer depois da reunião (RN-04: a data é a da série).
- Menos de 3 reuniões passadas no calendário: mostra as que houver. Nenhuma: a frase "Nenhuma reunião anterior no calendário."
- Linha final "Próxima reunião": `nextMeeting(calendário, hoje)`. Formato dos dias, igual ao da SPEC-48: mesmo mês "8 e 9 de dez 2026"; meses diferentes no mesmo ano "31 de mar e 1 de abr 2027"; anos diferentes "31 de dez 2026 e 1 de jan 2027"; um dia só "8 de dez 2026". Reunião em andamento (`start ≤ hoje ≤ end`) acrescenta " · em andamento". Depois da última reunião cadastrada (`NoUpcomingMeetingError`): "sem data cadastrada".

**Simulação (RF-33, RN-22).**
- Link, como botão com aparência de link: "E se o Copom subir em <mês do `end` da próxima reunião por extenso, sem ano>?" (ex.: "E se o Copom subir em dezembro?"). Aparece só com a série em dia e com próxima reunião cadastrada.
- Alta hipotética: `+0,25` pp com data `end + 1 dia` da próxima reunião. Série simulada = `simulateChange(série, { date, changePp: 0.25 })`. `m` = mês da data hipotética (uma reunião que termina no último dia do mês leva `m` ao mês seguinte).
- Meses fora: a partir de `m`, os meses consecutivos com `cycleState(série simulada, mês).state === "outside"` (esperado: `m`, `m + 1`, `m + 2`); mês de volta = o primeiro mês depois deles.
- Valor para a Âncora: `computePlan` com `current` = `groupByClass(posições).byClass`, `contribution: 0`, `weights: effectiveWeights(metodologia, "outside")`, `kind: "rebalance"` e `DEFAULT_PLAN_PREFERENCES`; valor = −(soma de `computed` das classes de `brazilBlock`), que é igual à soma do valor atual dessas classes. Com essa soma igual a zero, o valor é 0 sem chamar `computePlan`.
- O clique troca a abertura, no cliente, pela simulação. Nada é gravado nem enviado ao servidor:
  1. Rótulo "Simulação".
  2. Conclusão: "Brasil fora de <`m`> a <último mês fora>." (meses por extenso, sem ano; com anos diferentes, cada mês com o ano: "dezembro de 2026 a fevereiro de 2027").
  3. Apoio: "Com uma alta de 0,25 pp em <data hipotética>, o bloco Brasil sai no fechamento de <`m`> e volta no de <mês de volta>, se não houver nova alta."
  4. Valor, conforme as posições:

     | Situação | Texto |
     |---|---|
     | Nenhuma posição | "Informe suas posições para ver quanto iria para a Âncora →", link para `/carteira/posicoes` (recomendação da triagem) |
     | Valor > 0 | "Iriam <`formatBRL`> do bloco Brasil para a Âncora, pelos valores atuais das suas posições." |
     | Valor = 0 (há posições, nenhuma no bloco Brasil) | "Hoje não há valor no bloco Brasil para mover." |
  5. "É uma simulação. Nada foi gravado."
  6. Botão com aparência de link "Voltar ao sinal atual", que devolve a abertura do estado real.
- As outras seções não mudam durante a simulação.

**O que o mercado espera.** Fica como está hoje (dois `NO_DATA` e a nota do Focus); os números são da #55.

**Sem dado de exemplo.** A tela sai sem `ExampleNotice` e sem importar `EXAMPLE_SIGNAL`. `apps/web/src/example-data/signal.ts` continua, porque a tela Hoje ainda o usa (#48).

## Critérios de aceite
| ID | Critério | Verificação |
|---|---|---|
| CA1 | `buildSignalView` com a série do vetor S6 (corte de 0,25 em 17/09/2026) e `now` em 2026-11-23: estado `inside`, estado anterior `inside`, conclusão "Nada a fazer. O bloco Brasil fica." e justificativa "A última mudança da Selic foi um corte de 0,25 pp, em 17 de set 2026." Nome do teste cita RN-04. | unitário |
| CA2 | As quatro linhas da tabela de conclusão: com séries de teste que produzem dentro→dentro, fora→dentro, dentro→fora e fora→fora entre `fim − 1` e `fim`, a conclusão é a da linha correspondente. Nome cita RN-04. | unitário |
| CA3 | Justificativa: alta em 2026-09-10 com `fim` 2026-10 → estado fora e "… O bloco volta no fechamento de dezembro, se não houver nova alta."; a mesma alta com `fim` 2026-12 (n = 3) → dentro e "… e já passaram os dois meses seguintes."; série sem mudança → "Não há mudança da meta Selic na série gravada." Nome cita RN-04. | unitário |
| CA4 | Série desatualizada: com o último ponto em 2026-10-30 e `now` em 2026-11-23, a vista sai como desatualizada, e a página mostra "Os juros estão desatualizados. O sinal volta quando a série da Selic cobrir outubro de 2026.", sem conclusão, aviso nem link de simulação, com "A regra" e "Selic recente" visíveis. Com o último ponto em 2026-10-31, a vista sai em dia. Série vazia: desatualizada. Nome cita RN-23. | unitário (vista e página) |
| CA5 | Aviso de RN-21: com `fim` 2026-10 e uma alta em 2026-11-05, a vista traz o aviso e a página mostra "A Selic mudou em 5 de nov 2026 (alta de 0,25 pp). A regra será reavaliada no fechamento de novembro. O plano deste mês não muda."; o estado continua o de `fim`. Com a mudança em 2026-10-31 (último dia de `fim`), não há aviso. Nome cita RN-21. | unitário |
| CA6 | `meetingDecision`: mudança no dia `end + 1` → `rise`/`cut` com `changePp` e o valor novo; mudança em `end + 7` conta; mudança em `end + 8` não conta (sai `hold` se a série cobre `end + 1`); série que termina em `end` → `pending`; série que começa depois de `end` → `pending`; o próprio `end` com mudança não conta como decisão daquela reunião. | unitário (`packages/core`) |
| CA7 | "Selic recente" com `hoje` 2026-11-23 e o `config/copom.json` real: as reuniões de 4 e 5 de ago, 15 e 16 de set e 3 e 4 de nov 2026, nessa ordem, com os textos da decisão; "Próxima reunião" "8 e 9 de dez 2026". Com `hoje` 2026-12-09: a de 8 e 9 de dez fica fora das passadas e a próxima reunião sai "8 e 9 de dez 2026 · em andamento". Depois da última reunião cadastrada: "sem data cadastrada", sem erro e sem link de simulação. Calendário de teste com uma só reunião passada: uma linha; sem reunião passada: "Nenhuma reunião anterior no calendário." | unitário |
| CA8 | Formato dos dias da reunião: mesmo mês, meses diferentes no mesmo ano, anos diferentes e um dia só, como no "Comportamento esperado". | unitário |
| CA9 | Simulação com a série S6, `hoje` 2026-11-23 e a próxima reunião 8–9/12/2026: data hipotética 2026-12-10, meses fora dezembro a fevereiro, mês de volta março; link "E se o Copom subir em dezembro?", conclusão "Brasil fora de dezembro de 2026 a fevereiro de 2027." e apoio "Com uma alta de 0,25 pp em 10 de dez 2026, o bloco Brasil sai no fechamento de dezembro e volta no de março, se não houver nova alta." (vetor S8). Nome cita RN-22. | unitário |
| CA10 | Reunião de teste que termina no último dia do mês (ex.: 2027-03-30 e 2027-03-31): data hipotética 2027-04-01 e `m` = abril; o link continua com o mês do `end` ("março"). Nome cita RN-22. | unitário |
| CA11 | Valor da simulação: com a carteira do vetor V2 (`docs/dominio/vetores-de-teste.md`), o valor é igual à soma das posições das classes de `brazilBlock` e igual a −(soma de `computed` dessas classes em `computePlan`); com posições só fora do bloco Brasil, valor 0; sem posições, a vista marca "sem posições". Nome cita RN-22. | unitário |
| CA12 | A simulação não altera a série original (mesmo conteúdo antes e depois) e a página não faz nenhuma requisição ao abrir nem ao fechar a simulação. | unitário (vista e componente, com `fetch` espião) |
| CA13 | Componente: clicar em "E se o Copom subir em dezembro?" troca a abertura pela simulação (rótulo "Simulação", conclusão, apoio, valor e "É uma simulação. Nada foi gravado."); os três textos de valor da tabela aparecem conforme o caso, com o link para `/carteira/posicoes` sem posições; "Voltar ao sinal atual" devolve a conclusão real. | unitário (componente) |
| CA14 | A página não mostra "valores de exemplo" nem importa `EXAMPLE_SIGNAL`; mostra "A regra" com os três passos e "O que o mercado espera" com a nota do Focus. | unitário (página, com o carregador simulado) |
| CA15 | Ponta a ponta: com uma série da Selic que cobre `fim` gravada na base do e2e e posições gravadas, abrir `/sinais`, ver a conclusão real, clicar no link de simulação, ver o valor em reais para a Âncora e voltar ao sinal atual; nos temas claro e escuro. | e2e (`make e2e`) |
| CA16 | `make lint` e `make test` verdes, `make e2e` verde. | CI e local |

## Fora de escopo
- Focus e termômetros (RF-34, RF-36): #55. A seção "O que o mercado espera" fica com os traços.
- Tela Hoje com o sinal real: #48.
- Rotas `GET /api/sinais` e `POST /api/sinais/simular` de `docs/arquitetura/api.md`: a tela não precisa delas, e elas ficam como estão no documento até uma issue que as consuma.
- Escolher o tamanho da alta simulada ou simular um corte.
- Usar o fechamento gravado (#47) como referência do aviso de RN-21.

## Desenho técnico
**Arquivos e módulos:**
- `packages/core/src/signal.ts` (alterado): `meetingDecision(selicSeries, meeting)` e o tipo `MeetingDecision`; exportados em `packages/core/src/index.ts`. Teste em `packages/core/test/signal.test.ts` (CA6).
- `apps/web/src/server/signal/copom-calendar.ts` (novo): `copomCalendar`, o `config/copom.json` passado por `loadCopomCalendar` no carregamento do módulo (o mesmo padrão do `methodologyJson` em `simulation.ts`).
- `apps/web/src/server/signal/signal-view.ts` (novo): `buildSignalView(input)`, sem I/O e sem relógio. Entrada: `{ positions: PlanPosition[], series, calendar, now }`. Usa só funções de `@ankyra/core` e `planEnd`; nenhum cálculo financeiro no app.
- `apps/web/src/server/signal/session-signal.ts` (novo): `loadSessionSignal(now?)`, que lê a sessão (redireciona para `/entrar` sem ela, como `loadSessionPlan`), `listPositions` e `readSelicSeries` e chama `buildSignalView`.
- `apps/web/src/app/(app)/sinais/page.tsx` (alterado): componente de servidor; lê `loadSessionSignal` e monta as seções; tira `ExampleNotice` e `EXAMPLE_SIGNAL`.
- `apps/web/src/app/(app)/sinais/signal-opening.tsx` (novo, cliente): a abertura real e a simulação, com a troca entre as duas.
- `apps/web/src/app/(app)/sinais/signal-text.ts` (novo): os textos das tabelas acima (conclusão, justificativa, aviso, decisão, simulação, regra).
- `apps/web/src/lib/format.ts` (alterado): `formatMonthLong(competence, { withYear })` ("dezembro" / "dezembro de 2026"), `formatPp(value)` ("0,25") e `formatSelicRate(value)` ("14,75%"); `competenceInFull` de `apps/web/src/app/(app)/plano/plan-text.ts` passa a usar `formatMonthLong`, sem mudar o texto. Formato dos dias da reunião: se a `main` já tiver o formatador da SPEC-48 (`copomText`), reusá-lo; senão, criar `formatMeetingDays(meeting)` em `lib/format.ts` e a #48 reusa.
- Testes ao lado de cada arquivo; `apps/web/src/app/(app)/sinais/page.test.tsx` reescrito; `tests/e2e/signals.spec.ts` (novo), usando `tests/e2e/helpers/selic.ts`.
- `docs/dominio/glossario.md`: seção da SPEC-49 com os nomes abaixo.

**Dados:** nenhuma tabela nova nem migração. Lê `positions` e `selic_target`; o calendário vem de `config/copom.json`.

**Interfaces:**
- `meetingDecision(series: SelicSeries, meeting: CopomMeeting): MeetingDecision`, com `MeetingDecision = { kind: "rise" | "cut", date: CivilDate, changePp: number, value: number } | { kind: "hold", value: number } | { kind: "pending" }`.
- `buildSignalView(input): SignalView`:
  ```ts
  type SignalView = {
    end: Competence;
    calendar: { recent: { meeting: CopomMeeting; decision: MeetingDecision }[];
                next: CopomMeeting | null; nextInProgress: boolean };
  } & (
    | { status: "stale" }
    | { status: "ready";
        state: CycleState; previousState: SignalState;
        changeAfterClose: SelicChange | null;
        simulation: SignalSimulation | null; // null sem próxima reunião
      }
  );
  type SignalSimulation = {
    meeting: CopomMeeting; date: CivilDate; changePp: 0.25;
    outsideFrom: Competence; outsideTo: Competence; returnsIn: Competence;
    amountToAnchorCents: number | null; // null sem posições
  };
  ```
- Nomes novos (glossário): vista do sinal `SignalView` / `buildSignalView` / `loadSessionSignal`; decisão da reunião `MeetingDecision` / `meetingDecision` (`rise`, `cut`, `hold`, `pending`); simulação do sinal `SignalSimulation`; valor para a Âncora `amountToAnchorCents`; abertura do sinal `SignalOpening`; calendário do Copom carregado `copomCalendar`.

**Decisões:**
- Alta hipotética de +0,25 pp, sem escolha do usuário (recomendação da triagem), com a data no dia seguinte ao último dia da próxima reunião. A triagem falava no próprio último dia, mas o vetor S8 que ela cita usa 10/12/2026 para a reunião de 8 e 9 de dezembro, e RN-04 conta a data em que a meta passa a valer; a ordem de verdade põe os vetores acima da triagem. Alternativa descartada: deixar o usuário escolher o valor.
- Aviso de RN-21 com `end = planEnd(now)` (recomendação da triagem), a mesma janela do plano. Alternativa descartada: esperar a #47 e usar o último fechamento gravado.
- Sem posições, a simulação mostra o novo estado e o link para cadastrar posições, sem valor (recomendação da triagem). Alternativa descartada: esconder o link da simulação.
- Série desatualizada troca a abertura pela mensagem de juros desatualizados (recomendação da triagem); a regra, o histórico e a próxima reunião continuam, porque não dependem de a série cobrir `fim`. Alternativa descartada: mostrar o último estado conhecido com um aviso.
- A simulação é calculada no servidor, na renderização, com `simulateChange`, `cycleState`, `effectiveWeights` e `computePlan`, e o cliente só troca a abertura, sem rota nem gravação (recomendação da triagem, com o cálculo no servidor). Levar a série e as posições ao cliente para calcular lá não traria nada, porque a alta hipotética é uma só. Alternativa descartada: rota `POST /api/sinais/simular`.
- Valor para a Âncora pelo `computePlan` em rebalanceamento com aporte zero e pesos de fora, como pede RN-22 ("aplica RN-04 a RN-07"), conferido contra a soma das classes do bloco Brasil. Alternativa descartada: só somar as posições, que dá o mesmo número sem passar pela regra.
- A decisão de cada reunião é uma função do núcleo (`meetingDecision`), porque lê a série e aplica regra de domínio, e o cálculo mora em `packages/core`. Janela de 7 dias depois do fim da reunião, para cobrir feriado entre o fim da reunião e a data em que a meta passa a valer. Alternativa descartada: comparar só o dia seguinte ao fim, que daria "manutenção" errada com feriado.
- 3 reuniões em "Selic recente", com alta, corte e manutenção, e a meta resultante. Alternativa descartada: só as mudanças da série, que esconde as manutenções que a UX pede.
- Textos da conclusão em quatro casos, conforme o estado anterior e o atual, porque uma troca de estado muda o plano do mês (RN-06) e "Nada a fazer" seria falso nela. Alternativa descartada: só "Brasil dentro" e "Brasil fora".

**Fontes da documentação:**
- next 16.4.6 — doc local em `node_modules/next/dist/docs/` (componentes de servidor e de cliente); segue o padrão já usado em `apps/web/src/app/(app)/plano/page.tsx`.
- react 19.3.1 — não verificada (`useState` para a troca da abertura).
- gh 2.105.0 — nenhum comando do `gh` no desenho técnico.

**ADR:** nenhum.

## Testes
- `packages/core/test/signal.test.ts`: CA6.
- `apps/web/src/server/signal/signal-view.test.ts`: CA1 a CA5, CA7, CA9 a CA12, com `now`, série e calendário fixos; nomes citam RN-04, RN-21, RN-22 e RN-23.
- `apps/web/src/lib/format.test.ts`: CA8 e os novos formatadores.
- `apps/web/src/app/(app)/sinais/signal-text.test.ts`: os textos das tabelas (CA2, CA3, CA5, CA7, CA9).
- `apps/web/src/app/(app)/sinais/signal-opening.test.tsx`: CA12 (sem requisição) e CA13.
- `apps/web/src/app/(app)/sinais/page.test.tsx`: CA4 (página) e CA14, com `loadSessionSignal` simulado.
- `tests/e2e/signals.spec.ts`: CA15.
- Comandos: `make test`, `make lint`, `make e2e`.

## Passos de produção
nenhum

## Riscos e dúvidas
- A #48 também formata a próxima reunião; quem entrar depois reusa o formatador do outro (ver "Arquivos e módulos").
- `config/copom.json` vai até 2027-12-08; depois disso a tela mostra "sem data cadastrada" e esconde a simulação até alguém atualizar o calendário.
- Na virada do mês, `fim` muda e a série pode deixar de cobrir: a tela mostra juros desatualizados até o job da Selic rodar (RN-23).

## Histórico
- 2026-11-23: criação.
- 2026-11-24: aprovada pelo usuário (label `spec-aprovada`).
