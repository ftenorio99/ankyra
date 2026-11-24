# SPEC-52: adiciona as séries em base 100 e a API de evolução

**Issue:** #52 · **PRD:** F7 (RF-40, RF-41 parcial; item 25 do fatiamento, M5; story 5.1 do épico 5) · **Classe:** implementacao-simples · **Tamanho:** M
**Status:** aprovada · **Atualizada em:** 2026-11-24

## Contexto
A F7 compara a estratégia com a régua: mês da janela de 36 meses (RF-40, RN-18) e gráfico em base 100 com cota teórica, cota real, CDI e LCI 92% (RF-41, RN-16, RN-17). O motor puro já existe em `packages/core/src/tracking.ts` (`simulate`, `base100`, SPEC-18), e os retornos mensais e a meta Selic já estão no banco (`monthly_returns`, `selic_target`, Épico 3). Esta issue entrega a rota `GET /api/evolucao` com a janela e as três séries que não dependem do usuário. A cota real (RN-17) é da #53 e a tela Evolução, da #54.

## Objetivo
`GET /api/evolucao` devolve a janela de avaliação e a série mensal em base 100 da cota teórica, do CDI e da LCI 92% desde o fechamento de 2026-10, calculadas pelo núcleo sobre os dados do banco.

## Comportamento esperado
Definições (com `fim` = mês anterior ao de `now` em São Paulo, `planEnd(now)`, RN-03; `T` = `tracking_start` da metodologia, `2026-11`; `W` = `windowEnd(methodology)`, `2029-10`):

1. **Autenticação:** sem sessão, 401 `nao-autenticado`. A rota não lê nenhum dado do usuário além da sessão: as três séries são iguais para qualquer usuário.
2. **Janela (RN-18):** com `fim ≥ T − 1`, `window = { month: windowMonth(methodology, fim), of: 36, start: T, end: W }`. Com `fim < T − 1` (antes da janela; só acontece com `now` injetado em teste), `window = null`. O mês da janela conta os meses do calendário, não os meses com dados.
3. **Último mês da série (`through`):** a maior competência `M` com `T ≤ M ≤ fim` que tem em `monthly_returns` as seis classes da metodologia (`ASSET_CLASSES`; o `USD` não entra). Sem nenhuma, `through = null`.
4. **Buraco:** se alguma competência entre `T` e `through`, inclusive, não tiver as seis classes, 503 `serie-incompleta`. Competências depois de `through`, até `fim`, ainda sem as seis classes (o job do mês não rodou ou uma fonte falhou), não são erro: a série só para antes delas.
5. **Pontos:** `points[0] = { month: T − 1, theoretical: 100, cdi: 100, lci: 100 }` (base no fechamento do mês anterior a `T`, RN-16). Para cada `m` de `T` a `through`, um ponto, em ordem crescente:
   - `theoretical = 100 × quota(m)`, com `quota` de `simulate({ returns, selicSeries, start: T, end: through, initial: 100000, contribution: 5000, methodology })`;
   - `cdi = base100(cdis)[i]` e `lci = base100(cdis, 0.92)[i]`, com `cdis` os retornos da classe `CDI` de `T` a `through`.
   Com `through = null`, `points` tem só o ponto-base. Os valores saem em `number`, sem arredondar.
6. **Depois da janela:** a série continua até `through`, mesmo depois de `W`; só o `window.month` para em 36.
7. **Falhas:** erro do banco ou exceção inesperada, 503 `banco-indisponivel`. O log traz só a classe do erro (e, no buraco, a competência que falta, que não é dado pessoal).
8. Toda resposta leva `Cache-Control: no-store`. A rota só lê: não grava nada.

| Situação (`now` em São Paulo) | `window.month` | `through` | `points` |
|---|---|---|---|
| 2026-11-24, retornos até 2026-10 | 1 | `null` | só o base (`2026-10`) |
| 2026-12-01, retornos até 2026-10 (job de novembro ainda não rodou) | 2 | `null` | só o base |
| 2027-01-10, 2026-11 e 2026-12 completos | 3 | `2026-12` | base + 2 |
| 2027-01-10, 2026-11 completo e 2026-12 só com `CDI` | 3 | `2026-11` | base + 1 |
| 2027-01-10, 2026-11 sem `IBOV` e 2026-12 completo | — | — | 503 `serie-incompleta` |
| 2029-12-05, 2026-11 a 2029-11 completos | 36 | `2029-11` | base + 37 |
| 2026-10-15 (antes da janela) | `window = null` | `null` | só o base |

## Critérios de aceite
| ID | Critério | Verificação |
|---|---|---|
| CA1 | Sem sessão, `GET /api/evolucao` responde 401 `nao-autenticado` no envelope `{ erro: { codigo, mensagem } }`, com `Cache-Control: no-store` | unitário — `handlers.test.ts` |
| CA2 | Com `now = 2026-11-24` e retornos só até 2026-10: 200 com `window = { month: 1, of: 36, start: "2026-11", end: "2029-10" }`, `through = null` e `points = [{ month: "2026-10", theoretical: 100, cdi: 100, lci: 100 }]` | unitário — `evolution.test.ts` (RN-16, RN-18) |
| CA3 | Com `now = 2026-12-01` e retornos só até 2026-10: `window.month = 2`, `through = null` e só o ponto-base (o mês da janela conta o calendário) | unitário (RN-18) |
| CA4 | Com retornos de 2026-11 e 2026-12 montados no teste (CDI `0.01` e `0.02`) e `now = 2027-01-10`: `through = "2026-12"`, três pontos, `cdi` dos dois meses `101` e `103.02` e `lci` `100.92` e `102.776928`, com diferença máxima de 1e-9 | unitário (RN-16) |
| CA5 | No mesmo cenário do CA4, `theoretical` de cada mês é igual a `100 × quota` de `simulate` com `start = "2026-11"`, `end = "2026-12"`, `initial = 100000` e `contribution = 5000`, com diferença máxima de 1e-9 | unitário (RN-16) |
| CA6 | Mês final parcial: 2026-11 completo e 2026-12 só com `CDI` dão `through = "2026-11"` e dois pontos, sem erro | unitário |
| CA7 | Buraco: 2026-11 sem `IBOV` e 2026-12 completo dão 503 `serie-incompleta`, com mensagem que não cita valores | unitário — `handlers.test.ts` |
| CA8 | Linhas de `USD` e de competências depois de `fim` são ignoradas: um `USD` ausente não abre buraco, e uma linha de `alvo` não entra na série | unitário |
| CA9 | Depois da janela: com retornos completos de 2026-11 a 2029-11 e `now = 2029-12-05`, `window.month = 36` e `points` vai até `2029-11` (38 pontos com o base) | unitário (RN-18) |
| CA10 | Antes da janela: com `now = 2026-10-15`, 200 com `window = null` e só o ponto-base | unitário (RN-18) |
| CA11 | Falha ao ler o banco dá 503 `banco-indisponivel`, e a linha de log tem só a classe do erro | unitário — `handlers.test.ts` |
| CA12 | Leitura real: `readMonthlyReturns(db, from, to)` devolve só as competências do intervalo, inclusive nas duas pontas, por classe da metodologia, sem o `USD` | unitário com o banco de teste, como os testes de `monthly-returns`/`selic-target` existentes |
| CA13 | `docs/arquitetura/api.md` descreve a rota (seção "Evolução (`/api/evolucao`, SPEC-52)") e a linha da tabela deixa as referências dos testes para a #54 e a cota real para a #53; o glossário ganha a tabela "Evolução (SPEC-52)"; a story `docs/stories/5.1.series-base-100-e-api-de-evolucao.story.md` existe, a partir de `_modelo.story.md`, com critérios marcados, arquivos alterados e evidências | revisão — leitura dos três arquivos |
| CA14 | `make lint` e `make test` verdes; `packages/core` não muda | `make lint`, `make test` e `git diff origin/main...HEAD --stat` sem arquivo em `packages/core/src` |

## Fora de escopo
- Cota real do usuário (RN-17) e o valor mensal da carteira: #53.
- Tela Evolução, gráfico SVG, referências dos testes (RF-42) e o combinado da v1 (RF-43): #54.
- Conferir a cobertura da série da Selic (assunto da RN-23, como na SPEC-18).
- Carregar a série teórica com o aporte ou o patrimônio do usuário.
- Cache da resposta ou tabela materializada das séries.
- Mudança em `packages/core`, em `config/metodologia-v1.json` ou nos vetores.

## Desenho técnico
**Arquivos e módulos:**
- `apps/web/src/app/api/evolucao/route.ts` (novo): `GET` que chama `handleGetEvolution(evolutionDeps(request))`, como `app/api/hoje/route.ts`.
- `apps/web/src/server/evolution/evolution.ts` (novo): `buildEvolution(input)`, puro (sem banco nem relógio), que monta a janela e os pontos e lança `IncompleteSeriesError` (com a competência que falta) no buraco. Lê a metodologia com `loadMethodology(methodologyJson)`, como `server/plan/simulation.ts`.
- `apps/web/src/server/evolution/handlers.ts` (novo): `EvolutionDeps` e `handleGetEvolution`, no molde de `server/today/handlers.ts` (`guarded`, `errorResponse`, `NO_STORE`).
- `apps/web/src/server/evolution/deps.ts` (novo): dependências reais (`readSessionUserId`, `readMonthlyReturns`, `readSelicSeries`).
- `apps/web/src/server/market-data/monthly-returns.ts`: nova `readMonthlyReturns(db, from, to)`.
- `apps/web/src/server/contracts/evolution.ts` (novo): tipo `EvolutionView`.
- Testes: `server/evolution/evolution.test.ts`, `server/evolution/handlers.test.ts` (novos) e o teste de `readMonthlyReturns` junto dos testes de `market-data`.
- `docs/arquitetura/api.md`, `docs/dominio/glossario.md` e `docs/stories/5.1.series-base-100-e-api-de-evolucao.story.md` (novo).

**Dados:** nenhuma migração. Lê `monthly_returns` (`competence`, `asset_class`, `value`) de `T` a `fim` e `selic_target` inteira (`readSelicSeries`).

**Interfaces:**
```ts
// server/market-data/monthly-returns.ts
// Linhas de `from` a `to`, inclusive, das classes de ASSET_CLASSES (sem USD).
function readMonthlyReturns(
  db: Database, from: Competence, to: Competence,
): Promise<Array<{ competence: Competence; assetClass: AssetClass; value: number }>>;

// server/contracts/evolution.ts
type EvolutionPoint = {
  month: Competence;       // AAAA-MM; o primeiro é T − 1
  theoretical: number;     // 100 × cota teórica
  cdi: number;             // base 100 do CDI
  lci: number;             // base 100 de 92% do CDI
};
type EvolutionView = {
  window: { month: number; of: 36; start: Competence; end: Competence } | null;
  through: Competence | null; // último mês com retorno; null só com o base
  points: EvolutionPoint[];   // sempre com o ponto-base
};

// server/evolution/evolution.ts
function buildEvolution(input: {
  rows: ReadonlyArray<{ competence: Competence; assetClass: AssetClass; value: number }>;
  selicSeries: SelicSeries;
  now: Date;
}): EvolutionView;

// server/evolution/handlers.ts
type EvolutionDeps = {
  getUserId: () => Promise<string | null>;
  readReturns: (from: Competence, to: Competence) => Promise<…>;
  readSeries: () => Promise<SelicSeries>;
  now?: () => Date;
  log?: (line: string) => void;
};
function handleGetEvolution(deps: EvolutionDeps): Promise<Response>;
```

Resposta (200), exemplo de 2027-01-10 (os valores de `theoretical` são ilustrativos; os de `cdi` e `lci` são os do CA4):
```json
{
  "window": { "month": 3, "of": 36, "start": "2026-11", "end": "2029-10" },
  "through": "2026-12",
  "points": [
    { "month": "2026-10", "theoretical": 100, "cdi": 100, "lci": 100 },
    { "month": "2026-11", "theoretical": 100.83, "cdi": 101.0, "lci": 100.92 },
    { "month": "2026-12", "theoretical": 101.71, "cdi": 103.02, "lci": 102.776928 }
  ]
}
```
Erros: 401 `nao-autenticado` ("Entre para continuar."), 503 `serie-incompleta` ("Faltam retornos mensais de um mês da evolução. Tente de novo depois da próxima atualização dos dados.") e 503 `banco-indisponivel` ("O banco de dados não está respondendo.").

**Decisões:**
- Série teórica com `initial = 100000` e `contribution = 5000`, fixos em constantes de `evolution.ts` (recomendação da triagem) — são os valores com que a SPEC-18 provou a coincidência com a referência, e a cota depende só da proporção entre eles. Alternativa descartada: o aporte padrão e o patrimônio do usuário, que misturaria dado pessoal à régua (a cota real é da #53).
- Ponto-base 100 em `T − 1` e um ponto por mês fechado com retorno a partir de `T`; sem mês, só o ponto-base (recomendação da triagem) — a RN-16 fixa a base no fechamento do mês anterior ao `tracking_start`, e a tela da #54 trata um formato só. Alternativa descartada: omitir as séries enquanto não houver mês.
- Janela `{ month, of: 36, start, end }` com `windowMonth` e `windowEnd` do núcleo e o relógio entrando por `now` no handler (recomendação da triagem) — a RF-40 pede o mês e a data de revisão, e o núcleo não lê relógio. Alternativa descartada: só o número do mês. Antes da janela, `window = null`, como em `TodayView.window`.
- Escopo: janela e três séries, sem cota real e sem referências dos testes; o `api.md` passa a refletir a divisão (recomendação da triagem) — é a divisão do épico 5 (5.2 e 5.3). Alternativa descartada: incluir as referências aqui.
- Valores em `number` sem arredondar, competências `AAAA-MM`, erros no envelope em português, rota autenticada como `/api/hoje` (recomendação da triagem) — são as convenções do `api.md`. Alternativa descartada: completar mês faltante com zero, que falsearia a série; no lugar, o buraco dá 503 `serie-incompleta`.
- Pontos como lista de `{ month, theoretical, cdi, lci }`, e não três listas separadas — o gráfico percorre os meses uma vez, e a #53 acrescenta `real` ao mesmo ponto. Alternativa descartada: `{ months: [], theoretical: [], cdi: [], lci: [] }`, que repete o alinhamento por índice.
- Mês final incompleto encerra a série em vez de dar erro — o job mensal grava fonte por fonte e pode falhar numa só (SPEC do `series-mensais`); um buraco no meio, que não se explica assim, é erro. Alternativa descartada: erro sempre que faltar um mês até `fim`, que deixaria a tela sem gráfico todo início de mês.
- A série segue depois de `2029-10` — a RN-16 não limita a série, e a RN-18 limita só a contagem do mês. Alternativa descartada: cortar em `W`.
- `EvolutionView` como tipo TypeScript, sem Zod — a rota não tem entrada a validar, e `contracts/today.ts` (`TodayView`) segue o mesmo padrão. Alternativa descartada: esquema Zod de saída, sem consumidor que o valide.
- Nomes em inglês (registrados no glossário): `evolution`, `EvolutionView`, `EvolutionPoint`, `buildEvolution`, `handleGetEvolution`, `evolutionDeps`, `readMonthlyReturns`, `IncompleteSeriesError`, `theoretical` (cota teórica em base 100), `lci` (LCI 92%), `through` (último mês da série). Alternativa descartada: `lci92`, que repete o fator dentro do nome.

**Fontes da documentação:**
- next 16.4.6 — `node_modules/next/dist/docs/01-app/03-api-reference/03-file-conventions/route.md` (assinatura `GET(request: Request)` do route handler).
- drizzle-orm 0.45.4 — sem consulta nova: `readMonthlyReturns` usa os mesmos operadores (`and`, `inArray`/`between`, `gte`, `lte`) que `monthly-returns.ts` já importa; `gte`/`lte` não verificados nesta sessão.
- gh 2.105.0 — o desenho não usa o `gh`; nenhuma ajuda consultada.

**ADR:** nenhum.

## Testes
- `evolution.test.ts` (puro, sem banco): CA2 a CA6, CA8 a CA10, com linhas de retorno montadas no teste e `now` injetado; nomes citando a regra (ex.: `"RN-16: CDI e LCI 92% em base 100 a partir de 2026-10"`, `"RN-18: mês 36 depois do fim da janela"`).
- `handlers.test.ts`: CA1, CA7 e CA11 com dependências falsas; confere status, envelope, `Cache-Control: no-store` e a linha de log.
- Teste de `readMonthlyReturns` com o banco de teste (CA12), no molde dos testes existentes de `market-data`.
- Comandos: `make test` e `make lint`. Sem `make e2e`: a issue não toca tela.

## Passos de produção
nenhum.

## Riscos e dúvidas
- Hoje (2026-11-24) a resposta real só traz o ponto-base; os CAs com meses usam dados montados no teste.
- Se a meta Selic gravada não cobrir até `through`, a cota teórica sai com o estado do último ponto conhecido; a cobertura é da RN-23 e fica fora desta issue.
- A semente histórica pode ter gravado meses anteriores a `T`; a leitura começa em `T` e os ignora.

## Histórico
- 2026-11-24: criação.
- 2026-11-24: aprovada.
