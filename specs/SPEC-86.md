# SPEC-86: feat: traz preço médio e quantidade da instituição para a estimativa de imposto

**Issue:** #86 · **PRD:** F9, F11 (RF-23, RN-15) · **Fonte do escopo:** `docs/stories/7.5.preco-medio-e-quantidade-da-instituicao.story.md` · **Classe:** implementacao-complexa · **Tamanho:** M
**Status:** rascunho · **Atualizada em:** 2026-12-09

## Contexto

A issue #56 (`SPEC-56`) entregou a estimativa informativa de imposto nas vendas de ETF (RN-15: 15% sobre o ganho quando há `quantity` inteira `>= 1` e `averagePriceCents >= 1`, com `missingData` na ausência desses dados; LCI/LCA isentas; demais títulos não calculados). As issues #82–#85 entregaram a sincronização por Open Finance (Pluggy), o mapeamento automático/manual e a reconciliação periódica. Até aqui, porém, `syncLinkedPosition` não preenche `quantity` nem `averagePriceCents` nas posições criadas com `origin = "open_finance"`, e a interface de `/carteira/posicoes` não indica a procedência por campo nem protege valores complementados manualmente contra futuras sincronizações.

**Limitação explícita do contrato da Pluggy:** conforme a documentação oficial da Pluggy (`Investment` object), o agregador expõe `quantity`, `value`, `amount`, `amountOriginal`, `amountProfit`, `balance` e `type`, **não** fornecendo um campo semântico de preço médio fiscal de aquisição.

## Objetivo

Importar a quantidade inteira válida informada pela instituição para ETFs reconhecidos por `taxTreatment` (`SPEC-56`) nas posições `open_finance` — sem fabricar preço médio a partir de `amountOriginal / quantity` nem arredondar frações —, persistir a procedência por campo (`quantity_source` e `average_price_source`) para dar precedência aos dados informados pelo usuário sobre novas sincronizações, e exibir a procedência na tela `/carteira/posicoes` permitindo complementar ou corrigir o preço médio manualmente.

## Comportamento esperado

1. **Escopo de ativos e contrato da Pluggy na sincronização (`syncConnection` / `syncLinkedPosition`):**
   - Aplica-se exclusivamente a investimentos cujo código normalizado na posição seja reconhecido como ETF por `taxTreatment(code) === "etf"` em `@ankyra/core` (`SPEC-56` / RN-15). Posições `"exempt"` (LCI/LCA) e `"not-calculated"` não importam `quantity` nem `averagePriceCents` da instituição (`null`).
   - **Quantidade da instituição:** é considerada válida somente quando for número finito, inteiro seguro (`Number.isSafeInteger(q)`), `>= 1` e `<= MAX_QUANTITY` (`1_000_000_000_000`, contrato da `SPEC-56`). Quantidade fracionária (ex.: `10.5`), zero, negativa, ausente (`null`/`undefined`) ou acima do teto **não** é arredondada: resulta em `null` na posição vinculada (mantendo `investments.quantity` bruto da `SPEC-82`).
   - **Preço médio da instituição:** **nunca** derivar `amountOriginal / quantity` nem outro cálculo aproximado como preço médio fiscal. Utilizar preço médio vindo da instituição apenas se houver campo semântico explícito e válido (`averagePrice` positivo conversível para centavos inteiros `>= 1` e `<= MAX_POSITION_CENTS`); na ausência desse campo no contrato atual da Pluggy, o preço médio vindo da instituição é `null`, preservando `missingData` na estimativa de imposto (`SPEC-56`).
   - O descarte de `quantity` fracionária ou a ausência de preço médio na origem **não** rejeita a aquisição nem o investimento: a posição continua sendo sincronizada com `valueCents` e os demais dados válidos.

2. **Procedência por campo (`quantity_source` e `average_price_source`) e precedência do dado manual:**
   - Nova migração `apps/web/drizzle/0015_position_tax_provenance.sql` adiciona à tabela `positions`:
     - `quantity_source` (`text`, nullable, `CHECK IN ('manual', 'institution')`)
     - `average_price_source` (`text`, nullable, `CHECK IN ('manual', 'institution')`)
   - `PositionDto` passa a incluir `quantitySource: "manual" | "institution" | null` e `averagePriceSource: "manual" | "institution" | null`.
   - **Na atualização por sincronização (`syncLinkedPosition`):**
     - Para `quantity`: se a posição vinculada existente tiver `quantitySource === "manual"` e `quantity !== null`, o valor manual e `quantitySource = "manual"` são **preservados** intactos. Caso contrário (`null` ou `"institution"`), a posição acompanha a nova sincronização válida: grava `validInstitutionQuantity` e `quantitySource = "institution"`, ou `null` e `quantitySource = null` se a instituição deixar de informar quantidade inteira válida.
     - Para `averagePriceCents`: se a posição vinculada existente tiver `averagePriceSource === "manual"` e `averagePriceCents !== null`, o valor manual e `averagePriceSource = "manual"` são **preservados** intactos. Caso contrário, grava o preço médio explícito da instituição (atualmente `null`, `averagePriceSource = null`).
     - Permanecem intactas todas as garantias das specs anteriores: preservação de mapeamento manual (`SPEC-83`/`SPEC-84`), atomicidade transacional, monotonicidade com `pg_advisory_xact_lock` e `last_synced_at` (`SPEC-85`).
   - **Na edição pelo usuário (`PUT /api/posicoes` e `PATCH /api/posicoes/[id]`):**
     - Ao criar posição manual: `quantitySource = quantity !== null ? "manual" : null`; `averagePriceSource = averagePriceCents !== null ? "manual" : null`.
     - Ao atualizar posição existente em `PUT /api/posicoes` (`replacePositions`):
       - Se o campo vier `null`, a procedência correspondente passa a `null`.
       - Se o campo vier preenchido (`!== null`): em posição `origin = "open_finance"` cuja procedência atual do campo já seja `"institution"` e cujo valor enviado seja **igual** ao valor persistido, mantém `"institution"` (permitindo salvar alterações em outro campo, como complementar o preço médio, sem travar futuras atualizações da quantidade pela instituição). Caso contrário (valor alterado/novo ou origem `manual`/`csv`), grava `"manual"`.
     - Ao atualizar via `PATCH /api/posicoes/[id]` (`updatePosition`): qualquer alteração de `quantity` ou `averagePriceCents` grava `"manual"` quando preenchido ou `null` quando limpo.
     - `PUT /api/posicoes` e `PATCH /api/posicoes/[id]` continuam preservando `origin` (`"open_finance"` nunca vira `"manual"`).

3. **Estimativa de imposto (`POST /api/plano/simular`) e interface (`/carteira/posicoes`):**
   - `apps/web/src/server/plan/simulation.ts` continua lendo `quantity` e `averagePriceCents` de `positions` sem alterar `packages/core/src/tax.ts`:
     - ETF `open_finance` com `quantity` vinda da instituição e sem `averagePriceCents`: `missingData` acusa apenas `missing: ["averagePrice"]`.
     - ETF `open_finance` com `quantity` da instituição e `averagePriceCents` complementado manualmente: a estimativa é calculada normalmente sem `missingData`.
   - Na tela `/carteira/posicoes` (`PositionsEditor`):
     - Cada linha exibe a procedência da posição (`"Origem: Open Finance"`, `"Origem: CSV"` ou `"Origem: Manual"`).
     - Os campos `Preço médio` e `Quantidade` exibem indicação de procedência abaixo/junto do campo:
       - Quando `source === "institution"`: `"Da instituição"`
       - Quando `origin === "open_finance"` e `source === "manual"`: `"Informado por você"`
       - Quando `origin === "open_finance"`, `taxTreatment(code) === "etf"` e `averagePriceCents === null`: `"Sem preço médio na instituição — informe para estimar imposto"`
     - O usuário consegue preencher ou corrigir manualmente o `Preço médio` (e `Quantidade`) em posições `open_finance` e salvar em `/carteira/posicoes`, preservando `origin = "open_finance"` e os demais campos sincronizados.

## Telas

### posicoes-procedencia

**Rota:** `/carteira/posicoes` (editor de posições / `PositionsEditor`)

**O que aparece:**
- Lista de posições com a indicação de origem na linha (`Origem: Open Finance`, `Origem: CSV`, `Origem: Manual`).
- Nos campos `Quantidade` e `Preço médio` de posições Open Finance, a procedência por campo (`Da instituição`, `Informado por você` ou o aviso de ausência de preço médio na instituição para ETFs).

**Ações:**
- Preencher/corrigir `Preço médio` (ou `Quantidade`) de uma posição Open Finance e salvar em `"Salvar posições"`, preservando a origem `open_finance` e demais dados sincronizados.

**Estados:**

| Estado | Como chegar | Captura |
|---|---|---|
| padrao | Posição ETF `open_finance` sincronizada com `quantity` da instituição (`institution`) e `averagePriceCents = null`, ao lado de posição manual | sim |
| complementado | Mesma posição ETF `open_finance` após o usuário preencher e salvar `averagePriceCents` (`manual`), mantendo `quantity` como `institution` | sim |

**Referência:** nenhuma

## Critérios de aceite

| ID | Critério | Verificação |
|---|---|---|
| CA1 | Na sincronização (`syncConnection`), ETF (`taxTreatment(code) === "etf"`) com quantidade inteira válida (`>= 1` e `<= MAX_QUANTITY`) grava `positions.quantity` e `quantity_source = "institution"`, mantendo `average_price_cents = null` e `average_price_source = null` na ausência de preço médio semântico na Pluggy (sem usar `amountOriginal / quantity`) | unitário/integração (`apps/web/src/server/open-finance/connection.test.ts`) |
| CA2 | Quantidade fracionária (ex.: `10.5`), zero, negativa ou ausente na Pluggy **não** é arredondada: `positions.quantity` e `quantity_source` permanecem `null`, sem rejeitar a posição nem apagar `valueCents` | unitário/integração (`connection.test.ts`) |
| CA3 | Ativos não-ETF por `taxTreatment` (`"exempt"` como LCI/LCA e `"not-calculated"`) não importam `quantity` nem `averagePriceCents` da instituição (`null`), mesmo quando a Pluggy envia `quantity` inteira | unitário/integração (`connection.test.ts`) |
| CA4 | Precedência do dado manual: quando o usuário já informou `averagePriceCents` ou `quantity` (`source = "manual"`), uma nova sincronização válida (`syncConnection`) atualiza `valueCents` e preserva integralmente os valores manuais e suas procedências `"manual"`; quando `quantity_source = "institution"`, a quantidade acompanha a nova sincronização | unitário/integração (`connection.test.ts`, `apps/web/src/server/positions/repository.test.ts`) |
| CA5 | Em `PUT /api/posicoes` e `PATCH /api/posicoes/[id]`, complementar/alterar `averagePriceCents` em posição `open_finance` grava `average_price_source = "manual"` e preserva `origin = "open_finance"` e `quantity_source = "institution"` quando a quantidade vinda da instituição não foi alterada; limpar o campo grava `source = null` | unitário/integração (`apps/web/src/server/positions/repository.test.ts`, `handlers.test.ts`) |
| CA6 | Na simulação de venda (`POST /api/plano/simular`), ETF `open_finance` com `quantity` da instituição e sem `averagePriceCents` retorna `missingData` apenas para `["averagePrice"]`; após o usuário informar `averagePriceCents`, calcula `estimatedCents` sem `missingData` | unitário/integração (`apps/web/src/server/plan/simulation.test.ts`) |
| CA7 | Na UI `/carteira/posicoes` (`PositionsEditor`), posições `open_finance` exibem `Origem: Open Finance`, rótulo `"Da instituição"` para campo com fonte `"institution"`, `"Informado por você"` para campo com fonte `"manual"` e `"Sem preço médio na instituição — informe para estimar imposto"` quando ETF sem preço médio | unitário (`apps/web/src/app/(app)/carteira/posicoes/positions-editor.test.tsx`) + `e2e` (`tests/e2e/positions.spec.ts`) |
| CA8 | Fluxo ponta a ponta com usuário autenticado: posição ETF `open_finance` com quantidade da instituição e sem preço médio é exibida com procedência em `/carteira/posicoes`, permite complementar o preço médio e salvar via `PUT /api/posicoes`, mantendo `origin = "open_finance"`, `quantitySource = "institution"` e `averagePriceSource = "manual"` após recarregar | `e2e` (`tests/e2e/positions.spec.ts`) |
| CA9 | Casos adversariais no fluxo E2E de `/carteira/posicoes`: usuário não autenticado em `/carteira/posicoes` redireciona para `/entrar`; entrada vazia/inválida ou maliciosa (`<script>alert(1)</script>`) no campo de preço médio ou código é rejeitada com erro de validação sem gravar; tentativa de `PATCH /api/posicoes/[id]` de outro usuário responde `404` sem alterar dados; duplo envio do mesmo `PUT /api/posicoes` é idempotente sem duplicar posições | `e2e` (`tests/e2e/positions.spec.ts`) |
| CA10 | `make lint`, `make test`, `make e2e` e `make screenshots` (gerando `posicoes-procedencia--padrao--{celular,computador}.png` e `posicoes-procedencia--complementado--{celular,computador}.png`) passam verdes | comando (`make lint`, `make test`, `make e2e`, `make screenshots`) |

**Casos adversariais não aplicáveis:** abuso de limite — o limite de `MAX_POSITIONS` (`200`), `MAX_POSITION_CENTS` e `MAX_QUANTITY` já existe e é testado na `SPEC-44`/`SPEC-56`, e esta issue não cria novo limite numérico nem novo endpoint de criação aberta.

## Fora de escopo

- Alterar a fórmula ou regras de imposto em `packages/core/src/tax.ts` (`SPEC-56` / RN-15).
- Reconstrução de preço médio fiscal por histórico de transações (`GET /investments/{id}/transactions`) ou cálculo aproximado via `amountOriginal / quantity`.
- Edição de `docs/design.md`.

## Desenho técnico

**Arquivos e módulos:**
- `apps/web/src/db/schema.ts` + migração `apps/web/drizzle/0015_position_tax_provenance.sql` (`quantity_source`, `average_price_source` com `CHECK IN ('manual', 'institution')`)
- `apps/web/src/server/contracts/positions.ts` (`FieldProvenance = "manual" | "institution"`, `quantitySource` e `averagePriceSource` em `PositionDto`)
- `apps/web/src/server/open-finance/connection.ts` e `repository.ts` (`syncLinkedPosition` com `taxTreatment` de `@ankyra/core`, validação de inteiro `[1, MAX_QUANTITY]` sem arredondamento e preservação de campos `"manual"`)
- `apps/web/src/server/positions/repository.ts` e `handlers.ts` (derivação e persistência de `quantitySource` e `averagePriceSource` em `replacePositions` e `updatePosition`, preservando `"institution"` quando valor vindo da instituição não foi alterado)
- `apps/web/src/app/(app)/carteira/posicoes/positions-editor.tsx` e `positions.module.css` (exibição de origem e procedência por campo)
- `apps/web/src/server/open-finance/connection.test.ts`, `apps/web/src/server/positions/repository.test.ts`, `handlers.test.ts`, `apps/web/src/server/plan/simulation.test.ts`, `apps/web/src/app/(app)/carteira/posicoes/positions-editor.test.tsx`
- `tests/e2e/positions.spec.ts`, `tests/e2e/telas/` (capturas `posicoes-procedencia--padrao` e `complementado`) e `tests/e2e/run.mjs` (se necessário registrar novo spec de telas)
- `docs/arquitetura/modelo-de-dados.md` e `docs/stories/7.5.preco-medio-e-quantidade-da-instituicao.story.md`

**Dados:**
- `positions.quantity_source` (`text`, nullable, `CHECK (quantity_source IN ('manual', 'institution'))`)
- `positions.average_price_source` (`text`, nullable, `CHECK (average_price_source IN ('manual', 'institution'))`)

**Interfaces:**
- `PositionDto` passa a retornar `quantitySource: "manual" | "institution" | null` e `averagePriceSource: "manual" | "institution" | null`.
- Contratos de entrada de `PUT /api/posicoes` e `PATCH /api/posicoes/[id]` permanecem retrocompatíveis (procedência é gerenciada no servidor).

**Decisões:**
- **Procedência por campo em `positions` (`quantity_source` e `average_price_source`)** — permite proteger o preço médio informado manualmente pelo usuário enquanto a quantidade vinda da instituição continua acompanhando novas sincronizações (recomendação da triagem + diretriz do mantenedor). Alternativa descartada: inferir procedência apenas por `positions.origin`.
- **Restringir importação da instituição a `taxTreatment(code) === "etf"` sem arredondamento e sem `amountOriginal / quantity`** — preserva fielmente `SPEC-56` e evita fabricação de custo fiscal (decisão do mantenedor + contrato oficial da Pluggy que não traz preço médio). Alternativa descartada: calcular `amountOriginal / quantity` ou arredondar frações.
- **Preservar `quantity_source = "institution"` em `PUT /api/posicoes` quando o valor da quantidade não mudou** — evita que complementar apenas o preço médio em `/carteira/posicoes` converta acidentalmente a quantidade sincronizada em `"manual"`. Alternativa descartada: marcar todos os campos da linha como `"manual"` em todo `PUT`.

**Fontes da documentação:**
- Pluggy Investments API (`docs.pluggy.ai`) — campos do objeto `Investment`: `quantity`, `value`, `amount`, `amountOriginal`, `amountProfit`, `balance`, `type` (sem campo de preço médio fiscal de aquisição).
- `drizzle-orm` `0.45.4`, `zod` `4.6.7`.

**ADR:** nenhum.

## Testes

- Unitários e integração (`make test`): `connection.test.ts` (CA1–CA4), `positions/repository.test.ts` e `handlers.test.ts` (CA4, CA5), `plan/simulation.test.ts` (CA6), `positions-editor.test.tsx` (CA7).
- Ponta a ponta (`make e2e`): `tests/e2e/positions.spec.ts` (CA7, CA8, CA9).
- Screenshots (`make screenshots`): `posicoes-procedencia--padrao--{celular,computador}.png` e `posicoes-procedencia--complementado--{celular,computador}.png` (CA10).
- Lint e typecheck: `make lint`.

## Passos de produção

- Executar a migração Drizzle `0015_position_tax_provenance.sql` no banco de produção antes do deploy.

## Riscos e dúvidas

- Nenhum relevante: todas as regras de procedência, escopo de ativos e ausência de preço médio na Pluggy foram confirmadas na triagem.

## Histórico

- 2026-12-09: criação.
