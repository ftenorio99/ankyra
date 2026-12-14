# SPEC-118: feat: adiciona a tela Finanças com obrigações, estado e alertas

**Issue:** #118 · **PRD:** RF-74 (RN-28, RN-30; RF-71, RF-72 e RF-73 visíveis; RNF-06, RNF-07) · **Fonte do escopo:** `docs/stories/9.6.tela-financas-obrigacoes-estado-e-alertas.story.md` · **Classe:** implementacao-complexa · **Tamanho:** G
**Status:** pronta · **Atualizada em:** 2026-12-13 · **Depende de:** #115 (cartões e obrigações), #116 (empréstimos), #117 (fluxo do mês); usa também #113 (caixa, `loadFinances`, `/api/financas`, estado por recurso) e #114 (aporte sugerido), que entram antes no merge

## Contexto

As SPEC-113 a 117 entregam os dados da saúde financeira sem tela própria. Pelo contrato do épico (`specs/epico-9-contrato.md`), a página `/financas` nasce aqui. O serviço `loadFinances(db, userId, { environment, now })` (`apps/web/src/server/finances/service.ts`) já devolve, quando esta spec entrar, estes blocos de `FinancesDto` (tipos em `apps/web/src/server/contracts/finances.ts`):

| Bloco | Spec | Campos usados aqui |
|---|---|---|
| `caixa` | 113 | `totalCents`, `syncedAt`, `stale`, `accounts` (quantas contas entraram no total de RN-26) |
| `cartoes` | 115 | `items[]`: `id`, `name`, `openBillCents`, `creditLimitCents`, `usageBasisPoints` (`8000` = 80,00%, arredondado para baixo), `dueDate`, `state`, `observedAt` |
| `obrigacoes` | 115, 116 | `considered`, `dueTotalCents`, `incomplete`, `items[]`: `source` (`credit_card` ou `loan`), `name`, `amountCents`, `dueDate`, `state`. A lista já exclui `settled` e as faturas zeradas |
| `emprestimos` | 116 | `state` (`unavailable`, `none`, `complete`, `incomplete`), `notice`, `authorizationNeeded`, `syncedAt`, `totalOutstandingCents`, `totalInstallmentCents` (soma das parcelas dos não quitados; `null` se algum não tem parcela), `incompleteCount`, `items[]` |
| `mes` | 117 | `current` e `previous`: `competence`, `inflowCents`, `outflowCents`, `resultCents`, `accounts`, `syncedAt`; `null` quando nenhuma conta tem total na competência |

Os estados de obrigação são `overdue | upcoming | future | no_date | settled` (SPEC-115). O estado de cada recurso por conexão está nas colunas `accounts_status`, `credit_cards_status`, `loans_status` e `transactions_status` (`ok`, `not_authorized`, `failed` ou nulo), expostas no `ConnectionDto`.

Falta o que RN-30 pede: o estado da saúde financeira (Estável, Atenção, Incompleto) e os sete alertas, calculados em `packages/core`, e uma tela que reúna tudo. O mapa de telas (`docs/ux/telas-e-navegacao.md`, seção Finanças) já define a rota, as seis seções e o acesso pelo link "Finanças →" em Hoje e na Carteira, fora da navegação principal. Os alertas descrevem fatos e nunca dizem o que fazer (ADR 0008, ADR 0011, `linguagem-e-avisos.md`). Os limites de 80% e 30% são valores iniciais do ADR 0011: ficam no código, fora de `config/metodologia-v1.json`, porque não entram no plano.

As SPEC-115, 116 e 117 adiaram para cá os critérios visuais das stories 9.3, 9.4 e 9.5 (lista em "Comportamento esperado", item 9).

**Sistema anterior** (`financial-health-rules.ts` e a tela `saude-financeira`): referência só de conteúdo. O visual segue `DESIGN.md`.

## Objetivo

1. Calcular em `packages/core/src/financial-health.ts` o estado e os sete alertas de RN-30, com gravidade, a partir dos blocos que `loadFinances` já monta.
2. Acrescentar o bloco `estado` ao `FinancesDto` e a `GET /api/financas`.
3. Criar a tela `/financas` com as seções do mapa de telas, nos temas claro e escuro, de 360 px a desktop, com contraste AA e navegável por teclado.
4. Pôr o link "Finanças →" em Hoje e na Carteira.

## Comportamento esperado

1. **Núcleo (`packages/core/src/financial-health.ts`, novo; RN-30).** Puro: sem `Date`, relógio, rede, banco ou texto de interface. Nomes:
   - `type FinancialHealthState = "stable" | "attention" | "incomplete"` (Estável, Atenção, Incompleto).
   - `type AlertSeverity = "high" | "medium" | "info"` (Alta, Média, Informativa).
   - `type HealthAlertCode`, na ordem da tabela de RN-30 (constante `HEALTH_ALERT_ORDER`):

     | Código | Alerta de RN-30 | Gravidade |
     |---|---|---|
     | `cash_below_obligations` | Caixa não cobre as obrigações | `high` |
     | `liquidity_unknown` | Liquidez não calculada | `medium` |
     | `outflow_exceeds_inflow` | Saídas maiores que entradas | `medium` |
     | `high_card_usage` | Cartão com uso alto | `medium` |
     | `installments_weigh_on_inflow` | Parcelas pesam nas entradas | `medium` |
     | `loan_incomplete` | Empréstimo com dados incompletos | `medium` |
     | `card_bill_due` | Fatura a vencer | `info` |

   - Constantes: `HIGH_CARD_USAGE_BASIS_POINTS = 8000` e `INSTALLMENTS_INFLOW_SHARE_BASIS_POINTS = 3000`.
   - Entrada (`FinancialHealthInput`), montada pelo serviço com os blocos do DTO:
     ```ts
     type FinancialHealthInput = {
       cash: { accounts: number; totalCents: Cents };            // caixa
       obligations: {                                            // obrigacoes
         considered: boolean;
         dueTotalCents: Cents | null;
         incomplete: boolean;
         items: ReadonlyArray<{ source: ObligationSource; state: ObligationState; dueDate: CivilDate | null }>;
       };
       cards: ReadonlyArray<{ usageBasisPoints: number | null }>; // cartoes.items
       loans: { incompleteCount: number; totalInstallmentCents: Cents | null }; // emprestimos
       month: { inflowCents: Cents; outflowCents: Cents; resultCents: number } | null; // mes.current
     };
     ```
   - Saída: `financialHealth(input) → { state: FinancialHealthState; alerts: HealthAlert[] }`. Cada `HealthAlert` é `{ code, severity, facts }`, com `facts` por código (união discriminada, só números, contagens e datas, para o texto ser montado fora do núcleo).
   - **Condições exatas.** Cada alerta aparece nestas condições e só nelas:

     | Código | Condição sobre a entrada | `facts` |
     |---|---|---|
     | `cash_below_obligations` | `cash.accounts > 0` **e** `obligations.dueTotalCents !== null` **e** `cash.totalCents < obligations.dueTotalCents`. Vale também com `incomplete = true`, porque o total conhecido já é um piso do total real. Caixa igual ao total não alerta | `{ cashCents, dueTotalCents, shortfallCents }` (`shortfall = due − cash`) |
     | `liquidity_unknown` | `cash.accounts === 0` (falta saldo) **ou** `obligations.incomplete === true` (falta o valor de alguma obrigação vencida ou próxima) | `{ missingCash: boolean, missingObligationValue: boolean }` |
     | `outflow_exceeds_inflow` | `month !== null` **e** `month.resultCents < 0`. Resultado zero não alerta | `{ resultCents }` |
     | `high_card_usage` | Algum cartão com `usageBasisPoints !== null` **e** `usageBasisPoints >= 8000`. Exatamente 8000 (80,00%) alerta; 7999 não. Uso nulo ("não informado") nunca alerta | `{ count, highestBasisPoints }` |
     | `installments_weigh_on_inflow` | `loans.totalInstallmentCents !== null` **e** `> 0`, **e** `month !== null` **e** `month.inflowCents > 0`, **e** `totalInstallmentCents × 10000 >= inflowCents × 3000`, calculado com `BigInt`. Exatamente 30% alerta; um centavo abaixo não | `{ installmentCents, inflowCents, shareBasisPoints }` (`floor(parcelas × 10000 ÷ entradas)`) |
     | `loan_incomplete` | `loans.incompleteCount > 0` | `{ count }` |
     | `card_bill_due` | Algum item de `obligations.items` com `source === "credit_card"` e `state === "upcoming"` | `{ count, earliestDueDate }` |

   - **Ordem dos alertas:** por gravidade (`high`, `medium`, `info`) e, na mesma gravidade, pela ordem de `HEALTH_ALERT_ORDER`. O primeiro é o "mais grave".
   - **Estado:** `incomplete` quando `cash.accounts === 0`; senão `attention` quando há algum alerta `high` ou `medium`; senão `stable`. Um alerta `info` sozinho não muda o estado. `incomplete` vem antes de `attention` porque, sem conta de depósito, `liquidity_unknown` (médio) sempre aparece, e a regra de RN-30 "Incompleto quando não há conta de depósito sincronizada" nunca valeria se Atenção tivesse precedência.
   - **Validação:** valores de centavos passam por `assertCents` (o `resultCents` aceita negativo); `usageBasisPoints` negativo ou não inteiro, contagem negativa ou não inteira e `dueDate` inválida lançam `RangeError`.
   - Exportar tudo por `packages/core/src/index.ts`.
2. **Bloco `estado` no serviço (`loadFinances`).** Depois de montar os outros blocos, o serviço chama `financialHealth` com eles e acrescenta:
   ```ts
   type HealthDto = {
     state: "stable" | "attention" | "incomplete";
     alerts: HealthAlertDto[];              // já ordenados, do mais grave ao informativo
     resources: {
       accounts: ResourceState;
       creditCards: ResourceState;
       loans: ResourceState;
       transactions: ResourceState;
     };
   };
   type HealthAlertDto = { code: HealthAlertCode; severity: AlertSeverity; message: string };
   type ResourceState = "ok" | "not_authorized" | "failed" | "pending" | "no_connection";
   ```
   - **`message`:** a frase do alerta, montada por `alertMessage(alert, now)` em `apps/web/src/server/finances/health-text.ts` (item 3).
   - **`resources`:** o estado agregado de cada recurso entre as conexões do usuário no ambiente configurado (`readPluggyEnvironment()`), lido da mesma consulta das conexões. Sem conexão: `no_connection`. Senão, em ordem de precedência: alguma `not_authorized` → `not_authorized`; alguma `failed` → `failed`; alguma `ok` → `ok`; todas nulas → `pending`. A tela usa isso para dizer por que uma seção está vazia ou antiga.
   - `GET /api/financas` passa a devolver `200 { caixa, cartoes, emprestimos, mes, obrigacoes, estado }`, com a mesma sessão, `401`, `405` e `no-store` da SPEC-113.
3. **Textos dos alertas (`health-text.ts`).** Fatos, frases curtas, valores em formato brasileiro (`formatBRL`, `formatCompetence`, `formatDayMonth` da SPEC-113), sem verbo no imperativo e sem recomendação:

   | Código | Texto |
   |---|---|
   | `cash_below_obligations` | "O caixa disponível não cobre as obrigações vencidas e próximas: faltam R$ X." |
   | `liquidity_unknown` (falta saldo) | "Liquidez não calculada: nenhuma conta de depósito sincronizada." |
   | `liquidity_unknown` (falta valor) | "Liquidez não calculada: falta o valor de alguma obrigação vencida ou próxima." (quando faltam os dois, vale o texto da falta de saldo) |
   | `outflow_exceeds_inflow` | "As saídas de {dez 2026} passam as entradas em R$ X." |
   | `high_card_usage` | "1 cartão usa 80% ou mais do limite." / "{n} cartões usam 80% ou mais do limite." |
   | `installments_weigh_on_inflow` | "As parcelas dos empréstimos somam {p}% das entradas de {dez 2026}." (`p` = `floor(shareBasisPoints ÷ 100)`) |
   | `loan_incomplete` | "1 empréstimo com dados incompletos." / "{n} empréstimos com dados incompletos." |
   | `card_bill_due` | "Fatura de cartão a vencer em DD/MM." / "{n} faturas de cartão a vencer; a primeira em DD/MM." |

4. **Tela `/financas` (`apps/web/src/app/(app)/financas/page.tsx`).** Componente de servidor, como Hoje e Carteira: lê `loadSessionFinances()` (`apps/web/src/server/finances/session-finances.ts`, da SPEC-113), sem chamar a rota HTTP. Usa só os componentes existentes (`Conclusion`, `Section`, `ListRow`, `BigNumber`, `ActionLink`) e `screen.module.css`; nenhum cartão, cor de alerta, selo ou ícone (`DESIGN.md`). A gravidade é dita pela ordem e pelo estado escrito, nunca por cor. Seções, na ordem do mapa de telas:
   - **Abertura.** Rótulo "Finanças" (`styles.label`), conclusão (`Conclusion`, o único `h1`) com o estado: "Estável.", "Atenção." ou "Incompleto.".
     - **Estável/Atenção:** abaixo, em `styles.support`, a `message` do primeiro alerta; sem alerta, "Nenhum alerta nas regras de saúde financeira.". Os demais alertas vêm numa lista (`ul`, `styles.list`) em `styles.plain`, na ordem do DTO.
     - **Incompleto:** a frase depende de `resources.accounts`:
       - `no_connection`: "Nenhuma conexão de Open Finance." e `ActionLink` "Conectar uma instituição" para `/carteira#open-finance`.
       - `not_authorized`: "A conexão não autorizou a leitura das contas de depósito." e `ActionLink` "Reautorizar na Carteira" para `/carteira#open-finance`.
       - Demais casos: "Nenhuma conta de depósito sincronizada." e `ActionLink` "Ver as conexões na Carteira" para `/carteira#open-finance`.
       - Os alertas, se houver, vêm na lista abaixo, como nos outros estados.
     - O `Section` "Open Finance" da Carteira (`ConnectInstitution`) ganha `id="open-finance"` para a âncora (o `Section` aceita um `id` opcional).
   - **Caixa** (RN-26). Com `caixa.accounts > 0`: `BigNumber` com o total e a legenda "sincronizado em DD/MM"; com `stale`, a frase "Saldo antigo (há mais de 7 dias)." logo abaixo. Sem conta: "Nenhuma conta de depósito sincronizada.". Mais a linha do recurso (item 5).
   - **A vencer** (RN-28). Só os itens de `obrigacoes.items` em `overdue` e `upcoming`, na ordem do DTO (por data). Cada um é um `ListRow`: rótulo "{nome} · vencida em DD/MM" ou "{nome} · vence em DD/MM"; valor `formatBRL(amountCents)` ou "valor não informado". Depois, `ListRow` "Total vencidas e próximas" com `dueTotalCents`. Com `incomplete`: "Falta o valor de alguma obrigação; o total não a inclui.". Quando há itens `no_date` com valor: "{n} obrigação sem data não entra no total." (plural "{n} obrigações sem data não entram no total."). Estados vazios:
     - `considered` e nenhum vencido ou próximo: "Nenhuma obrigação vencida ou nos próximos 30 dias."
     - `!considered`: "Cartões e empréstimos ainda não sincronizados nas conexões."
   - **Cartões** (RF-71). Um `ListRow` por cartão (`cartoes.items`): rótulo `name`, valor da fatura aberta (`formatBRL` ou "fatura não informada"), e `footnote` "Limite R$ X · uso Y% · vence em DD/MM · {estado}". `Y` = `floor(usageBasisPoints ÷ 100)`, de modo que 79,99% aparece como 79%; uso nulo é "uso não informado"; limite nulo, "limite não informado"; sem data, "sem data". Estado em português: vencida, próxima, futura, sem data, quitada. Sem cartão: "Nenhum cartão nas conexões." quando `resources.creditCards` é `ok`; "Cartões ainda não sincronizados nas conexões." nos demais casos. Abaixo da lista, "sincronizado em DD/MM" com o menor `observedAt` e, se passar de 7 dias, "Dados antigos (há mais de 7 dias).".
   - **Empréstimos** (RF-72). Um `ListRow` por empréstimo (`emprestimos.items`): rótulo `productName`, valor do saldo devedor (ou "saldo não informado"), `footnote` "Parcela R$ X · próximo vencimento DD/MM" (com "não informada"/"não informado" no lugar do valor ausente) e, se `missing` não é vazio, "Dados incompletos: {campos} não informados pela instituição.". Empréstimo quitado mostra "quitado". Abaixo, `ListRow` "Saldo devedor total" quando `totalOutstandingCents !== null`. O `notice` do DTO aparece como está (inclusive "Nenhum empréstimo nas conexões"). Data e aviso de dado antigo como em Cartões, com `syncedAt`.
   - **O mês** (RF-73, RN-29). Para `mes.current` e depois `mes.previous`, um subtítulo com a competência por extenso curto (`formatCompetence`, "dez 2026") e três `ListRow`: Entradas, Saídas e Resultado (com sinal tipográfico: "+R$ 500,00" ou "−R$ 1.000,00"), mais "sincronizado em DD/MM". `current` nulo: "Entradas e saídas de {dez 2026} ainda não sincronizadas."; `previous` nulo é omitido.
   - A tela não tem link "Por quê?" (o mapa de telas o prevê só em Hoje, Carteira, Plano, Sinais e Evolução) e não entra na navegação principal (nenhum item ativo).
   - `metadata = { title: "Finanças · Ankyra" }`.
5. **Linha do recurso em cada seção.** Abaixo do conteúdo de Caixa (`accounts`), A vencer (`creditCards` e `loans`), Cartões (`creditCards`), Empréstimos (`loans`) e O mês (`transactions`), quando o `ResourceState` não é `ok`:
   - `not_authorized`: "A conexão não autorizou a leitura de {contas | cartões | empréstimos | transações}." e `ActionLink` "Reautorizar na Carteira" para `/carteira#open-finance`.
   - `failed`: "{Contas | Cartões | Empréstimos | Transações} não atualizados na última tentativa. Os valores são os da última sincronização válida."
   - `pending`: "{…} ainda não sincronizados."
   - `no_connection`: nada além do vazio da seção (a abertura já leva à conexão).
   - Em A vencer, as linhas de cartões e de empréstimos aparecem separadas quando as duas se aplicam.
   - A tela mostra os dados que existem mesmo com o recurso em `failed` ou `not_authorized` (último conjunto válido, SPEC-113).
6. **Links "Finanças →".**
   - **Hoje (`/`):** na seção "Patrimônio na estratégia", um segundo `ActionLink` "Finanças" para `/financas`, logo depois de "Evolução". Sempre visível (a tela trata o Incompleto). Hoje não lê `loadFinances`.
   - **Carteira (`/carteira`):** na seção "Posições", um `ActionLink` "Finanças" para `/financas`, depois dos links existentes no `footerAction`. Sempre visível.
7. **Carteira, lista de conexões.** `ConnectInstitution` passa a mostrar também o estado das transações, adiado pela SPEC-117: `transactionsStatus = not_authorized` → "precisa autorizar transações" (com o mesmo botão "Reautorizar", um só por conexão); `failed` → "transações não atualizadas na última tentativa". Junta-se aos rótulos das SPEC-113, 115 e 116 com " · ".
8. **Frescor reaproveitado.** `isSyncStale` sai de `connect-institution.tsx` para `apps/web/src/lib/freshness.ts` (mesmo limite inclusivo de 7 dias), e a Carteira e `/financas` importam de lá. Sem mudança de comportamento.
9. **Critérios visuais adiados para cá.** Esta spec cumpre, na tela `/financas`, os critérios que as SPEC-115, 116 e 117 entregaram só como dados:
   - **Story 9.3 (cartões):**
     - "Cada cartão aparece com fatura, limite, uso e vencimento, em formato brasileiro."
     - "Vencimento hoje é 'próxima'; ontem com valor é 'vencida'; em 31 dias é 'futura'; sem data é 'sem data'." (os rótulos em português na tela; a regra já é testada na SPEC-115)
     - "Fatura zerada vencida não conta como vencida." (na tela: o cartão aparece como "quitada" em Cartões e não aparece em A vencer)
   - **Story 9.4 (empréstimos):**
     - "Cada empréstimo aparece com saldo devedor, parcela e próximo vencimento."
     - "Empréstimo incompleto aparece com o aviso e não entra em totais que dependam do campo ausente."
     - "Sem empréstimos, a seção diz 'Nenhum empréstimo nas conexões'."
     - "Conexão sem o produto de empréstimos segue funcionando, com o estado de reautorizar." (na tela: a linha de `not_authorized` com "Reautorizar na Carteira")
   - **Story 9.5 (fluxo do mês), também adiado pela SPEC-117:** "A seção mostra entradas, saídas e resultado do mês corrente e do mês anterior."
   - Ao concluir, cada um é marcado na sua story com a nota "visível na #118".
10. **Sigilo.** Nenhum valor, nome de cartão ou de empréstimo, texto de alerta ou estado vai para log, mensagem de erro ou serviço externo. As frases dos alertas só existem na resposta autenticada e na página. A tela não mostra número de conta, cartão ou contrato (os nomes já vêm filtrados pelas SPEC-113 e 116).
11. **Documentação.**
    - `docs/ux/telas-e-navegacao.md`, seção Finanças: os estados da abertura, as frases de vazio, a linha do recurso e o link a partir de Hoje ("Patrimônio na estratégia") e da Carteira ("Posições"); nas tabelas de Hoje e Carteira, o link "Finanças".
    - `docs/arquitetura/api.md`: o bloco `estado` de `GET /api/financas`, com `state`, `alerts` e `resources`.
    - `docs/dominio/glossario.md`: `financialHealth`, `FinancialHealthState` (`stable` Estável, `attention` Atenção, `incomplete` Incompleto), `AlertSeverity` (`high` Alta, `medium` Média, `info` Informativa), `HealthAlertCode` com os sete códigos e o nome de cada alerta em português, `HEALTH_ALERT_ORDER`, `HIGH_CARD_USAGE_BASIS_POINTS`, `INSTALLMENTS_INFLOW_SHARE_BASIS_POINTS`, `ResourceState` e o bloco `estado`.
    - `docs/dominio/regras-de-negocio.md`: nenhuma mudança na versão inicial; na implementação, RN-28 (frescor das obrigações) e RN-30 (limite usado, liquidez com dados antigos, "Mês sem categorias" e a precedência do Incompleto).
    - Story 9.6: checklist, tarefas, arquivos alterados e evidências (incluindo as capturas). Stories 9.3, 9.4 e 9.5: os critérios do item 9 marcados.

## Telas

### financas

**Rota:** `/financas` (aberta pelos links "Finanças →" em `/` e `/carteira`; fora da navegação principal)

**O que aparece:**
- Abertura: rótulo "Finanças", estado em destaque ("Estável.", "Atenção." ou "Incompleto."), a frase do alerta mais grave e a lista dos demais alertas; no Incompleto, a frase do que falta e o link para a conexão na Carteira.
- Caixa: caixa disponível, data da sincronização e aviso de saldo antigo.
- A vencer: obrigações vencidas e próximas por data, com o total e o aviso de valor faltante.
- Cartões: por cartão, fatura aberta, limite, uso do limite, vencimento e estado.
- Empréstimos: saldo devedor, parcela, próximo vencimento, aviso de dados incompletos e total.
- O mês: entradas, saídas e resultado do mês corrente e do anterior.
- Em cada seção, a linha do recurso quando ele não está autorizado, falhou ou ainda não foi sincronizado.

**Ações:**
- "Conectar uma instituição", "Reautorizar na Carteira" e "Ver as conexões na Carteira" → navegam para `/carteira#open-finance`, onde estão os botões existentes (conectar, sincronizar novamente, reautorizar).
- A tela não tem ação própria: só lê.

**Estados:**

| Estado | Como chegar | Captura |
|---|---|---|
| estavel | Conta corrente de R$ 10.000,00 sincronizada há 1 dia; um cartão com fatura de R$ 500,00, limite de R$ 5.000,00 e vencimento em 10 dias; nenhum empréstimo (`loans_status = 'ok'`); mês corrente com entradas de R$ 8.000,00 e saídas de R$ 6.000,00; todos os recursos `ok`. Abertura "Estável." com "Fatura de cartão a vencer em DD/MM." | sim (claro e escuro) |
| atencao | Conta corrente de R$ 1.000,00; cartão com fatura de R$ 4.500,00 de R$ 5.000,00 (90%) vencendo em 5 dias; empréstimo com saldo R$ 20.000,00, parcela R$ 900,00 e vencimento há 3 dias; mês com entradas de R$ 3.000,00 e saídas de R$ 4.000,00. Abertura "Atenção." com "O caixa disponível não cobre as obrigações vencidas e próximas: faltam R$ 4.400,00." e a lista com saídas, uso alto, parcelas (exatamente 30%) e fatura a vencer | sim (claro e escuro) |
| incompleto | Usuário sem conexão: "Incompleto.", "Nenhuma conexão de Open Finance." e "Conectar uma instituição →"; seções com os vazios | sim (claro e escuro) |
| recursos-pendentes | Conta corrente sincronizada, `credit_cards_status = 'not_authorized'`, `loans_status = 'failed'` com um empréstimo anterior e `transactions_status` nulo: linhas "A conexão não autorizou a leitura de cartões.", "Empréstimos não atualizados na última tentativa…" e "Transações ainda não sincronizadas." | sim (só claro) |
| dados-antigos | Contas e cartões com `observed_at` de 10 dias atrás: "Saldo antigo (há mais de 7 dias)." e "Dados antigos (há mais de 7 dias)." | não (variação de texto coberta por unitário) |
| carregando | `loading.tsx` genérico do grupo `(app)` | não (estado genérico já coberto) |
| erro | `error.tsx` genérico do grupo `(app)` ("Não foi possível abrir esta tela.") | não (estado genérico já coberto) |

Arquivos de captura: `screenshots/financas--{estado}--{celular,computador}.png` no tema claro e `screenshots/financas--{estado}-escuro--{celular,computador}.png` no escuro (cookie `theme`, como em `accessibility.spec.ts`).

**Referência:** nenhuma. Segue `DESIGN.md`: estrutura comum (abertura, seções com rótulo e linha fina), `ListRow` para valores, avisos como parágrafo em `--soft`, sem cor por gravidade.

## Critérios de aceite

| ID | Critério | Verificação |
|---|---|---|
| CA1 | RN-30 "Caixa não cobre as obrigações": alerta (`high`) com caixa R$ 999,99 e obrigações R$ 1.000,00; não alerta com caixa igual às obrigações, com `dueTotalCents = null` ou sem conta de depósito; alerta com `incomplete = true` quando o total conhecido já passa do caixa | unitário (`packages/core/test/financial-health.test.ts`, nomes citando RN-30) |
| CA2 | RN-30 "Liquidez não calculada": alerta (`medium`) com `cash.accounts = 0` e, separadamente, com `obligations.incomplete = true`; `facts` diz qual falta; não alerta com caixa e obrigações completas | unitário (`financial-health.test.ts`) |
| CA3 | RN-30 "Saídas maiores que entradas": alerta com `resultCents = −1`; não alerta com 0 nem com `month = null` | unitário (`financial-health.test.ts`) |
| CA4 | RN-30 "Cartão com uso alto": alerta com um cartão em exatamente 8000 pontos-base (80%), com `count` e `highestBasisPoints` certos (incluindo uso acima de 10000); não alerta com 7999 nem com uso nulo | unitário (`financial-health.test.ts`) |
| CA5 | RN-30 "Parcelas pesam nas entradas": alerta com parcelas R$ 900,00 e entradas R$ 3.000,00 (exatamente 30%); não alerta com R$ 899,99; não alerta com `totalInstallmentCents` nulo ou zero, `month` nulo ou entradas zero; valores perto de `Number.MAX_SAFE_INTEGER` não perdem precisão (`BigInt`) | unitário (`financial-health.test.ts`) |
| CA6 | RN-30 "Empréstimo com dados incompletos": alerta com `incompleteCount = 1` e `count` certo; não alerta com 0 | unitário (`financial-health.test.ts`) |
| CA7 | RN-30 "Fatura a vencer": alerta (`info`) com uma obrigação `credit_card` em `upcoming`, com `count` e `earliestDueDate`; não alerta com fatura `overdue`, `future` ou `no_date`, nem com parcela de empréstimo `upcoming` | unitário (`financial-health.test.ts`) |
| CA8 | RN-30, estado: `incomplete` sem conta de depósito, mesmo com alertas médios; `attention` com algum alerta alto ou médio; `stable` sem alerta ou só com "Fatura a vencer". Alertas ordenados por gravidade e, empatados, pela ordem de RN-30. Entradas inválidas lançam `RangeError` | unitário (`financial-health.test.ts`) |
| CA9 | `GET /api/financas` com sessão devolve o bloco `estado` (`state`, `alerts` com `code`, `severity` e `message`, `resources`) junto dos outros blocos; sem sessão, `401` | unitário (`finances/handlers.test.ts`) + integração (`finances/service.test.ts`) |
| CA10 | `resources` agrega por precedência (`not_authorized` > `failed` > `ok` > `pending`; `no_connection` sem conexão) e considera só conexões do ambiente configurado | integração (`finances/service.test.ts`) |
| CA11 | Os textos de `health-text.ts` são os da tabela do item 3, em formato brasileiro, com singular e plural; nenhum texto de alerta, de vazio ou de recurso contém verbo de recomendação ou imperativo (lista de proibidos no teste: "pague", "quite", "reduza", "evite", "deveria", "recomend", "sugerimos", "considere", "corte") | unitário (`health-text.test.ts`, `financas/finances-text.test.ts`) |
| CA12 | `/financas` mostra a abertura, Caixa, A vencer, Cartões, Empréstimos e O mês, na ordem do mapa de telas, com um único `h1`; cartões com fatura, limite, uso (79,99% aparece "79%"), vencimento e estado em português; empréstimos com saldo, parcela, vencimento e aviso de incompleto; o mês corrente e o anterior | unitário (`financas/page.test.tsx`, `headings.test.tsx`) + e2e |
| CA13 | Incompleto leva à conexão: sem conexão, "Conectar uma instituição →" abre `/carteira#open-finance` e a seção Open Finance aparece; com `accounts_status = 'not_authorized'`, a frase e "Reautorizar na Carteira" | unitário (`page.test.tsx`) + e2e |
| CA14 | Recurso não autorizado, com falha ou pendente: cada seção mostra a sua linha (item 5) e continua mostrando o último conjunto válido | unitário (`page.test.tsx`) + e2e (estado `recursos-pendentes`) |
| CA15 | Links "Finanças →" em Hoje (seção "Patrimônio na estratégia") e na Carteira (seção "Posições") levam a `/financas`, alcançáveis por Tab, com foco visível | unitário (`page.test.tsx` de Hoje e Carteira) + e2e |
| CA16 | A Carteira mostra "precisa autorizar transações" e "transações não atualizadas na última tentativa" conforme `transactionsStatus`, com um só "Reautorizar" | unitário (`connect-institution.test.tsx`) |
| CA17 | E2E com dados semeados no banco, sem rede: os estados Estável, Atenção e Incompleto da tabela de Telas mostram o estado, a frase do alerta mais grave e os demais alertas esperados | e2e (`tests/e2e/zz-finances.spec.ts`) |
| CA18 | `/financas` sem violação WCAG A e AA (axe) nos temas claro e escuro, nos estados Incompleto e Atenção; sem rolagem horizontal em 360, 390, 768 e 1280 px; Tab percorre os links da tela com foco visível | e2e (`accessibility.spec.ts`, `responsive.spec.ts` com `/financas` nas listas; `zz-finances.spec.ts` para o estado Atenção) |
| CA19 | Nenhum log, mensagem ou resposta de erro contém valor, nome de cartão ou empréstimo, ou texto de alerta | unitário (busca nos logs e erros gerados com dados de valores marcados) |
| CA20 | `make lint`, `make test`, `make e2e` e `make screenshots` verdes, com as capturas da tabela de Telas nos temas pedidos | comando |

**Casos adversariais:**
- **Limites exatos:** 80,00% e 30,00% alertam; 79,99% e 29,99% não (CA4, CA5).
- **Fatura zerada a vencer:** o cartão com fatura 0 tem `state = upcoming` em `cartoes`, mas não está em `obrigacoes.items`; por isso não gera "Fatura a vencer" (CA7, que usa só `obrigacoes.items`).
- **Entradas zero no começo do mês:** não gera "Parcelas pesam nas entradas" (divisão indefinida) (CA5).
- **Sem empréstimos:** parcelas zero não alertam, mesmo com entradas zero (CA5).
- **Obrigação sem valor:** o total conhecido ainda pode disparar "Caixa não cobre" e dispara "Liquidez não calculada" (CA1, CA2).
- **Sem conta de depósito e com alertas médios:** o estado é Incompleto, não Atenção (CA8).
- **Uso acima de 100%** (fatura maior que o limite): alerta, com o uso real no texto (CA4).
- **Overflow:** a comparação de 30% usa `BigInt` (CA5).
- **Dados de outro ambiente** não entram nem no estado nem nos recursos (CA10).
- **Nome de cartão ou empréstimo com HTML:** o React escapa o texto; nada é inserido como HTML.
- **Virada do dia em UTC:** `today` e `formatDayMonth` usam `America/Sao_Paulo` (herdado das SPEC-113 e 115).
- **Linguagem que recomenda:** CA11.
- **Sessão ausente:** o `proxy.ts` já barra `/financas` (matcher de todas as rotas) e a página redireciona para `/entrar` se a sessão expirar (CA9 para a rota).

## Fora de escopo

- Aviso da saúde financeira pelo Telegram (story futura, como diz a 9.6).
- Mostrar o estado ou os alertas na tela Hoje: Hoje só ganha o link.
- Mostrar a reserva ou o aporte sugerido na tela Finanças (ficam no Plano e no Perfil, SPEC-114).
- Mudar regras ou limites de RN-26 a RN-30, e configurar os limites de 80% e 30% pela interface.
- Novos dados da Pluggy, colunas ou migração: esta spec não tem migração.
- Link "Por quê?" e lição sobre saúde financeira.
- Gráficos de fluxo de caixa ou histórico além do mês corrente e do anterior.

## Desenho técnico

**Arquivos:**
- `packages/core/src/financial-health.ts` (novo), `packages/core/src/index.ts` e `packages/core/test/financial-health.test.ts`.
- `apps/web/src/server/contracts/finances.ts` (`HealthDto`, `HealthAlertDto`, `ResourceState`).
- `apps/web/src/server/finances/service.ts` (bloco `estado`, agregação de `resources`), `health-text.ts` (novo) e os testes (`service.test.ts`, `handlers.test.ts`, `health-text.test.ts`).
- `apps/web/src/app/(app)/financas/page.tsx`, `finances-text.ts` (frases de vazio, de recurso e rótulos de estado), `page.test.tsx` e `finances-text.test.ts` (novos).
- `apps/web/src/app/(app)/page.tsx` e `page.test.tsx` (link em Hoje).
- `apps/web/src/app/(app)/carteira/page.tsx`, `page.test.tsx`, `connect-institution.tsx` (`id="open-finance"`, estado das transações, `isSyncStale` importado) e `connect-institution.test.tsx`.
- `apps/web/src/components/Section/Section.tsx` (`id` opcional) e o teste.
- `apps/web/src/lib/freshness.ts` (novo, `isSyncStale`) e `freshness.test.ts`.
- `apps/web/src/app/(app)/headings.test.tsx` (inclui `/financas`).
- `tests/e2e/helpers/open-finance.ts`: `seedFinancesScenario(email, "stable" | "attention" | "resources-pending")` (conexão, contas de depósito e de cartão, empréstimos, `cash_flow_totals` da competência corrente e anterior de São Paulo, os `*_status`) e `clearFinances(email)`, reaproveitando `seedOpenFinanceAccounts` e `seedOpenFinanceLoans` das SPEC-113 e 116.
- `tests/e2e/zz-finances.spec.ts` (novo), incluído no `testMatch` do projeto `smoke` em `playwright.config.ts`.
- `tests/e2e/accessibility.spec.ts` e `tests/e2e/responsive.spec.ts` (`/financas` em `PATHS`).
- `tests/e2e/telas/finances.spec.ts` (novo, capturas em claro e escuro).
- `docs/ux/telas-e-navegacao.md`, `docs/arquitetura/api.md`, `docs/dominio/glossario.md` e as stories 9.3, 9.4, 9.5 e 9.6.

**Decisões:**
- **Núcleo recebe os blocos já calculados, não as linhas do banco.** Os insumos (uso do limite, obrigações, totais de parcelas e do mês) já são funções puras das SPEC-113 a 117; o núcleo só compara. Isso evita calcular duas vezes e mantém os alertas coerentes com o que a tela mostra. A alternativa de recalcular tudo dentro de `financialHealth` duplicaria regras.
- **Núcleo sem texto; frases no servidor da web.** O núcleo devolve códigos e fatos (números, contagens, datas), e `health-text.ts` monta a frase, como `today-text.ts` faz para Hoje. A frase vai no DTO (`message`), como o `notice` dos empréstimos (SPEC-116), para a rota e a tela dizerem o mesmo.
- **Incompleto antes de Atenção.** Sem conta de depósito, "Liquidez não calculada" sempre aparece; se Atenção valesse antes, o estado Incompleto de RN-30 nunca existiria.
- **"Caixa não cobre" também com obrigações incompletas.** O total conhecido é um piso do total real; se o piso já passa do caixa, o fato é verdadeiro.
- **"Fatura a vencer" lê `obrigacoes.items`, não `cartoes`.** O estado do cartão em `cartoes` é calculado também para fatura zerada (SPEC-115), e uma fatura zerada não é obrigação.
- **"Parcelas pesam nas entradas" exige entradas maiores que zero e parcelas conhecidas.** Com entradas zero a razão não existe, e nos primeiros dias do mês ela alertaria sempre. Com parcela faltando, o total é `null` (SPEC-116) e o alerta "Empréstimo com dados incompletos" já aparece.
- **Mês corrente para os alertas do mês.** RN-29 define o fluxo pela competência corrente, e a story 9.5 mostra o anterior só para comparação. Ver dúvidas sobre o mês parcial.
- **Caixa antigo não vira "falta saldo".** RN-30 fala em falta de saldo; o caixa antigo continua um saldo, mostrado com a data e o aviso na seção Caixa. Ver dúvidas.
- **Estado por recurso agregado no DTO (`resources`).** A tela precisa dizer por que uma seção está vazia ou antiga, e o `ConnectionDto` é por conexão. Agregar no serviço mantém a página sem lógica de banco.
- **Links "Finanças" sempre visíveis.** A tela trata o Incompleto e leva à conexão; esconder o link sem conexão tiraria a única porta de entrada para descobrir o recurso.
- **Âncora `#open-finance` na Carteira**, em vez de uma tela nova de conexão: os botões de conectar e reautorizar já estão lá (SPEC-113).
- **Capturas também no tema escuro.** A story pede claro e escuro. Até aqui as capturas eram só claras; o tema entra pelo cookie `theme`, o mesmo do teste de acessibilidade.
- **Sem cor por gravidade.** `DESIGN.md` proíbe vermelho e verde e selos; a gravidade aparece pela ordem e pelo estado escrito.

**Decisões da implementação (13/12/2026), depois das revisões das SPEC-113 a 117.** O código real e os ajustes herdados prevalecem sobre o texto acima onde divergem:
- **Frescor das obrigações.** Fatura de cartão ou parcela de empréstimo de recurso desatualizado (a conexão tem `credit_cards_status`/`loans_status` `not_authorized` ou `failed`, ou a data da origem passou de 7 dias, `isStaleObservation` do núcleo) ganha `outdated: true` (`Obligation.outdated`). Vencida ou próxima desatualizada fica fora de `dueTotalCents` e marca `incomplete`, como o caixa antigo fica fora do aporte (RN-26); a obrigação continua listada em A vencer, com a data da origem ("Dados de DD/MM, não atualizados; fora do total."). `ObligationItemDto` ganha `observedAt` e `outdated`; `ObligationsDto` ganha `outdated`. RN-28 recebeu a frase. `dueObligationsFrom` (Plano) não mudou: desconta o total conhecido e marca `obligationsIncomplete` (o código real, que já fazia isso desde a SPEC-116; não devolve `null`).
- **Cartões: limite usado x fatura a vencer.** Desde a revisão da SPEC-115, `CardDto` traz `usedLimitCents` (o uso do limite é limite usado ÷ limite) separado de `billCents`/`billTotalCents` (fatura de `/bills`). A linha do cartão mostra a fatura a vencer como valor e, na nota, "Fatura com vencimento em DD/MM · {estado} · limite usado R$ X de R$ Y · uso Z%". RN-30 passa a dizer "Limite usado ≥ 80% do limite" (era "Fatura aberta").
- **Fatura vencida de valor desconhecido** (`billCents: null`, obrigação `overdue` com `amountCents: null`): "valor não confirmado" no cartão e em A vencer, com "pagamento não registrado pela instituição" na nota; conta como valor faltante.
- **Alerta informativo novo, "Mês sem categorias"** (`month_uncategorized`, `info`), quando `mes.current.categoriesUnavailable`; a seção O mês mostra o aviso factual em cada competência marcada. Acrescentado à tabela de RN-30. A entrada do núcleo ganha `month.competence` e `month.categoriesUnavailable` e os itens de obrigação ganham `amountCents` e `outdated`; os fatos de `liquidity_unknown` ganham `outdatedObligations`, com a frase "Liquidez não calculada: alguma obrigação vencida ou próxima vem de dados antigos ou não atualizados.".
- **`alertMessage(alert)`** não recebe `now`: as competências vêm nos fatos e a data da fatura sai em DD/MM de data civil (`formatCivilDayMonth`, novo, porque `formatDayMonth` recebe instante ISO e deslocaria a data civil em UTC).
- **Abertura no Incompleto:** os alertas da lista omitem "Liquidez não calculada", que repetiria a frase da abertura.
- **Gênero das linhas de recurso:** "Contas/Transações não atualizadas", "ainda não sincronizadas"; "Cartões/Empréstimos não atualizados", "ainda não sincronizados".
- **O mês:** a competência é um `h3` com o estilo de rótulo, para a estrutura de títulos.
- **Cenário recursos-pendentes:** com a parcela vinda de empréstimos em falha e dados de 1 dia, a parcela continua no total e o estado é Estável. Só depois de 7 dias sem atualizar ela sai do total e o estado vai a Atenção ("Liquidez não calculada"). Ajuste decidido pelo dono em 14/12/2026: antes, uma única falha já tirava a parcela do total.

**ADR:** `docs/adr/0011-saude-financeira-pelo-open-finance.md` e `docs/adr/0008-apoio-a-decisao.md` (sem ADR nova).

## Testes

- **Unitários do núcleo (`make test`):** `financial-health.test.ts`, CA1–CA8, um teste por alerta com nome citando RN-30, por exemplo "RN-30: cartão com uso de exatamente 80% gera Cartão com uso alto", "RN-30: parcelas de exatamente 30% das entradas geram Parcelas pesam nas entradas", "RN-30: sem conta de depósito o estado é Incompleto".
- **Integração (banco de teste):** `finances/service.test.ts` (CA9, CA10) com `now` fixo e conexões dos dois ambientes.
- **Unitários da web:** `handlers.test.ts` (CA9, CA19), `health-text.test.ts` e `finances-text.test.ts` (CA11), `financas/page.test.tsx` (CA12–CA14, com `loadSessionFinances` simulado), `page.test.tsx` de Hoje e Carteira (CA15), `connect-institution.test.tsx` (CA16), `freshness.test.ts`, `headings.test.tsx`.
- **Ponta a ponta (`make e2e`), sem rede:** `zz-finances.spec.ts` semeia os cenários no banco `ankyra_e2e` e cobre CA13, CA14, CA15, CA17 e o axe do estado Atenção nos dois temas (CA18). `accessibility.spec.ts` e `responsive.spec.ts` passam por `/financas` (estado Incompleto, sem semeadura).
- **Capturas (`make screenshots`):** `telas/finances.spec.ts`, com os estados marcados "sim".
- Nenhum teste altera `config/metodologia-v1.json` nem `docs/dominio/vetores-de-teste.md`.

## Riscos e dúvidas

- **Obrigações desconhecidas (`considered = false`):** com contas mas sem cartões nem empréstimos sincronizados (produtos não autorizados ou com falha), RN-30 não dispara nada, e o estado pode ser Estável. A seção A vencer diz que os dados não foram sincronizados. Se o dono preferir, `considered = false` pode entrar em "Liquidez não calculada"; a mudança seria no texto de RN-30.
- **Caixa antigo:** RN-26 tira o caixa antigo do aporte sugerido, mas RN-30 não diz nada. A spec mantém o caixa antigo nos alertas, com o aviso na seção. Confirmar.
- **Mês parcial:** "Saídas maiores que entradas" e "Parcelas pesam nas entradas" usam o mês corrente, que no começo do mês tem poucas entradas (por exemplo, antes do salário). Isso pode gerar Atenção no início de todo mês. Alternativa: usar o mês anterior, fechado. Pede decisão do dono e, se mudar, ajuste no texto de RN-30.
- **"Parcelas mensais":** a SPEC-116 não guarda a periodicidade, então uma parcela trimestral entra com o valor cheio na soma. Afeta poucos contratos; corrigir exigiria guardar a periodicidade.
- **Poupança e Incompleto:** quem tem só poupança tem `caixa.accounts = 0` (a poupança fica fora de RN-26) e cai em Incompleto, com a frase "Nenhuma conta de depósito sincronizada.". RN-30 fala em "conta de depósito", e a poupança é uma. A spec segue o caixa por coerência com a SPEC-113; confirmar.
- **Capturas no escuro:** é o primeiro conjunto de capturas com tema escuro. Se o dono preferir manter só o claro, CA20 encolhe.

## Histórico

- 2026-12-13: criação, seguindo o contrato comum do épico 9 e as SPEC-113 a 117.
- 2026-12-13: implementação; decisões registradas em "Desenho técnico" (frescor das obrigações, limite usado x fatura a vencer, fatura vencida de valor desconhecido, alerta "Mês sem categorias"). RN-28 e RN-30 atualizadas.
