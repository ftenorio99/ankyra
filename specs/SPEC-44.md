# SPEC-44: adiciona o cadastro manual de posições, o mapeamento e a lista fora da estratégia

**Issue:** #44 · **PRD:** F2 (RF-11, RF-12; item 17 do fatiamento; story `docs/stories/4.1.posicoes-cadastro-e-mapeamento.story.md`) · **Classe:** implementacao-complexa · **Tamanho:** G
**Status:** aprovada · **Atualizada em:** 2026-11-22

## Contexto
A F2 pede que o usuário cadastre e edite as posições à mão (RF-11) e veja à parte as que estão fora da estratégia, com a opção de mapear (RF-12). O núcleo já classifica pelo código (`classifyPosition`, RN-13) e soma por classe (`groupByClass`, SPEC-19), mas o banco só tem `preferences`: não há onde guardar posições. Esta issue cria a tabela, as rotas de `docs/arquitetura/api.md` e a tela `/carteira/posicoes` (`docs/ux/telas-e-navegacao.md`). A tela Carteira com blocos e risco reais fica na #45; o plano (#46 em diante) lê as posições gravadas aqui. A ADR 0005 manda a tabela já nascer com `origem` e `mapeamento`, para o Open Finance (F11) e o CSV (F14) entrarem sem migração.

## Objetivo
O usuário informa, edita, mapeia e remove as próprias posições em `/carteira/posicoes`; elas ficam gravadas em centavos, com a classe e o mapeamento de RN-13, e são servidas por `GET/PUT /api/posicoes` e `PATCH/DELETE /api/posicoes/:id`.

## Comportamento esperado

### Classe e mapeamento (RN-13)
Cada posição tem `assetClass` (uma das seis classes da metodologia ou `null`) e `mapping` (`automatic`, `manual` ou `pending`). Quem escreve a posição (tela ou API) não manda o par pronto: manda uma **escolha**, e o servidor resolve o par com `resolveMapping(code, choice)`, função pura nova em `packages/core/src/positions.ts`.

| Escolha enviada | Resultado gravado |
|---|---|
| `{ mapping: "automatic" }`, código reconhecido por `classifyPosition` | `assetClass` = classe da regra, `mapping = automatic` |
| `{ mapping: "automatic" }`, código não reconhecido | `assetClass = null`, `mapping = pending` |
| `{ mapping: "manual", assetClass: <classe> }` | `assetClass` = a classe escolhida, `mapping = manual` (mesmo que coincida com a da regra) |
| `{ mapping: "manual", assetClass: null }` | `assetClass = null`, `mapping = manual` ("fora da estratégia, por você") |

Consequências, que valem em toda gravação:
- `automatic` sempre tem classe, e é a que `classifyPosition` dá para o código gravado; `pending` nunca tem classe. O banco garante isso com `CHECK` (ver "Dados").
- **Troca de código:** numa edição com escolha `automatic`, a classe é recalculada pelo código novo; se o código novo não é reconhecido, a posição passa a `pending`, com classe nula. Uma posição `manual` continua `manual` com a mesma classe (ou fora da estratégia) depois de trocar o código, porque a escolha foi do usuário, não da regra.
- CDB com liquidez diária e Tesouro IPCA+ até 5 anos ficam `pending`, como na SPEC-19: o usuário os mapeia à mão (recomendação da triagem).
- "Fora da estratégia" (lista de RF-12) = toda posição com `assetClass = null`, seja `pending`, seja `manual`. É o mesmo critério de `groupByClass.outsideStrategy`.

### Tela `/carteira/posicoes`
Rota nova, protegida pela sessão como as demais. Lê as posições do banco no servidor e entrega a lista a um editor no cliente. Sem o aviso de dados de exemplo.

**Abertura:** rótulo "Posições"; `BigNumber` com a soma de `valueCents` das posições gravadas e a legenda `N posições. Última atualização: 22 de nov 2026.` (a data é a do maior `updatedAt`, em `America/Sao_Paulo`). Sem posição gravada: legenda "Nenhuma posição informada." e o editor já abre com uma linha vazia.

**Seção "Suas posições" (editor):** uma linha por posição, com:
| Campo | Controle | Regra |
|---|---|---|
| Código | texto | obrigatório; 1 a 60 caracteres depois de tirar espaços das pontas |
| Descrição | texto | opcional; até 120 caracteres |
| Classe | `<select>` nativo, estilizado com os tokens de `docs/design.md` | primeira opção "Pela regra: `<classe>`" ou "Pela regra: sem classe" (atualiza a cada tecla no código, com `classifyPosition` do núcleo); depois as seis classes (`CDI`, `IMAB5`, `IBOV`, `IMAB5P`, `IRFM`, `GLOBAL`); por fim "Fora da estratégia" |
| Valor | `ValueField` com prefixo `R$` | obrigatório; formato brasileiro (`1.234,56`, `1234,5`, `1234`); de 0 a 999.999.999.999,99 |
| Preço médio | `ValueField` com prefixo `R$` | opcional; se informado, maior que 0 e no mesmo formato |

- A opção de classe inicial de uma posição gravada reflete o par gravado: `automatic` ou `pending` → "Pela regra: …"; `manual` com classe → a classe; `manual` sem classe → "Fora da estratégia".
- "Adicionar posição" (`SecondaryButton`) acrescenta uma linha vazia no fim, com "Pela regra" selecionado.
- "Remover", em cada linha: numa linha ainda não gravada, tira a linha sem perguntar. Numa linha gravada, pede confirmação (`<dialog>` nativo: "Remover `<código>`? A posição sai da carteira." com "Remover" e "Cancelar"); ao confirmar, chama `DELETE /api/posicoes/:id` e tira a linha, sem perder as edições ainda não salvas das outras linhas. Falha do `DELETE` mantém a linha e mostra a mensagem de erro da API abaixo dela (recomendação da triagem).
- "Salvar posições" (`PrimaryButton`) valida todas as linhas no cliente com o mesmo esquema Zod da API. Com erro, não envia: mostra a frase abaixo de cada campo inválido (em `--soft`, como manda `docs/design.md`) e move o foco para o primeiro campo inválido. Sem erro, envia `PUT /api/posicoes` com o conjunto inteiro, desabilita o botão enquanto espera e, no sucesso, mostra "Posições salvas." e recarrega os dados da página (`router.refresh()`). Na falha, mostra a `mensagem` da API abaixo do botão e mantém o que foi digitado. O botão fica desabilitado quando a lista está vazia.
- Frases de erro de campo: "Informe o código.", "Código com mais de 60 caracteres.", "Descrição com mais de 120 caracteres.", "Valor inválido. Use números, com vírgula para os centavos.", "Preço médio inválido. Use números maiores que zero.", "Código repetido na lista.".

**Seção "Fora da estratégia" (RF-12):** só aparece se houver posição **gravada** com `assetClass = null`. Uma `ListRow` por posição: código à esquerda, valor à direita e, abaixo do código, "Sem classe pela regra" (`pending`) ou "Fora da estratégia, por você" (`manual`). Cada linha tem a ação "Mapear" (`ActionLink`), que rola até a linha da posição no editor e põe o foco no `<select>` de classe dela; o mapeamento é gravado ao salvar. As posições fora da estratégia não entram em nenhuma soma de classe (RN-13).

### Tela `/carteira`
Só a seção "Posições" muda: deixa de usar os dados de exemplo e mostra "Última atualização: `<data>`." (maior `updatedAt`, em `America/Sao_Paulo`) ou "Nenhuma posição informada.", e o botão vira um link ativo para `/carteira/posicoes` com o texto "Atualizar posições" (ou "Informar posições", sem posição). Blocos, risco e a seção "Fora da estratégia" da Carteira ficam na #45, que reaproveita o componente desta issue.

### API
Todas exigem sessão (o `proxy.ts` já barra sem sessão com 401). Cada handler também lê a sessão e responde 401 `nao-autenticado` se ela faltar, e só toca as posições do `user_id` da sessão. Erros no formato `{ "erro": { "codigo": "...", "mensagem": "..." } }`, com mensagem em português que nunca repete código, descrição ou valor da posição. Respostas com `Cache-Control: no-store`.

| Rota | Entrada | Sucesso | Erros |
|---|---|---|---|
| `GET /api/posicoes` | — | 200 `{ positions: PositionDto[], updatedAt: string \| null }`; `updatedAt` = maior `updatedAt` (ISO 8601) ou `null` sem posição; lista ordenada por código sem diferenciar maiúsculas, depois por `id` | 503 `banco-indisponivel` |
| `PUT /api/posicoes` | `{ positions: PositionInput[] }`, de 0 a 200 itens | 200 com o mesmo corpo do `GET`, já com o conjunto novo | 400 `json-invalido`; 422 `dados-invalidos` (com `campos`); 422 `codigo-duplicado` (com `campos`); 422 `posicao-inexistente`; 503 `banco-indisponivel` |
| `PATCH /api/posicoes/:id` | `PositionPatch` | 200 `{ position: PositionDto }` | 400 `json-invalido`; 404 `posicao-inexistente`; 422 `dados-invalidos`; 503 |
| `DELETE /api/posicoes/:id` | — | 204 sem corpo | 404 `posicao-inexistente`; 503 |

- `PositionInput`: `{ id?: uuid, code: string, description?: string, valueCents: number, averagePriceCents?: number \| null, mapping: "automatic" } ` ou com `mapping: "manual", assetClass: AssetClass \| null`.
- `PositionPatch`: ao menos um entre `valueCents`, `averagePriceCents` (número ou `null`, que apaga) e a escolha de classe (`mapping` e, se `manual`, `assetClass`). `PATCH` não troca o código nem a descrição; isso vai pelo `PUT`. Com `mapping: "automatic"`, a classe é recalculada pelo código gravado.
- `PositionDto`: `{ id, code, description, assetClass, mapping, valueCents, averagePriceCents, origin, updatedAt }`; `description` é `""` quando vazia; `updatedAt` em ISO 8601.
- **`PUT` substitui o conjunto, numa transação só:** item com `id` existente do usuário é atualizado (mantém `id` e `origin`); item sem `id` é inserido com `origin = "manual"`; posição gravada que não vem no corpo é apagada. `id` que não existe para o usuário → 422 `posicao-inexistente` e nada muda. Qualquer erro desfaz tudo.
- **Código repetido:** dois itens do mesmo `PUT` com o mesmo código, comparado sem diferenciar maiúsculas, sem espaços nas pontas e com espaços internos reduzidos a um, → 422 `codigo-duplicado`, com `campos` apontando os índices repetidos.
- `campos` é `[{ "indice": <posição na lista, a partir de 0>, "campo": "code" | "description" | "valueCents" | "averagePriceCents" | "assetClass" | "mapping" | "id" }]`, sem os valores.
- `id` fora do formato UUID em `PATCH`/`DELETE` → 404 `posicao-inexistente` (não 500).
- O código é gravado como digitado, só sem espaços nas pontas; a comparação de repetição e a classificação normalizam.

### `updatedAt` (base da RN-14)
- `PUT`: todas as posições do conjunto gravado recebem `updatedAt = agora`, inclusive as que não mudaram de valor: salvar a lista é o usuário confirmar que ela está em dia.
- `PATCH`: a posição alterada recebe `updatedAt = agora`, inclusive quando só a classe muda (recomendação da triagem: toda criação ou edição atualiza).
- `DELETE` não muda o `updatedAt` das outras posições.
- O instante vem de um relógio injetado no handler (`now: () => Date`), para os testes fixarem a hora.

## Critérios de aceite
| ID | Critério | Verificação |
|---|---|---|
| CA1 | A migração `0005_positions` cria a tabela `positions` com as colunas, tipos, nulidade, padrões, `CHECK`s e o índice de "Dados"; a migração roda do zero sobre as anteriores sem erro | unitário (`apps/web/src/db/schema.test.ts`, no banco de teste) |
| CA2 | O banco recusa: `mapping = 'automatic'` com `asset_class` nula; `mapping = 'pending'` com `asset_class` preenchida; `mapping` ou `origin` fora da lista; `value_cents` negativo; `average_price_cents` menor ou igual a 0 | unitário (`schema.test.ts`) |
| CA3 | RN-13: `resolveMapping` devolve, para os quatro tipos de escolha, o par da tabela "Classe e mapeamento" (ex.: `BOVA11` + automatic → `IBOV`/`automatic`; `CDB Banco Y` + automatic → `null`/`pending`; `BOVA11` + manual `CDI` → `CDI`/`manual`; `BOVA11` + manual `null` → `null`/`manual`) e lança `RangeError` para classe fora de `ASSET_CLASSES` | unitário (`packages/core`, nome do teste cita RN-13) |
| CA4 | RN-13, troca de código: editar pelo `PUT` uma posição `automatic` de `BOVA11` para `XPTO11` grava `null`/`pending`; editar uma posição `manual` com `CDI` de `BOVA11` para `XPTO11` mantém `CDI`/`manual`; editar uma `manual` fora da estratégia mantém `null`/`manual` | unitário (handler do `PUT`, com repositório falso) e unitário de `resolveMapping` |
| CA5 | `GET /api/posicoes` devolve só as posições do usuário da sessão, ordenadas por código sem diferenciar maiúsculas, com `updatedAt` = o maior entre elas; sem posição, `{ positions: [], updatedAt: null }` | unitário (handler) |
| CA6 | `PUT` com um item novo, um existente alterado e um existente ausente do corpo, numa chamada: insere o novo com `origin = manual`, atualiza o existente mantendo `id` e `origin`, apaga o ausente e responde 200 com o conjunto novo | unitário (handler) e unitário do repositório no banco de teste |
| CA7 | `PUT` com um item inválido (código vazio, valor negativo, valor com três casas, classe inexistente, `id` de outro usuário ou inexistente, ou 201 itens) responde 422 com o código da tabela de API e não altera nenhuma linha gravada | unitário (handler e repositório no banco de teste) |
| CA8 | `PUT` com `BOVA11` e ` bova11 ` no mesmo corpo responde 422 `codigo-duplicado` com `campos` nos índices 0 e 1; códigos diferentes na mesma classe (`BOVA11` e `IBOB11`) são aceitos | unitário (handler) |
| CA9 | `PUT []` apaga todas as posições do usuário e responde 200 com `{ positions: [], updatedAt: null }` | unitário (handler) |
| CA10 | `updatedAt` (RN-14): com o relógio fixo em `2026-11-22T15:00:00Z`, o `PUT` grava esse instante em todas as posições do conjunto, inclusive as sem mudança; o `PATCH` só de classe grava o instante na posição alterada e não nas outras; o `DELETE` não muda as outras | unitário (handler, relógio injetado; nome do teste cita RN-14) |
| CA11 | `PATCH /api/posicoes/:id` altera valor, preço médio (inclusive para `null`) ou a escolha de classe e devolve a posição; corpo sem nenhum dos campos → 422 `dados-invalidos`; `id` inexistente, de outro usuário ou fora do formato UUID → 404 `posicao-inexistente` | unitário (handler) |
| CA12 | `DELETE /api/posicoes/:id` apaga a posição e responde 204; `id` inexistente, de outro usuário ou fora do formato UUID → 404 `posicao-inexistente` | unitário (handler) |
| CA13 | Sem sessão, as quatro rotas respondem 401 e não tocam o banco; banco fora do ar → 503 `banco-indisponivel`; corpo que não é JSON → 400 `json-invalido`. Nenhuma resposta de erro nem linha de log contém código, descrição ou valor de posição | unitário (handlers, com um marcador no código e no valor que não pode aparecer na resposta nem no log) |
| CA14 | `formatCivilDate("2026-11-22")` devolve `22 de nov 2026`; `parseBRL` converte `"1.234,56"` → 123456, `"1234,5"` → 123450, `"1234"` → 123400, `"0"` → 0 e recusa (`null`) `""`, `"-1"`, `"1,234"`, `"12,345"`, `"abc"`, `"1.2.3,00"` e valores acima de 999.999.999.999,99 | unitário (`apps/web/src/lib/format.test.ts`) |
| CA15 | Editor: digitar `BOVA11` no código mostra "Pela regra: IBOV" na primeira opção da classe; `CDB Banco Y` mostra "Pela regra: sem classe"; uma posição gravada `manual` abre com a classe escolhida selecionada | unitário (componente, Testing Library) |
| CA16 | Editor: "Salvar posições" com um código vazio e um valor `"abc"` não chama a API, mostra "Informe o código." e "Valor inválido. Use números, com vírgula para os centavos." abaixo dos campos e põe o foco no primeiro; com dados válidos, envia um único `PUT` com o conjunto e mostra "Posições salvas." | unitário (componente, `fetch` falso) |
| CA17 | Editor: "Remover" numa linha não gravada tira a linha sem pedir confirmação; numa linha gravada abre o diálogo, e só "Remover" chama `DELETE`; depois do `DELETE`, as edições não salvas das outras linhas continuam na tela | unitário (componente) |
| CA18 | Seção "Fora da estratégia": aparece só com posição gravada de classe nula, mostra "Sem classe pela regra" ou "Fora da estratégia, por você" conforme o mapeamento, e "Mapear" põe o foco no `<select>` de classe daquela posição | unitário (componente) |
| CA19 | `/carteira` mostra a data da última atualização real e o link "Atualizar posições" para `/carteira/posicoes`; sem posição, "Nenhuma posição informada." e "Informar posições" | unitário (página, com leitura de posições falsa) |
| CA20 | Fluxo ponta a ponta: entrar, abrir `/carteira/posicoes`, cadastrar `BOVA11` (R$ 1.000,00) e `CDB Banco Y` (R$ 500,00), salvar, ver `CDB Banco Y` em "Fora da estratégia", usar "Mapear" para escolher `CDI`, salvar, ver a seção sumir, recarregar e ver os dois valores e as classes mantidos; remover `BOVA11` com confirmação; `/carteira` mostra a data de hoje | e2e (`tests/e2e/positions.spec.ts`, `make e2e`) |
| CA21 | A tela `/carteira/posicoes` funciona nos temas claro e escuro, com rótulos ligados aos campos, foco visível e sem violação nas regras de acessibilidade já checadas pelo e2e de fumaça | e2e (mesmo arquivo, nos dois temas) |

## Fora de escopo
- Importação de CSV (RF-14, F14): fica para outra issue; o `PUT` já aceita um conjunto lido de arquivo sem mudar o contrato (recomendação da triagem).
- Blocos, desvios, divisão do risco e a seção "Fora da estratégia" na tela `/carteira`, e a rota `GET /api/carteira` (#45).
- Aviso e confirmação de posições antigas no plano (RN-14 no fluxo do plano) e o estado "sem posições" da tela Hoje: chegam com as telas Plano e Hoje.
- Campo `quantidade`: a coluna existe, mas não há campo na tela nem na API nesta issue.
- Aviso ao sair da tela com edições não salvas.
- Open Finance (F11) e a revisão de mapeamento sincronizado.
- Renomear `docs/arquitetura/modelo-de-dados.md` inteiro para inglês (issue de padronização); aqui só a tabela `posicoes` ganha a nota com os nomes em inglês.

## Desenho técnico
**Arquivos e módulos:**
- `packages/core/src/positions.ts`: `resolveMapping(code, choice)` e o tipo `MappingChoice`; exportados em `packages/core/src/index.ts`. Teste em `packages/core/test/positions.test.ts`, ao lado dos de `classifyPosition`.
- `apps/web/src/db/schema.ts`: tabela `positions`. `apps/web/drizzle/0005_positions.sql` e `apps/web/drizzle/meta/0005_snapshot.json` gerados com `drizzle-kit generate --name positions`, como as migrações anteriores.
- `apps/web/src/server/contracts/positions.ts`: esquemas Zod `positionInputSchema`, `putPositionsSchema`, `positionPatchSchema` e o tipo `PositionDto`, usados pelos handlers e pelo editor (a pasta segue a regra de nomes em inglês; `api.md` cita `contratos/` e passa a citar `contracts/`).
- `apps/web/src/server/positions/repository.ts`: `listPositions(db, userId)`, `replacePositions(db, userId, items, now)`, `updatePosition(db, userId, id, patch, now)`, `deletePosition(db, userId, id)`, com Drizzle; o `replacePositions` roda numa transação.
- `apps/web/src/server/positions/handlers.ts`: `handleListPositions`, `handleReplacePositions`, `handlePatchPosition`, `handleDeletePosition`, no padrão de `app/api/saude/handler.ts`: recebem dependências (`getUserId`, repositório, `now`, `log`) e devolvem `Response`.
- `apps/web/src/app/api/posicoes/route.ts` (`GET`, `PUT`) e `apps/web/src/app/api/posicoes/[id]/route.ts` (`PATCH`, `DELETE`, com `params: Promise<{ id: string }>`, como no Next 16), finos: montam as dependências e chamam os handlers.
- `apps/web/src/app/(app)/carteira/posicoes/page.tsx` (servidor: lê com `listPositions`), `positions-editor.tsx` (cliente: editor, diálogo, envio) e `outside-strategy-list.tsx` (lista de RF-12, reaproveitável pela #45), com testes ao lado.
- `apps/web/src/app/(app)/carteira/page.tsx`: seção "Posições" com dados reais.
- `apps/web/src/lib/format.ts`: `parseBRL(text): number | null` (centavos) e `formatCivilDate(civilDate)` (`2026-11-22` → `22 de nov 2026`), reaproveitando a tabela `MONTHS` que `formatCompetence` já usa.
- `tests/e2e/positions.spec.ts`.
- Documentação: `docs/arquitetura/api.md` (contratos das quatro rotas e a pasta `contracts/`), `docs/arquitetura/modelo-de-dados.md` (nomes em inglês da tabela `posicoes`), `docs/dominio/glossario.md` (nomes abaixo), `docs/stories/4.1.posicoes-cadastro-e-mapeamento.story.md` (checklist, arquivos e evidências ao concluir).

**Dados:** tabela `positions` (`posicoes` no modelo de dados), migração `0005_positions`:

| Coluna | Tipo | Regra |
|---|---|---|
| `id` | `uuid`, PK | `DEFAULT gen_random_uuid()` |
| `user_id` | `text`, `NOT NULL`, FK `user.id` `ON DELETE CASCADE` | índice `positions_user_id_idx` |
| `code` | `text`, `NOT NULL` | `CHECK (length(btrim(code)) BETWEEN 1 AND 60)` |
| `description` | `text`, `NOT NULL`, `DEFAULT ''` | |
| `asset_class` | `text`, nulo | sem `CHECK` de lista: a lista vale no código (`ASSET_CLASSES`), como em `monthly_returns`, para a v2 não exigir migração |
| `mapping` | `text`, `NOT NULL` | `CHECK (mapping IN ('automatic','manual','pending'))`; `CHECK (mapping <> 'automatic' OR asset_class IS NOT NULL)`; `CHECK (mapping <> 'pending' OR asset_class IS NULL)` |
| `value_cents` | `bigint`, `NOT NULL` | `CHECK (value_cents >= 0)` |
| `quantity` | `numeric`, nulo | sem uso nesta issue |
| `average_price_cents` | `bigint`, nulo | `CHECK (average_price_cents IS NULL OR average_price_cents > 0)` |
| `origin` | `text`, `NOT NULL`, `DEFAULT 'manual'` | `CHECK (origin IN ('manual','csv','open_finance'))` |
| `updated_at` | `timestamptz`, `NOT NULL`, `DEFAULT now()` | base da RN-14 |

Sem índice único em código: a repetição é barrada no `PUT` (a normalização de espaços não cabe num índice simples).

**Nomes em inglês (para o glossário):** Posições (tabela) → `positions`; `codigo` → `code`; `descricao` → `description`; `classe` → `asset_class`/`assetClass`; `mapeamento` → `mapping`; `valor_centavos` → `value_cents`/`valueCents`; `quantidade` → `quantity`; `preco_medio_centavos` → `average_price_cents`/`averagePriceCents`; `origem` → `origin` (`manual`, `csv`, `open_finance`); `atualizado_em` → `updated_at`/`updatedAt`; escolha de classe → `MappingChoice`; resolver o mapeamento → `resolveMapping`; substituir as posições → `replacePositions` (no lugar de `salvarPosicoes`/`savePositions`, que o glossário já lista); editor de posições → `PositionsEditor`; lista fora da estratégia → `OutsideStrategyList`.

**Interfaces:**
```ts
// packages/core/src/positions.ts
export type MappingChoice =
  | { mapping: "automatic" }
  | { mapping: "manual"; assetClass: AssetClass | null };
export function resolveMapping(
  code: string,
  choice: MappingChoice,
): { assetClass: AssetClass | null; mapping: PositionMapping };

// apps/web/src/lib/format.ts
export function parseBRL(text: string): number | null; // centavos
```
Rotas e corpos: ver "API".

**Decisões:**
- Formulário na rota `/carteira/posicoes` (recomendação da triagem) — `docs/ux/telas-e-navegacao.md` já a prevê e o botão "Atualizar posições" da Carteira aponta para ela. Alternativa descartada: um modal dentro de `/carteira`.
- Importação CSV fora (recomendação da triagem) — o PRD a lista como "C" e sem item no fatiamento; o `PUT` aceita o conjunto lido de um arquivo sem mudar o contrato. Alternativa descartada: incluí-la aqui.
- Classe sugerida pelo código, com troca manual e "fora da estratégia" (recomendação da triagem) — segue RN-13 e o modelo de dados; o servidor resolve o par com `resolveMapping` e não confia num `automatic` mandado pelo cliente. Alternativa descartada: o cliente mandar `assetClass` e `mapping` prontos, o que deixaria gravar uma classe "automática" que a regra não dá.
- CDB com liquidez diária e Tesouro IPCA+ até 5 anos ficam `pending` (recomendação da triagem) — o modelo de dados não guarda liquidez nem vencimento, como a SPEC-19 decidiu. Alternativa descartada: perguntar a liquidez ou o vencimento no cadastro.
- `updatedAt` muda a cada criação ou edição (recomendação da triagem), e o `PUT` atualiza todas as posições do conjunto — a RN-14 mede se o usuário conferiu as posições, e salvar a lista é essa conferência. Alternativa descartada: só atualizar as linhas cujo valor mudou, o que faria a posição conferida e sem mudança parecer velha.
- Remoção apaga a linha de fato, com confirmação na tela (recomendação da triagem) — o fechamento (RN-24) guarda a própria cópia das posições. Alternativa descartada: exclusão lógica com `removida_em`.
- Editor de lista inteira salvo com um `PUT`, e "Mapear" leva ao campo de classe do editor — a rotina mensal é atualizar seis valores de uma vez, e um caminho só de gravação evita conflito entre o estado do editor e uma gravação paralela. O `PATCH` fica para a API (CLI, Open Finance) e é testado por unidade. Alternativa descartada: "Mapear" gravar na hora com `PATCH`, o que exigiria reconciliar o editor com edições não salvas.
- Sem rota `POST`: o `PUT` cria as posições novas, como `api.md` já define. Alternativa descartada: acrescentar `POST /api/posicoes`, que duplicaria o caminho de criação.
- Código repetido no mesmo conjunto é recusado — evita somar a mesma posição duas vezes por engano; quem tem o mesmo ativo em duas corretoras informa a soma. Alternativa descartada: aceitar códigos repetidos.
- Campos da API em inglês (`positions`, `code`, `assetClass`, `valueCents`…), mantendo o envelope de erro `erro`/`codigo`/`mensagem` e as rotas em português de `api.md` — os campos são os tipos do domínio (`Position`), e o envelope e as rotas já são contrato publicado. Alternativa descartada: campos em português, que exigiriam mapear nomes entre o contrato e o núcleo.
- `<select>` nativo para a classe — são oito opções, e o `Selector` (opções lado a lado) é para duas ou três; o nativo é acessível e funciona no celular. Alternativa descartada: oito rádios lado a lado por linha.
- Lista "Fora da estratégia" em `/carteira/posicoes` nesta issue; na `/carteira`, a #45 a mostra com o mesmo componente — a tela Carteira com dados reais é o escopo da #45. Alternativa descartada: montar agora a seção na `/carteira`, ao lado de blocos ainda de exemplo.
- Lista de classes sem `CHECK` no banco — mesma escolha de `monthly_returns`: a metodologia v2 pode mudar a lista sem migração; o Zod do contrato valida contra `ASSET_CLASSES`. Alternativa descartada: `CHECK` com as seis classes.

**Fontes da documentação:**
- next 16.4.6 — doc local `node_modules/next/dist/docs/01-app/03-api-reference/03-file-conventions/route.md` (seção "Dynamic Route Segments": `params` é `Promise`).
- zod 4.6.7 — não verificada (uso de `z.object`, `z.discriminatedUnion` e `safeParse`, como já em `apps/web/src/server/env.ts`).
- drizzle-orm 0.45.4 e drizzle-kit 0.31.11 — não verificada; segue o padrão das tabelas e migrações existentes (`uuid().defaultRandom()`, `check()`, `index()`, `db.transaction`, `generate --name`).
- gh 2.105.0 — sem flag nem campo `--json` do `gh` no desenho técnico.

**ADR:** nenhum.

## Testes
- `make test`: `packages/core` (`resolveMapping`, RN-13, CA3 e CA4); `apps/web/src/db/schema.test.ts` (CA1, CA2, no banco de teste como os demais); repositório no banco de teste (CA6, CA7); handlers com repositório falso, relógio fixo e `log` capturado (CA4 a CA13); `format.test.ts` (CA14); componentes e páginas com Testing Library e `fetch` falso (CA15 a CA19).
- `make e2e`: `tests/e2e/positions.spec.ts` (CA20, CA21), com o mesmo login do `smoke.spec.ts`.
- `make lint` verde.

## Passos de produção
- Rodar a migração `0005_positions` no banco de produção, pelo processo de deploy já usado nas migrações anteriores (cria uma tabela vazia; não altera dado existente).

## Riscos e dúvidas
- O `PUT` apaga as posições ausentes do corpo: um cliente com a lista desatualizada (duas abas abertas) pode apagar uma posição criada na outra aba. Aceito no MVP de usuário único; registrar se aparecer.
- Tamanho G: se o editor e o e2e crescerem além do previsto, a seção "Fora da estratégia" é a parte que dá para separar numa issue própria.

## Histórico
- 2026-11-22: criação.
- 2026-11-22: aprovada.
