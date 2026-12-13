# SPEC-114: feat: sugere o aporte do plano a partir do saldo em conta

**Issue:** #114 · **PRD:** RF-27 (RN-26, RN-27, RN-28; RF-20, RF-26) · **Fonte do escopo:** `docs/stories/9.2.aporte-sugerido-pelo-saldo.story.md` · **Classe:** implementacao · **Tamanho:** M
**Status:** pronta · **Atualizada em:** 2026-12-13 · **Depende de:** #113 (contas de depósito, caixa disponível e `loadFinances`)

## Contexto

O épico 9 (ADR 0011) traz do Open Finance as contas de depósito, os cartões, os empréstimos e as transações, só para leitura. A SPEC-113 grava as contas em `accounts`, calcula o caixa disponível de RN-26 em `packages/core/src/cash.ts` (`availableCash`) e expõe o resultado pelo serviço `loadFinances(db, userId, { environment, now })` (`apps/web/src/server/finances/service.ts`), que devolve `FinancesDto = { caixa: CashDto }`, com `CashDto = { totalCents, syncedAt, stale, accounts }`. As SPEC-115 e 116 vão acrescentar ao mesmo DTO o bloco `obrigacoes` (faturas e parcelas, RN-28).

Esta spec segue o contrato comum do épico (`specs/epico-9-contrato.md`) e as decisões finais da SPEC-113, que prevalecem sobre ele.

Hoje, na tela Plano (`apps/web/src/app/(app)/plano/`):
- `loadSessionPlan` (`apps/web/src/server/plan/session-plan.ts`) lê posições, Selic e preferências e devolve `closed`, `blocked` ou `ready`. No estado `ready`, traz a simulação e o `defaultContributionCents`.
- `PlanSimulator` (componente de cliente) abre o campo "Quanto você vai aplicar?" com o aporte padrão (RF-26). A cada tecla, `changeText` atualiza o texto e agenda o recálculo em `POST /api/plano/simular`, com espera de 250 ms (RF-20). O modo e a lista de ordens vêm da resposta.
- `CompletionChecklist` envia o aporte que está no campo ao concluir o mês, e `POST /api/plano/concluir` grava o fechamento (RN-24).

As preferências ficam na tabela `preferences` (uma linha por usuário: `theme`, `default_contribution_cents`, `min_order_cents`, `round_lot_cents`). A API é `GET`/`PATCH /api/preferencias` (`apps/web/src/server/preferences/`), validada por `patchPreferencesSchema` (`apps/web/src/server/contracts/preferences.ts`). A tela Perfil edita aporte padrão, ordem mínima e múltiplo em `PlanPreferencesForm`.

A ideia vem do sistema anterior, que limitava o caixa das ordens ao saldo observado. Aqui a sugestão é só uma conveniência: o cálculo das ordens (RN-07 a RN-09) continua recebendo o valor do campo, e o app nunca recomenda quanto aplicar (ADR 0008).

## Objetivo

Na tela Plano, logo abaixo do campo do aporte, mostrar "Sugerido pelo saldo: R$ X", com a conta (caixa − reserva − obrigações) e a ação "Usar", que copia o valor para o campo. O app nunca troca sozinho um valor digitado. A reserva passa a ser uma preferência nova, editável no Perfil. Sem conexão de Open Finance, a tela Plano fica exatamente como hoje.

## Comportamento esperado

1. **Núcleo puro (`packages/core/src/suggested-contribution.ts`, novo; RN-27).**
   - Assinatura: `suggestedContribution({ availableCashCents, reserveCents, dueObligationsCents }) → { cents, obligationsConsidered }`.
     - `availableCashCents: Cents`, o caixa de RN-26 (já `≥ 0`).
     - `reserveCents: Cents`, a reserva das preferências.
     - `dueObligationsCents: Cents | null`, as obrigações próximas de RN-28 (vencidas mais próximas). `null` quer dizer "sem dados de obrigações".
   - Conta: `bruto = availableCashCents − reserveCents − (dueObligationsCents ?? 0)`, depois `max(0, bruto)` e o arredondamento **para baixo ao real inteiro**: `cents = floor(max(0, bruto) / 100) × 100`. Exemplo da story: 800.000 − 200.000 − 150.050 = 449.950 → **449.900** (R$ 4.499).
   - `obligationsConsidered` é `true` quando `dueObligationsCents` é um número (inclusive `0`) e `false` quando é `null`.
   - O resultado nunca é negativo e nunca passa de `availableCashCents`.
   - **Validação:** os três valores passam por `assertCents`. Valor negativo em qualquer um deles lança `RangeError` (o caixa de RN-26 nunca é negativo; reserva e obrigações também não). Nenhum texto de erro inclui o valor recebido além do que `assertCents` já mostra hoje.
   - **Exportação:** `suggestedContribution`, `SuggestedContributionInput` e `SuggestedContribution` saem por `packages/core/src/index.ts`.
   - A função não sabe de datas nem de frescor. A regra de RN-26 de que caixa antigo não alimenta a sugestão é aplicada pelo serviço do item 4, antes de chamar a função.

2. **Preferência `reserve_cents` (migração `0018`).**
   - `apps/web/drizzle/0018_preferences_reserve.sql`: `ALTER TABLE preferences ADD COLUMN reserve_cents bigint NOT NULL DEFAULT 0`, com `CHECK (reserve_cents >= 0)` (nome `preferences_reserve_cents_non_negative`). As linhas existentes ficam com 0. O número 0018 é o reservado para esta spec no contrato do épico.
   - `apps/web/src/db/schema.ts`: `reserveCents: bigint("reserve_cents", { mode: "number" }).notNull().default(0)`, com o `check`.
   - `PreferenceRow`, `DEFAULT_PREFERENCE_ROW` (`reserveCents: 0`) e a leitura de `createPreferencesRepository` passam a incluir `reserveCents`.
   - `patchPreferencesSchema` aceita `reserveCents: centsFrom(0).optional()`: inteiro, de 0 a `MAX_PREFERENCE_CENTS`. Negativo, fracionário, texto ou acima do teto dá `422 dados-invalidos` com `campos: [{ campo: "reserveCents" }]`, sem repetir o valor (mesma regra dos outros campos).
   - `PreferencesDto` ganha `reserveCents: number`. `GET /api/preferencias` sem linha devolve `reserveCents: 0`.
   - `readPlanPreferences` não muda: a reserva não entra no cálculo das ordens.

3. **Campo no Perfil (`/perfil`).**
   - `PlanPreferencesForm` ganha o campo "Reserva (R$)", logo depois de "Aporte padrão", com a nota abaixo dele: "Valor que fica na conta e não entra no aporte sugerido pelo saldo." (estilo de nota, `perfil.module.css`).
   - Validação no cliente pelo `parseBRL`, igual aos outros campos: vazio, negativo ou malformado mostra "Valor inválido. Use números, com vírgula para os centavos." e não envia nada. Zero é aceito.
   - "Salvar" envia os quatro campos em centavos no mesmo `PATCH` e, com a resposta, reescreve os quatro textos e mostra "Preferências salvas.".
   - A página passa `reserveCents` de `loadSessionPreferences` para o formulário.

4. **Serviço da sugestão (`apps/web/src/server/plan/contribution-suggestion.ts`, novo).**
   - `loadContributionSuggestion(db, userId, { environment, now }) → ContributionSuggestionDto | null`. O tipo fica em `apps/web/src/server/contracts/plan.ts`:

     ```ts
     type ContributionSuggestionDto =
       | {
           status: "available";
           suggestedCents: number;
           availableCashCents: number;
           reserveCents: number;
           dueObligationsCents: number | null;
           obligationsConsidered: boolean;
           syncedAt: string; // ISO, a data mais antiga das contas (RN-26)
         }
       | { status: "stale"; syncedAt: string }
       | { status: "no_accounts" };
     ```

   - Passos, nesta ordem:
     1. Conexões do usuário **no ambiente configurado** (`readPluggyEnvironment()`), pela listagem de conexões que já existe. Sem nenhuma, devolve `null`: não há linha na tela.
     2. `loadFinances(db, userId, { environment, now })`, o mesmo serviço de `/api/financas` (contrato do épico). Lê o bloco `caixa`.
     3. Reserva: `reserveCents` do repositório de preferências (0 sem linha).
     4. Obrigações: `dueObligationsFrom(finances) → Cents | null`, um adaptador de uma função só, no mesmo arquivo. **Nesta spec, ele devolve sempre `null`**, porque o `FinancesDto` ainda não tem o bloco `obrigacoes`. A SPEC-115 (e depois a 116) troca o corpo do adaptador pela leitura do total de vencidas e próximas do bloco `obrigacoes` (RN-28), e devolve `null` enquanto esse bloco não existir ou não tiver dados confiáveis. Nenhum outro ponto do código lê obrigações para a sugestão.
     5. `caixa.accounts === 0` → `{ status: "no_accounts" }`.
     6. `caixa.stale === true` → `{ status: "stale", syncedAt }`. Caixa antigo nunca alimenta a sugestão (RN-26).
     7. Senão, chama `suggestedContribution` e devolve `available` com os termos da conta.
   - O serviço só lê. Não grava nada e não chama a Pluggy.

5. **Leitura na página (`loadSessionPlan`).**
   - O estado `ready` de `SessionPlan` ganha `suggestion: ContributionSuggestionDto | null`.
   - A sugestão só é lida no estado `ready`. Nos estados `closed` (mês concluído) e `blocked`, a tela não muda e o serviço não é chamado.
   - Uma falha ao carregar a sugestão (banco, tabela ausente, valor inválido) **não derruba o Plano**: vira `suggestion: null`, e o log recebe só `plano sugestao=indisponivel classe=<ClasseDoErro>`, sem valores.

6. **Linha na tela Plano (`contribution-suggestion.tsx`, novo, dentro de `PlanSimulator`).**
   - Fica entre o campo "Quanto você vai aplicar?" e o seletor de modo, nos dois modos.
   - **`available`:**
     - Primeira linha (`styles.plain`): "Sugerido pelo saldo: R$ 4.499", seguida do botão "Usar" (`SecondaryButton`, com `aria-label="Usar R$ 4.499 como aporte"`).
     - Segunda linha (`styles.detail`), a conta:
       - com obrigações: "Caixa R$ 8.000 − reserva R$ 2.000 − obrigações R$ 1.500,50 · sincronizado em 12/12".
       - sem obrigações (`obligationsConsidered = false`): "Caixa R$ 8.000 − reserva R$ 2.000 · obrigações não consideradas · sincronizado em 12/12".
     - Valores por `formatBRLShort` (sem ",00" quando o valor é inteiro em reais), sinal de menos tipográfico "−". Data por `formatDayMonth` (SPEC-113), "DD/MM" ou "DD/MM/AAAA" quando o ano difere.
     - Com sugestão R$ 0, a linha é a mesma ("Sugerido pelo saldo: R$ 0"), com a conta e o botão "Usar".
   - **`stale`:** uma linha só, sem botão: "Sem sugestão pelo saldo: o caixa foi sincronizado em 01/12, há mais de 7 dias."
   - **`no_accounts`:** uma linha só, sem botão: "Sem sugestão pelo saldo: nenhuma conta de depósito sincronizada."
   - **`null`:** nada aparece. A tela fica idêntica à de hoje.
   - Os textos ficam em `plan-text.ts` (`SUGGESTION_TEXT`). Nenhum texto usa "recomendado", "recomendação", "ideal", "deveria" ou "sugerimos": é sempre "Sugerido pelo saldo".

7. **Ação "Usar".**
   - Copia o valor para o campo no mesmo formato do aporte padrão, sem o "R$ " (`formatBRL(suggestedCents)` sem o prefixo, ex.: "4.499,00").
   - Dispara o recálculo das ordens na hora, sem a espera de 250 ms (mesmo caminho de `changeText`, com atraso 0), cancelando qualquer pedido pendente.
   - A sugestão **nunca** é copiada sem o clique: ao abrir a tela, o campo continua com o aporte padrão (RF-26). Depois de "Usar", o usuário pode digitar outro valor normalmente, e nada volta a trocá-lo. A sugestão não muda enquanto a página está aberta: ela é lida uma vez, no servidor.
   - Nada é gravado ao clicar em "Usar". A preferência "Aporte padrão" não muda.

8. **Ordens e fechamento continuam iguais.**
   - `POST /api/plano/simular` e o contrato `PlanSimulation` não mudam: recebem o aporte do campo (RN-27, "não muda o cálculo das ordens").
   - O fechamento (RN-24) grava o aporte que estiver no campo no momento de concluir, venha ele da digitação ou de "Usar". O registro não guarda a sugestão, o caixa nem a reserva.
   - A frase da tela Hoje (RN-25) continua usando o aporte padrão.

9. **Sigilo.** Caixa, reserva, obrigações e sugestão aparecem só na tela do próprio usuário. Não vão para log, mensagem de erro, resposta de erro nem serviço externo. Os logs novos têm só a operação e a classe do erro.

10. **Documentação.**
    - `docs/arquitetura/modelo-de-dados.md`: a coluna `preferences.reserve_cents` (padrão 0, não negativa).
    - `docs/arquitetura/api.md`: `reserveCents` no `GET`/`PATCH /api/preferencias` (corrigindo o método, que está como `PUT` na tabela) e a validação.
    - `docs/dominio/glossario.md`: "Aporte sugerido pelo saldo" (`suggestedContribution`, `ContributionSuggestionDto`), "Reserva" (`reserveCents` / `reserve_cents`), "Obrigações próximas" (`dueObligationsCents`) e `obligationsConsidered`.
    - `docs/ux/telas-e-navegacao.md`: na seção Plano, a linha "Sugerido pelo saldo" e a ação "Usar" na Abertura, com a regra de que o campo nunca é trocado sozinho; na seção Perfil, a reserva; na seção Finanças, a frase sobre a tela Plano passa a apontar para a seção Plano.
    - A story 9.2 recebe o checklist, as tarefas, os arquivos alterados e as evidências.

## Telas

### aporte-sugerido

**Rota:** `/plano` (seção de abertura, entre o campo do aporte e o seletor de modo)

**O que aparece:**
- A linha "Sugerido pelo saldo: R$ X" com o botão "Usar" e, abaixo, a conta (caixa − reserva − obrigações) e a data da sincronização.
- No lugar dela, quando não há sugestão, a frase que diz por quê.
- Sem conexão de Open Finance, nada novo.

**Ações:**
- "Usar": copia o valor para o campo "Quanto você vai aplicar?" e recalcula as ordens na hora.
- Digitar no campo, trocar o modo e concluir o mês funcionam como hoje.

**Estados:**

| Estado | Como chegar | Captura |
|---|---|---|
| padrao | Conexão com uma conta corrente de R$ 8.000,00 sincronizada há 1 dia e reserva R$ 2.000,00: "Sugerido pelo saldo: R$ 6.000", "Usar" e "Caixa R$ 8.000 − reserva R$ 2.000 · obrigações não consideradas · sincronizado em DD/MM". O campo mostra o aporte padrão (5.000,00) | sim |
| usado | O estado `padrao` depois de clicar em "Usar": campo com 6.000,00 e ordens recalculadas | sim |
| zero | Conta de R$ 1.500,00 e reserva R$ 2.000,00: "Sugerido pelo saldo: R$ 0" com a conta | sim |
| antigo | A conta com `observed_at` de 10 dias atrás: "Sem sugestão pelo saldo: o caixa foi sincronizado em DD/MM, há mais de 7 dias." | sim |
| sem-contas | Conexão sem conta de depósito: "Sem sugestão pelo saldo: nenhuma conta de depósito sincronizada." | sim |
| sem-conexao | Nenhuma conexão no ambiente: a tela Plano como hoje | não (é a tela atual, já capturada pelos testes do Plano) |
| com-obrigacoes | Conta de R$ 8.000,00, reserva R$ 2.000,00 e obrigações de R$ 1.500,50: "R$ 4.499" e a conta com obrigações | não (só existe depois da SPEC-115; coberto por unitário do componente) |

### perfil-reserva

**Rota:** `/perfil` (seção Plano)

**O que aparece:** o campo "Reserva (R$)" depois de "Aporte padrão", com a nota "Valor que fica na conta e não entra no aporte sugerido pelo saldo."

**Ações:** "Salvar" grava a reserva com os outros campos do plano.

**Estados:**

| Estado | Como chegar | Captura |
|---|---|---|
| padrao | Usuário sem reserva salva: campo com "0,00" | sim |
| invalido | Reserva "-10" e "Salvar": "Valor inválido. Use números, com vírgula para os centavos." | não (coberto por unitário e e2e) |

**Referência:** nenhuma. Segue `DESIGN.md`: texto simples, um botão secundário, sem cartão, cor nova nem destaque. "Usar" é o único elemento novo de ação.

## Critérios de aceite

| ID | Critério | Verificação |
|---|---|---|
| CA1 | RN-27: com caixa R$ 8.000,00, reserva R$ 2.000,00 e obrigações R$ 1.500,50, `suggestedContribution` devolve `{ cents: 449_900, obligationsConsidered: true }` (R$ 4.499) | unitário (`packages/core/test/suggested-contribution.test.ts`, teste "RN-27: caixa 8.000 − reserva 2.000 − obrigações 1.500,50 sugere 4.499") |
| CA2 | RN-27: caixa menor que reserva mais obrigações dá `cents: 0`, nunca negativo. O arredondamento é sempre para baixo ao real inteiro (100.099 → 100.000; 99 → 0) e o resultado nunca passa do caixa | unitário (`suggested-contribution.test.ts`, nomes citando RN-27) |
| CA3 | RN-27: `dueObligationsCents = null` conta como zero e dá `obligationsConsidered: false`; `0` dá `true`. Valor não inteiro ou negativo em qualquer entrada lança `RangeError` | unitário (`suggested-contribution.test.ts`) |
| CA4 | `suggestedContribution` e seus tipos saem por `@ankyra/core`, e o pacote continua puro (sem rede, banco, relógio nem framework) | unitário (`package-purity.test.ts`, `import-restrictions.test.ts`) |
| CA5 | A migração `0018` cria `preferences.reserve_cents bigint not null default 0` com `CHECK (reserve_cents >= 0)`. Linhas existentes ficam com 0, e um `UPDATE` com valor negativo é recusado pelo banco | integração (`schema.test.ts`) |
| CA6 | `GET /api/preferencias` devolve `reserveCents` (0 sem linha). `PATCH` com `reserveCents` inteiro de 0 ao teto grava e devolve o valor; negativo, fracionário, texto ou acima do teto dá `422` com `campos: [{ campo: "reserveCents" }]`, sem o valor na resposta | unitário (`preferences/handlers.test.ts`) + integração (repositório no banco de teste) |
| CA7 | Perfil: o campo "Reserva (R$)" abre com o valor salvo, recusa vazio, negativo e texto malformado sem enviar nada, aceita zero e envia `reserveCents` no `PATCH`. Depois de recarregar, o valor salvo volta | unitário (`plan-preferences-form.test.tsx`, `perfil/page.test.tsx`) + e2e (`perfil.spec.ts`) |
| CA8 | RN-26: `loadContributionSuggestion` devolve `null` sem conexão no ambiente configurado (inclusive quando só há conexão do outro ambiente), `no_accounts` com conexão e sem conta de depósito, `stale` quando o caixa passou de 7 dias e `available` com caixa, reserva, obrigações, `syncedAt` e a sugestão quando o caixa é recente | integração (`contribution-suggestion.test.ts`, banco de teste, nomes citando RN-26 e RN-27) |
| CA9 | Enquanto o `FinancesDto` não tem o bloco `obrigacoes`, `dueObligationsFrom` devolve `null`, e a sugestão sai com `obligationsConsidered: false` e `dueObligationsCents: null` | unitário (`contribution-suggestion.test.ts`) |
| CA10 | Uma falha em `loadContributionSuggestion` não derruba o Plano: `loadSessionPlan` devolve `ready` com `suggestion: null`, e o log tem só a classe do erro. Nos estados `closed` e `blocked` o serviço não é chamado | unitário (`session-plan` com o serviço falso) |
| CA11 | A linha mostra "Sugerido pelo saldo: R$ X", o botão "Usar" e a conta com caixa, reserva e obrigações (ou "obrigações não consideradas") e a data. `stale` e `no_accounts` mostram a frase do motivo, sem botão. Com `null`, nada aparece. Nenhum texto da tela contém "recomend" | unitário (`contribution-suggestion.test.tsx`, `plan-text` com busca pelo termo) |
| CA12 | "Usar" copia o valor para o campo ("4.499,00") e pede o recálculo na hora. Ao abrir a tela, o campo tem o aporte padrão. Depois de digitar outro valor, ou depois de "Usar" e digitar de novo, o campo mantém o que foi digitado | unitário (`plan-simulator.test.tsx`, `fetch` falso) + e2e |
| CA13 | `POST /api/plano/simular` e `PlanSimulation` não mudam. Concluir o mês depois de "Usar" grava `contributionCents` igual à sugestão; concluir com um valor digitado grava o valor digitado (RN-24) | unitário (testes atuais de `plan/handlers` sem mudança) + e2e (`zz-plan-suggestion.spec.ts`) |
| CA14 | Sem conexão de Open Finance, a tela Plano é a de hoje: nenhuma linha nova e os testes atuais do Plano continuam verdes | e2e (`plan.spec.ts` sem mudança, mais um passo em `zz-plan-suggestion.spec.ts` sem conexão) |
| CA15 | Nenhum log, mensagem ou resposta de erro contém caixa, reserva, obrigações ou sugestão | unitário (busca nos logs e respostas gerados com valores marcados) |
| CA16 | `make lint`, `make test`, `make e2e` e `make screenshots` verdes, com `aporte-sugerido--{padrao,usado,zero,antigo,sem-contas}--{celular,computador}.png` e `perfil-reserva--padrao--{celular,computador}.png` | comando |

**Casos adversariais:**
- **Valor digitado sobrescrito sem querer:** a sugestão é lida uma vez, no servidor, e só entra no campo pelo clique em "Usar" (CA12).
- **Caixa de outro ambiente:** uma conexão de sandbox não gera sugestão em produção, e o contrário também. O serviço filtra as conexões e o `loadFinances` filtra as contas pelo ambiente (CA8).
- **Caixa antigo:** passa de 7 dias e não gera número, só o motivo (CA8, CA11).
- **Reserva inválida pela API:** negativa, fracionária, texto ou acima do teto dá `422` sem eco do valor (CA6). O banco também recusa negativa (CA5).
- **Reserva maior que o caixa:** a sugestão é R$ 0 (CA2).
- **Falha ao ler o caixa:** o Plano continua funcionando, sem a linha (CA10).
- **Mês concluído ou bloqueado:** a tela mostra o fechamento ou o bloqueio, sem sugestão (CA10).
- **Sugestão acima do teto do campo** (R$ 999.999.999.999,99): na prática não ocorre. Se ocorrer, `parseBRL` recusa e o campo mostra "Valor inválido...", sem quebrar a tela.
- **Vazamento de dado financeiro:** CA15.
- **Sessão ausente:** as rotas e a página já exigem sessão; nada muda.
- **Abuso de limite:** não se aplica. A sugestão é calculada ao abrir a página e não tem rota própria.

## Fora de escopo

- Ler e somar as obrigações de cartões e empréstimos: a SPEC-115 (cartões) e a SPEC-116 (parcelas) trocam o corpo de `dueObligationsFrom`. Até lá, a linha diz "obrigações não consideradas".
- Mudar o aporte padrão sozinho, guardar a sugestão no fechamento ou mostrá-la na tela Hoje.
- Qualquer recomendação de quanto aplicar além da conta de RN-27.
- Rota de API própria para a sugestão, ou atualizar a sugestão com a página aberta.
- Mostrar o caixa ou a reserva na tela Finanças (SPEC-118).

## Desenho técnico

**Arquivos:**
- `packages/core/src/suggested-contribution.ts` (novo), `packages/core/src/index.ts` e `packages/core/test/suggested-contribution.test.ts`.
- `apps/web/drizzle/0018_preferences_reserve.sql` e `drizzle/meta` (gerados pelo `drizzle-kit`), `apps/web/src/db/schema.ts` e `apps/web/src/db/schema.test.ts`.
- `apps/web/src/server/contracts/preferences.ts` (`reserveCents` no schema e no DTO) e `apps/web/src/server/contracts/plan.ts` (`ContributionSuggestionDto`).
- `apps/web/src/server/preferences/repository.ts`, `session-preferences.ts` e os testes (`handlers.test.ts`, `session-preferences.test.ts`).
- `apps/web/src/server/plan/contribution-suggestion.ts` (novo: `loadContributionSuggestion`, `dueObligationsFrom`) e `contribution-suggestion.test.ts`.
- `apps/web/src/server/plan/session-plan.ts` (`suggestion` no estado `ready`) e o teste.
- `apps/web/src/app/(app)/plano/`: `page.tsx`, `plan-simulator.tsx`, `plan-text.ts` (`SUGGESTION_TEXT`), `contribution-suggestion.tsx` (novo) e os testes (`page.test.tsx`, `plan-simulator.test.tsx`, `contribution-suggestion.test.tsx`).
- `apps/web/src/app/(app)/perfil/`: `page.tsx`, `plan-preferences-form.tsx`, `perfil-text.ts` e os testes.
- `tests/e2e/zz-plan-suggestion.spec.ts` (novo), `tests/e2e/perfil.spec.ts` e `tests/e2e/telas/plan-suggestion.spec.ts` (novo), usando os helpers de contas da SPEC-113 (`seedOpenFinanceAccounts`, `clearOpenFinanceAccounts`) e `removeMonthCloses`. Os testes devolvem `reserveCents` a 0 ao terminar.
- `docs/arquitetura/modelo-de-dados.md`, `docs/arquitetura/api.md`, `docs/dominio/glossario.md`, `docs/ux/telas-e-navegacao.md` e a story 9.2.

**Dados:**

| Tabela | Coluna | Tipo |
|---|---|---|
| `preferences` | `reserve_cents` | `bigint not null default 0`, `CHECK (reserve_cents >= 0)` |

**Nomes em inglês (para o glossário):**

| Termo da documentação | Nome no código |
|---|---|
| Aporte sugerido pelo saldo | `suggestedContribution`, `ContributionSuggestionDto`, `loadContributionSuggestion` |
| Reserva | `reserveCents` / `reserve_cents` |
| Obrigações próximas | `dueObligationsCents`, `dueObligationsFrom` |
| Obrigações consideradas | `obligationsConsidered` |

**Decisões:**
- **Frescor decidido no serviço, não no núcleo.** A assinatura do contrato do épico (`suggestedContribution({ availableCashCents, reserveCents, dueObligationsCents })`) não recebe datas. O `stale` já vem calculado por `availableCash` (RN-26, no núcleo), e o serviço só escolhe entre mostrar o motivo e chamar a conta. Assim a conta de RN-27 fica pura e com um teste por regra.
- **Obrigações por um adaptador único que hoje devolve `null`.** O bloco `obrigacoes` do `FinancesDto` nasce na SPEC-115, escrita em paralelo. Declarar o tipo aqui criaria conflito. Com o adaptador, a SPEC-115 troca uma função e o teste dela, e a tela passa a mostrar as obrigações sem outra mudança. A alternativa de ler direto as tabelas de cartões quebraria a regra de ler tudo pelo `loadFinances`.
- **Sem conexão no ambiente → `null` (tela como hoje); com conexão e sem conta → frase.** O `CashDto` não distingue "sem conexão" de "conexão sem contas". Por isso o serviço olha as conexões antes. A story pede que, sem conexão, o Plano fique como hoje, e quem conectou merece saber por que não há número.
- **Sugestão lida no servidor, uma vez por carregamento.** Não há rota nova nem atualização ao vivo. Isso garante que nada troque o campo sozinho e evita uma rota a mais com dados financeiros. Mudou a reserva no Perfil? Ao voltar ao Plano, a página recarrega a sugestão.
- **"Usar" também com R$ 0.** Num mês de rebalanceamento, aporte zero é uma escolha válida, e esconder o botão faria a linha mudar de forma conforme o valor. A decisão é do usuário.
- **Reserva em centavos, sem arredondar.** A story pede "não negativa, em centavos". O arredondamento ao real inteiro vale só para o resultado (RN-27).
- **`CHECK` no banco para a reserva.** Os outros campos de preferências não têm, mas a reserva negativa aumentaria a sugestão, o que contraria RN-27. O custo é uma linha na migração.
- **Falha da sugestão não derruba o Plano.** O plano é a função principal da tela, e a sugestão é conveniência (RF-27 tem prioridade S).
- **Formato `formatBRLShort` na linha e `formatBRL` no campo.** A linha segue a story ("R$ 4.499") e mostra centavos só quando há (obrigações de R$ 1.500,50). O campo segue o formato do aporte padrão ("4.499,00").

**ADR:** `docs/adr/0011-saude-financeira-pelo-open-finance.md` e `docs/adr/0008-apoio-a-decisao.md` (sem ADR nova).

## Testes

- **Unitários e de integração (`make test`), sem rede:**
  - `suggested-contribution.test.ts`: CA1–CA3, com "RN-27" no nome de cada teste.
  - `package-purity.test.ts` e `import-restrictions.test.ts` (existentes): CA4.
  - `schema.test.ts`: CA5.
  - `preferences/handlers.test.ts` e o teste do repositório: CA6 e parte de CA15.
  - `plan-preferences-form.test.tsx` e `perfil/page.test.tsx`: CA7.
  - `contribution-suggestion.test.ts` (banco de teste, contas e conexões semeadas nos dois ambientes): CA8 e CA9.
  - Teste de `session-plan`: CA10 e parte de CA15.
  - `contribution-suggestion.test.tsx`, `plan-simulator.test.tsx` e `page.test.tsx`: CA11 e CA12.
- **Ponta a ponta (`make e2e`):** `zz-plan-suggestion.spec.ts`. Ordem dos passos:
  1. Sem conexão, o Plano não tem "Sugerido pelo saldo" (CA14).
  2. Com uma conta de R$ 8.000,00 recente e reserva de R$ 2.000,00 (`PATCH /api/preferencias`), a linha mostra "R$ 6.000" e "obrigações não consideradas", e o campo continua com 5.000,00.
  3. "Usar" leva o campo a 6.000,00 e as ordens mudam. Digitar 1.000,00 mantém 1.000,00.
  4. "Usar" de novo e concluir o mês: o fechamento tem aporte de R$ 6.000,00 (CA13).
  5. Com a conta de 10 dias atrás, aparece a frase do caixa antigo.

  `perfil.spec.ts` ganha a reserva (salva, recarrega, recusa negativa). Ao terminar, os testes apagam as contas e os fechamentos e voltam a reserva para 0.
- **Capturas (`make screenshots`):** `tests/e2e/telas/plan-suggestion.spec.ts`, com os estados marcados "sim" nas tabelas de Telas.
- Nenhum teste altera `config/metodologia-v1.json` nem `docs/dominio/vetores-de-teste.md`.

## Passos de produção

- A migração `0018_preferences_reserve.sql` roda pelo fluxo normal de deploy. A reserva começa em R$ 0 para o usuário existente.
- Depois do deploy, conferir no Perfil o valor da reserva desejada e abrir o Plano.

## Riscos e dúvidas

- **Forma do bloco `obrigacoes`:** a SPEC-115 define o nome do campo do total de vencidas e próximas. Esta spec só exige que ela troque `dueObligationsFrom` e devolva `null` enquanto os dados de obrigações não forem confiáveis.
- **Obrigações parciais:** entre a SPEC-115 (cartões) e a SPEC-116 (parcelas), as obrigações cobrem só os cartões. A frase "obrigações não consideradas" deixa de aparecer na SPEC-115. Cabe a ela, ou à 116, dizer na linha que as parcelas ainda não entram.
- **Caixa sem poupança:** pela SPEC-113, a poupança não entra no caixa (RN-26). A sugestão herda isso. Se o dono quiser contar a poupança, a mudança é em RN-26.

## Histórico

- 2026-12-13: criação, seguindo o contrato comum do épico 9 e as decisões da SPEC-113.
