# SPEC-83: feat: adiciona o mapeamento automático para as seis classes

**Issue:** #83 · **PRD:** F11 (RF-15) · **Fonte do escopo:** `docs/stories/7.2.mapeamento-automatico-para-as-seis-classes.story.md` · **Classe:** implementacao-complexa · **Tamanho:** M
**Status:** rascunho · **Atualizada em:** 2026-12-09

## Contexto

A issue #82 (Story 7.1) trouxe o cliente do agregador Open Finance (Pluggy), o fluxo de conexão e a persistência bruta dos investimentos em `connections` e `investments`. Para que esses ativos alimentem a carteira e o plano mensal sem violar a metodologia, é necessário classificá-los automaticamente para as seis classes da RN-13 (`CDI`, `IMAB5`, `IBOV`, `IMAB5P`, `IRFM`, `GLOBAL`) distinguindo o que é inequívoco do que exige revisão humana. Esta issue implementa a Story 7.2 do `EPIC-7` (F11 / RF-15): o mapeamento automático com os quatro estados (`mapeado`, `sugerido`, `pendente` e `fora da estratégia`), a integração transacional com `positions` e a preservação de classificações manuais e garantias da `SPEC-82`.

## Objetivo

Cada investimento sincronizado via Open Finance passa a ser classificado automaticamente nos estados `mapeado`, `sugerido`, `pendente` ou `fora da estratégia`, de modo que apenas posições com classe confirmada (`mapeado` ou confirmadas manualmente) entrem no cálculo da carteira após uma aquisição completa e válida.

## Comportamento esperado

1. **Classificação pura no núcleo (`packages/core`):**
   - Ao receber os metadados de um investimento sincronizado (`code`, `name`, `type`, `subtype`), a função pura `classifyAggregatorInvestment` aplica as regras em ordem:
     1. **Mapeado (`mapped`):** se `code` (não vazio) for reconhecido inequivocamente por `classifyPosition(code)` (RN-13: tickers exatos `LFTS11`, `B5P211`, `BOVA11`, `IBOB11`, `IB5M11`, `B5MB11`, `IRFM11`, `WRLD11`, ou prefixos `LCI`, `LCA`, `TESOURO SELIC`) ou se `code` for ausente/não reconhecido e `name` começar por prefixo inequívoco de `classifyPosition(name)` (`LCI`, `LCA`, `TESOURO SELIC`). Resultado: `status: "mapped"`, `assetClass` preenchida, `suggestedAssetClass: null`.
     2. **Sugerido (`suggested`):** quando não houver correspondência inequívoca na RN-13, mas `type`, `subtype` ou `name` indicarem uma classe provável da metodologia:
        - `CDI`: `subtype` em `["CDB", "RDB", "LC", "DI", "FIXED_INCOME_FUND"]`, ou (`type` em `["FIXED_INCOME", "MUTUAL_FUND"]` e `name` com palavra/termo `CDB`, `RDB`, `DI`, `SELIC` ou `POS-FIXADO`/`PÓS-FIXADO`);
        - `IMAB5`: `name` com `IMA-B 5`, `IMAB5` ou `IPCA` (sem `5+`/`IMAB5+`/`IMAB5P`);
        - `IMAB5P`: `name` com `IMA-B 5+`, `IMAB5+` ou `IMAB5P`;
        - `IRFM`: `name` com `IRF-M`, `IRFM`, `PREFIXADO`, `LTN` ou `NTN-F`;
        - `IBOV`: (`type === "EQUITY"` ou `subtype === "ETF"` ou `subtype === "STOCK"`) e `name`/`code` com `IBOV`, `BOV` ou `ACOES BRASIL`/`AÇÕES BRASIL`;
        - `GLOBAL`: `name` com `GLOBAL`, `S&P 500`, `SP500`, `IVVB11`, `ACWI`, `VT`, `EXTERIOR` ou `INTERNACIONAL`.
        Resultado: `status: "suggested"`, `assetClass: null`, `suggestedAssetClass` preenchida.
     3. **Pendente (`pending`):** quando nenhuma regra acima se aplicar. Resultado: `status: "pending"`, `assetClass: null`, `suggestedAssetClass: null`.
2. **Persistência na aquisição completa (`acquired = true`):**
   - Dentro da mesma transação de `saveAcquisition` em `apps/web/src/server/open-finance/repository.ts`:
     - Investimentos já existentes na conexão (casados por `sourceInvestmentId`) com `mappingSource = "manual"` (seja `mapped` com `assetClass` confirmada ou `outside_strategy` com `assetClass = null`) **preservam** `mappingStatus`, `assetClass`, `suggestedAssetClass` e `mappingSource`, atualizando apenas os dados financeiros e de mercado (`balanceCents`, `name`, `code`, `observedAt`, etc.).
     - Investimentos novos ou com `mappingSource = "automatic"` recebem a saída atualizada de `classifyAggregatorInvestment`.
     - Investimentos da conexão que não vieram na nova coleta completa são removidos de `investments`, e suas linhas vinculadas em `positions` (`origin = 'open_finance'`) também são removidas.
3. **Sincronização com `positions` (entrada no cálculo `atual`):**
   - Apenas investimentos com `balanceCents !== null` (BRL válido, conforme `SPEC-82`) podem gerar/atualizar linha em `positions` (com `origin = "open_finance"`):
     - `mapped` (`assetClass !== null`): cria ou atualiza a linha vinculada em `positions` com `assetClass`, `mapping = mappingSource` (`"automatic"` ou `"manual"`), `valueCents = balanceCents`, `code` normalizado (entre 1 e 60 caracteres: `code` aparado ou, na ausência, `name` aparado truncado a 60 caracteres, com fallback `"ATIVO"` se vazio), `description = name` e `updatedAt = observedAt`. Essa posição entra normalmente no cálculo de `atual`.
     - `outside_strategy` (`assetClass === null`, `mappingSource === "manual"`): cria ou atualiza a linha vinculada em `positions` com `assetClass = null`, `mapping = "manual"`, `valueCents = balanceCents`. Por ter `assetClass = null`, aparece na lista "Fora da estratégia" e **não** entra em `atual`.
     - `suggested` ou `pending` (ou qualquer investimento com `balanceCents === null`, ex.: moeda estrangeira): **não** cria linha em `positions` (e remove eventual linha vinculada anterior se o investimento tiver perdido o status confirmado). Garante que nenhuma posição sem classe confirmada entre no cálculo da carteira.
4. **Preservação das garantias da SPEC-82:**
   - Em aquisições incompletas (`replaceInvestments = false`: `UPDATING`, `WAITING_*`, `LOGIN_ERROR`, `OUTDATED`, `PARTIAL_SUCCESS` com `investments.isUpdated = false`, erro de paginação/API ou `rejected > 0`), nem `investments` nem `positions` são alterados.
   - Posições com `origin = "manual"` ou `origin = "csv"` em `positions` nunca são alteradas ou removidas pela sincronização de Open Finance.

## Telas

nenhuma (Interface: não)

## Critérios de aceite

| ID | Critério | Verificação |
|---|---|---|
| CA1 | `classifyAggregatorInvestment` classifica tickers exatos e prefixos da RN-13 (`LFTS11`, `B5P211`, `BOVA11`, `IBOB11`, `IB5M11`, `B5MB11`, `IRFM11`, `WRLD11`, `LCI`, `LCA`, `TESOURO SELIC`) como `mapped` com a classe correspondente | unitário (`packages/core/test/positions.test.ts`, citando `RN-13`) |
| CA2 | `classifyAggregatorInvestment` classifica investimentos com metadados indicativos (ex.: CDB em `FIXED_INCOME`, Tesouro IPCA+ sem vencimento explícito, ETF global/S&P 500) como `suggested` com `suggestedAssetClass` preenchida e `assetClass: null` | unitário (`packages/core/test/positions.test.ts`, citando `RN-13`) |
| CA3 | `classifyAggregatorInvestment` classifica investimentos sem correspondência (ex.: COE, fundo multimercado genérico) como `pending` com `assetClass: null` e `suggestedAssetClass: null` | unitário (`packages/core/test/positions.test.ts`, citando `RN-13`) |
| CA4 | Numa aquisição completa (`acquired = true`), investimentos `mapped` em BRL são gravados em `investments` e sincronizados em `positions` (`origin = "open_finance"`, `mapping = "automatic"`, `assetClass` preenchida), entrando no cálculo de `atual` | unitário/integração (`apps/web/src/server/open-finance/connection.test.ts` e `apps/web/src/server/positions/` ou repositório) |
| CA5 | Investimentos `suggested` e `pending` permanecem apenas em `investments` (sem linha em `positions`) e nunca entram no cálculo de `atual` da carteira | unitário/integração (`apps/web/src/server/open-finance/connection.test.ts` + `summarizePortfolio` em `packages/core`) |
| CA6 | Investimentos com classificação manual (`mappingSource = "manual"`), tanto `mapped` quanto `outside_strategy`, têm seu estado e classe preservados numa nova aquisição completa (`acquired = true`) do mesmo `sourceInvestmentId`, atualizando apenas saldo/metadados; `outside_strategy` não entra em `atual` | unitário/integração (`apps/web/src/server/open-finance/connection.test.ts`) |
| CA7 | Investimentos em moeda estrangeira (`balanceCents = null`) são classificados em `investments`, mas não geram linha em `positions` nem entram em `atual` | unitário/integração (`apps/web/src/server/open-finance/connection.test.ts`) |
| CA8 | Quando um `sourceInvestmentId` deixa de vir numa nova aquisição completa, o registro em `investments` e sua linha vinculada em `positions` são removidos; posições `manual` e `csv` permanecem intactas | unitário/integração (`apps/web/src/server/open-finance/connection.test.ts`) |
| CA9 | Numa aquisição incompleta (`acquired = false`, parcial, pendente, erro ou `rejected > 0`), `investments`, classificações manuais e `positions` vinculados permanecem inalterados | unitário/integração (`apps/web/src/server/open-finance/connection.test.ts`) |
| CA10 | `make lint` e `make test` passam verdes com todos os testes novos e existentes, sem alteração em `config/metodologia-v1.json` ou vetores | comando (`make lint` e `make test`) |

## Fora de escopo

- Tela de revisão de mapeamento e ações do usuário para confirmar sugestões ou marcar fora da estratégia (Story 7.3 / #84).
- Sincronização periódica, webhook e frescor (Story 7.4 / #85).
- Preço médio e quantidade da instituição para estimativa de imposto (Story 7.5 / #86).
- Alteração no cálculo financeiro do plano em `packages/core` além da função pura de classificação.

## Desenho técnico

**Arquivos e módulos:**
- `packages/core/src/positions.ts` e `packages/core/src/index.ts` (exportar `AggregatorMappingStatus`, `AggregatorInvestmentInput`, `AggregatorClassification`, `classifyAggregatorInvestment`)
- `packages/core/test/positions.test.ts` (testes unitários de CA1, CA2, CA3 citando `RN-13`)
- `apps/web/src/db/schema.ts` e nova migração Drizzle `apps/web/drizzle/0013_*.sql` + `apps/web/drizzle/meta/`
- `apps/web/src/server/open-finance/repository.ts` (upsert preservando `mappingSource = "manual"`, sincronização transacional com `positions` e remoção de órfãos)
- `apps/web/src/server/open-finance/connection.ts` e `connection.test.ts` (chamada a `classifyAggregatorInvestment` e cobertura dos cenários CA4–CA9)
- `apps/web/src/server/open-finance/handlers.ts` (se necessário expor `mappingStatus`/`suggestedAssetClass` no DTO interno de conexões/investimentos, sem tela)
- `docs/dominio/glossario.md` (registro dos novos termos em inglês)
- `docs/stories/7.2.mapeamento-automatico-para-as-seis-classes.story.md` (atualização ao concluir na implementação)

**Dados:**
- Em `investments` (`apps/web/src/db/schema.ts`):
  - `mappingStatus: text("mapping_status").notNull().default("pending")` com `CHECK` em `('mapped', 'suggested', 'pending', 'outside_strategy')`;
  - `mappingSource: text("mapping_source").notNull().default("automatic")` com `CHECK` em `('automatic', 'manual')`;
  - `assetClass: text("asset_class")` (classe confirmada, não nula quando `mappingStatus = 'mapped'`);
  - `suggestedAssetClass: text("suggested_asset_class")` (classe sugerida quando `mappingStatus = 'suggested'`);
  - `positionId: uuid("position_id").references(() => positions.id, { onDelete: "set null" })` (vínculo com a linha gerada em `positions`, permitindo atualização/remoção precisa sem colidir com posições `manual`/`csv`).
- Migração Drizzle gerada via `drizzle-kit generate` em `apps/web/drizzle/`.

**Interfaces:**
- `packages/core`:
  - `export type AggregatorMappingStatus = "mapped" | "suggested" | "pending" | "outside_strategy";`
  - `export interface AggregatorInvestmentInput { code: string | null; name: string; type: string | null; subtype: string | null; }`
  - `export type AggregatorClassification = { status: "mapped"; assetClass: AssetClass; suggestedAssetClass: null } | { status: "suggested"; assetClass: null; suggestedAssetClass: AssetClass } | { status: "pending"; assetClass: null; suggestedAssetClass: null };`
  - `export function classifyAggregatorInvestment(input: AggregatorInvestmentInput): AggregatorClassification`
- `apps/web/src/server/open-finance/repository.ts`:
  - `InvestmentValues` passa a incluir `classification: AggregatorClassification` (calculada na normalização/classificação antes de `saveAcquisition`).
  - `saveAcquisition` executa na mesma transação: upsert da conexão, leitura dos investimentos existentes da conexão, preservação de `mappingSource === "manual"`, remoção de investimentos ausentes da coleta (e de suas `positions` vinculadas), upsert de `investments` e sincronização das linhas `origin = "open_finance"` em `positions`.

**Decisões:**
- **Regras de classificação pura em `packages/core` (`classifyAggregatorInvestment`)** — mantém toda regra de negócio RN-13 pura, testável sem banco e reutilizável por qualquer adaptador (recomendação da triagem). Alternativa descartada: colocar heurísticas dentro de `apps/web/src/server/open-finance/`, o que espalharia regras de RN-13 fora do núcleo.
- **Estados `suggested` e `pending` mantidos apenas em `investments` (sem linha em `positions`) até confirmação humana** — garante por construção que nenhuma posição sem classe confirmada entre em `atual` e não polui a lista manual atual antes da Story 7.3 (recomendação da triagem). Alternativa descartada: gravar linhas `pending` em `positions`, o que exigiria filtrar/exibir itens não revisados na tela de posições antes da 7.3.
- **Vínculo `investments.positionId -> positions.id` com `mappingSource` em `investments`** — permite atualizar e remover com exatidão as posições sincronizadas por `sourceInvestmentId` sem tocar em posições `manual`/`csv`, e preserva classificações manuais em re-sincronizações completas. Alternativa descartada: apagar e reinserir todos os `investments` da conexão a cada coleta, o que perderia o histórico de revisão manual.
- **Compatibilidade com `positions.replace` (tela manual):** `positions.replace` (de `PUT /api/posicoes`) continua operando como hoje; se uma posição sincronizada for excluída manualmente pelo usuário em `positions`, `onDelete: "set null"` limpa `investments.positionId` sem quebrar integridade referencial.

**Fontes da documentação:**
- `drizzle-orm` `0.45.4` (declarada `^0.45.4` em `apps/web/package.json`) e `drizzle-kit` `0.31.11` — uso das primitivas `pgTable`, `text`, `uuid`, `check`, `onConflictDoUpdate` já adotadas em `apps/web/src/db/schema.ts`.
- `gh` `2.106.0` — comandos `gh issue view --json` e `gh issue comment --body-file` conferidos na sessão.

**ADR:** nenhum (segue o ADR 0005 de adaptador atrás de `positions`, ADR 0007 de centavos e ADR 0010 do agregador Pluggy).

## Testes

- `packages/core/test/positions.test.ts`:
  - `CA1`: tickers exatos e prefixos `LCI`, `LCA`, `TESOURO SELIC` (em `code` ou `name`) retornam `status: "mapped"`.
  - `CA2`: combinações de `type`/`subtype`/`name` para cada uma das seis classes retornam `status: "suggested"` com `suggestedAssetClass` esperada.
  - `CA3`: ativos desconhecidos retornam `status: "pending"`.
- `apps/web/src/server/open-finance/connection.test.ts`:
  - `CA4`: aquisição completa com ativos `mapped` cria `investments` e `positions` (`origin: "open_finance"`), verificando também que `summarizePortfolio` soma os valores em `atual`.
  - `CA5`: ativos `suggested` e `pending` ficam em `investments` sem gerar `positions` e sem alterar `atual`.
  - `CA6`: re-sincronização completa preserva `mappingSource: "manual"` (`mapped` e `outside_strategy`), atualiza `balanceCents`, e mantém `outside_strategy` fora de `atual`.
  - `CA7`: investimento em moeda estrangeira (`balanceCents: null`) não gera `positions`.
  - `CA8`: remoção de investimento ausente na nova coleta completa remove `investment` e `position` vinculada, sem afetar `positions` `manual`/`csv`.
  - `CA9`: aquisição incompleta (`PARTIAL_SUCCESS` sem `isUpdated`, `UPDATING`, `rejected > 0`) preserva `investments`, classificações manuais e `positions`.
- Execução final: `make lint` e `make test`.

## Passos de produção

- Executar a migração Drizzle `0013_*.sql` no banco de produção antes do deploy da nova versão (nenhum CA depende da execução em produção).

## Riscos e dúvidas

- Nenhum relevante: os critérios de preservação manual, entrada automática de `mapped` e isolamento de `suggested`/`pending`/`fora da estratégia` foram confirmados na triagem.

## Histórico

- 2026-12-09: criação.
