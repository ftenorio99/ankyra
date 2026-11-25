# SPEC-53: adiciona o valor mensal da carteira e a cota real

**Issue:** #53 · **PRD:** F7 (RF-41 parcial, a parte da cota real; item 26 do fatiamento, M5) · **Fonte do escopo:** `docs/stories/5.2.valor-mensal-da-carteira-e-cota-real.story.md` · **Classe:** implementacao-simples · **Tamanho:** M
**Status:** aprovada · **Atualizada em:** 2026-11-25

## Contexto
A F7 mostra, em base 100, a cota teórica, a cota real do usuário, o CDI e a LCI 92% (RF-41, RN-16, RN-17). A #52 (SPEC-52) entregou `GET /api/evolucao` com a janela e as três séries que não dependem do usuário. Esta issue acrescenta a cota real (RN-17), calculada a partir dos fechamentos mensais ativos do usuário (`month_closes`, RN-24), sem tabela nova nem migração (opção A, respondida na issue). A tela é da #54.

## Objetivo
Cada ponto de `GET /api/evolucao` passa a ter o campo `real`: a cota real do usuário da sessão em base 100 (RN-17), calculada no núcleo a partir dos fechamentos ativos dele, ou `null` onde ela não pode ser calculada.

## Comportamento esperado
Definições: `T` = `tracking_start` (`2026-11`); `through` e `points` como na SPEC-52; `F(M)` = o fechamento **ativo** (sem `reopened_at`) do usuário da sessão na competência `M`; `vb(M)` = `value_before_cents` de `F(M)`; `c(M)` = `contribution_cents` de `F(M)`.

O fechamento da competência `M` é feito no início de `M` (RN-03): `vb(M)` é o valor da carteira antes do aporte de `M`, e `c(M)` é o aporte de `M`. Por isso `vb(M+1)` é o valor no fim de `M`, já com o aporte.

1. **Retorno do mês (RN-17):** com `F(M)` e `F(M+1)` presentes, `retorno(M) = (vb(M+1) − c(M)) / vb(M) − 1`. O aporte líquido entra no fim do mês, como pede a RN-17.
2. **Base (RN-16):** o ponto-base (`T − 1`, `2026-10`) tem `real = 100` quando existe `F(T)` com `vb(T) > 0`, porque `vb(T)` é o valor da carteira no fim de `2026-10`. Sem `F(T)`, ou com `vb(T) = 0`, `real = null` em todos os pontos, inclusive o base.
3. **Encadeamento:** `real(M) = real(M − 1) × (1 + retorno(M))`, de `T` em diante, em ordem.
4. **Parada:** o encadeamento para no primeiro `M` (a partir de `T`) em que valer qualquer uma das condições abaixo; `M` e todos os meses seguintes têm `real = null`, mesmo que haja fechamentos depois:
   - falta `F(M)` ou `F(M+1)` (mês sem fechamento ou buraco no meio da série);
   - `vb(M) = 0` (retorno não calculável; recomendação da triagem);
   - `vb(M+1) − c(M) < 0` (fator `1 + retorno` negativo: a cota real não tem sentido abaixo de zero).
   Um fator exatamente zero (`vb(M+1) = c(M)`) não para: `real(M) = 0`, e o mês seguinte para pela regra `vb = 0`.
5. **Consequência do item 1:** o mês mais recente com fechamento ainda não tem ponto, porque o ponto de `M` espera o fechamento de `M+1`. Hoje (2026-11-24) nenhum mês tem ponto real além do base.
6. **Só os meses de `points`:** `real` aparece só nos pontos que a SPEC-52 já devolve (até `through`). A cota real não cria pontos, mesmo com fechamentos depois de `through`. Fechamentos de competência anterior a `T` são ignorados.
7. **Só fechamentos ativos:** fechamentos reabertos (`reopened_at` preenchido) não entram. Um mês reaberto e reconcluído usa o fechamento ativo, o novo.
8. **Usuário:** a rota lê só os fechamentos do usuário da sessão. A janela e as séries `theoretical`, `cdi` e `lci` continuam iguais para todos.
9. **Erros:** os da SPEC-52 não mudam. Falha ao ler os fechamentos dá 503 `banco-indisponivel`, com a linha de log trazendo só a classe do erro (nunca valores, competências do usuário nem o id dele). Sem sessão, 401 antes de qualquer leitura de fechamento.
10. Valores em `number`, sem arredondar. A rota continua só lendo, com `Cache-Control: no-store`.

| Fechamentos ativos do usuário (`vb` / `c`, em reais) | `through` | `real` nos pontos |
|---|---|---|
| nenhum | qualquer | `null` em todos |
| só 2026-11 (100.000 / 5.000) | `2026-12` | base `100`; 2026-11 e 2026-12 `null` |
| 2026-11 (100.000 / 5.000), 2026-12 (106.050 / 5.000) | `2026-12` | base `100`; 2026-11 `101.05`; 2026-12 `null` |
| 2026-11 (100.000 / 5.000), 2026-12 (106.050 / 5.000), 2027-01 (112.000 / —) | `2026-12` | base `100`; 2026-11 `101.05`; 2026-12 `101.95520980669495` |
| 2026-11, 2027-01 e 2027-02, sem 2026-12 | `2027-01` | base `100`; 2026-11 em diante `null` (buraco em 2026-12) |
| 2026-12 e 2027-01, sem 2026-11 | `2026-12` | `null` em todos (sem `F(T)`) |
| 2026-11 com `vb = 0` | qualquer | `null` em todos |
| 2026-11 (100.000 / 5.000), 2026-12 (3.000 / —) | `2026-12` | base `100`; 2026-11 em diante `null` (fator negativo) |

## Critérios de aceite
| ID | Critério | Verificação |
|---|---|---|
| CA1 | `realQuota` no núcleo: com os fechamentos `2026-11` (`vb` 10.000.000, `c` 500.000), `2026-12` (`vb` 10.605.000, `c` 500.000) e `2027-01` (`vb` 11.200.000, `c` 0), `start = "2026-11"` e `end = "2026-12"`, devolve os retornos `0.0105` e `0.008958038661008957` e os valores em base 100 `101.05` e `101.95520980669495`, com diferença máxima de 1e-9 | unitário — `packages/core/test/tracking.test.ts` (nome cita RN-17) |
| CA2 | Aporte no fim do mês: o aporte `c(M)` é subtraído de `vb(M+1)` e não somado a `vb(M)`; com `vb(M) = 100`, `c(M) = 50` e `vb(M+1) = 150`, o retorno é `0` | unitário — núcleo (RN-17) |
| CA3 | Parada por falta de fechamento: sem `F(M)` ou sem `F(M+1)`, `realQuota` devolve só os meses anteriores a `M`, mesmo havendo fechamentos depois do buraco; sem `F(start)`, devolve lista vazia | unitário — núcleo (RN-17) |
| CA4 | Parada por valor inicial zero e por fator negativo: `vb(M) = 0` ou `vb(M+1) − c(M) < 0` encerram a lista antes de `M`; `vb(M+1) = c(M)` dá valor `0` em `M`, sem parar ali | unitário — núcleo (RN-17) |
| CA5 | Entrada inválida: centavos não inteiros, negativos ou não finitos, ou duas entradas na mesma competência, lançam `RangeError`; `packages/core` não importa banco, rede, relógio nem framework (o teste `import-restrictions` continua verde) | unitário — núcleo |
| CA6 | `buildEvolution` com o cenário da linha 4 da tabela (`now = 2027-01-10`, retornos de 2026-11 e 2026-12 completos): `points` tem `real` `100`, `101.05` e `101.95520980669495` (1e-9), e `theoretical`, `cdi` e `lci` iguais aos da SPEC-52 para os mesmos retornos | unitário — `apps/web/src/server/evolution/evolution.test.ts` (RN-16, RN-17) |
| CA7 | Ponto-base: sem fechamento ativo, `real = null` em todos os pontos, inclusive o base; com só `F(2026-11)` e `vb > 0`, base `100` e os demais `null`; com `vb(2026-11) = 0`, `null` em todos. No cenário de hoje (`now = 2026-11-24`, só o ponto-base), `real` é `100` com `F(2026-11)` e `null` sem ele | unitário — `evolution.test.ts` (RN-16, RN-17) |
| CA8 | `real` não cria pontos nem passa de `through`: com fechamentos de 2026-11 a 2027-02 e `through = "2026-11"` (2026-12 só com `CDI`), `points` tem dois pontos (base e 2026-11) e `real` de 2026-11 preenchido; fechamentos de competência anterior a `2026-11` não mudam o resultado | unitário — `evolution.test.ts` |
| CA9 | Buraco: fechamentos de 2026-11, 2027-01 e 2027-02, sem 2026-12, com `through = "2027-01"`, dão base `100` e `real = null` de 2026-11 em diante, com status 200 e sem erro | unitário — `evolution.test.ts` (RN-17) |
| CA10 | Só fechamentos ativos e só do usuário: `listActiveValues(userId, from)` devolve, para o usuário A, só os fechamentos ativos dele com competência `≥ from`, com `competence`, `valueBeforeCents` e `contributionCents`; não devolve o reaberto de A, nem os de B, nem os anteriores a `from`; num mês reaberto e reconcluído, devolve só o fechamento novo | unitário com o banco de teste — `month-close-repository.test.ts` |
| CA11 | O handler lê os fechamentos com o id da sessão: com dependências falsas, `readCloses` é chamado uma vez com o id devolvido por `getUserId` e `from = "2026-11"`; sem sessão, 401 `nao-autenticado` e `readCloses` não é chamado | unitário — `handlers.test.ts` |
| CA12 | Falha ao ler os fechamentos dá 503 `banco-indisponivel` com `Cache-Control: no-store`, e a linha de log tem só a classe do erro, sem id do usuário nem valores | unitário — `handlers.test.ts` |
| CA13 | Documentação: `docs/arquitetura/api.md` descreve o campo `real` na seção da evolução e a linha da tabela deixa de dizer que a cota real é da #53 e passa a dizer que a rota lê os fechamentos do usuário da sessão; o glossário ganha a tabela "Cota real (SPEC-53)"; a story 5.2 tem `**Issue:** #53`, os critérios marcados (o CA1 da story anotado como atendido pelas colunas já gravadas no fechamento), os arquivos alterados e as evidências | revisão — leitura dos três arquivos |
| CA14 | `make lint` e `make test` verdes; nenhuma migração nova em `apps/web/drizzle/` e `apps/web/src/db/schema.ts` sem mudança | `make lint`, `make test` e `git diff origin/main...HEAD --stat` |

## Fora de escopo
- Tela Evolução, gráfico e referências dos testes (RF-42): #54.
- Tabela nova, coluna nova ou migração para guardar o valor do fim do mês (opção B, descartada na issue).
- Registrar resgates ou aportes feitos fora do plano: o fechamento guarda o aporte do plano, e a diferença aparece como retorno (risco abaixo).
- TIR do usuário, rentabilidade anual ou comparação numérica com a teórica.
- Qualquer alteração em fechamento já concluído, no gatilho `0007` ou em `config/metodologia-v1.json`.

## Desenho técnico
**Arquivos e módulos:**
- `packages/core/src/tracking.ts`: nova `realQuota` e os tipos `RealQuotaClose` e `RealQuotaMonth`; exportados em `packages/core/src/index.ts`.
- `packages/core/test/tracking.test.ts`: testes de CA1 a CA5, com nomes citando RN-17.
- `apps/web/src/server/plan/month-close-repository.ts`: novo método `listActiveValues(userId, from)` em `MonthCloseRepository` e em `createMonthCloseRepository`. Os fakes do repositório nos testes existentes ganham o método, se o tipo exigir.
- `apps/web/src/server/plan/month-close-repository.test.ts`: CA10.
- `apps/web/src/server/contracts/evolution.ts`: campo `real: number | null` em `EvolutionPoint`; o comentário de `EvolutionView` deixa de dizer que a cota real é da #53.
- `apps/web/src/server/evolution/evolution.ts`: `buildEvolution` recebe `closes` e preenche `real` com `realQuota`.
- `apps/web/src/server/evolution/handlers.ts`: `EvolutionDeps.readCloses`; o handler a chama com o id da sessão, junto das leituras existentes.
- `apps/web/src/server/evolution/deps.ts`: `readCloses: (userId, from) => createMonthCloseRepository(db).listActiveValues(userId, from)`.
- `apps/web/src/server/evolution/evolution.test.ts` e `handlers.test.ts`: CA6 a CA9, CA11 e CA12; os testes existentes passam `closes: []` e conferem `real: null`.
- `docs/arquitetura/api.md`, `docs/dominio/glossario.md`, `docs/stories/5.2.valor-mensal-da-carteira-e-cota-real.story.md`.

**Dados:** nenhuma migração. Lê `month_closes` (`competence`, `value_before_cents`, `contribution_cents`) com `user_id = <sessão>`, `reopened_at IS NULL` e `competence >= '2026-11'`. Usa o índice `month_closes_user_id_idx`.

**Interfaces:**
```ts
// packages/core/src/tracking.ts
export interface RealQuotaClose {
  competence: Competence;
  valueBeforeCents: number;   // inteiro ≥ 0: valor antes do aporte do mês
  contributionCents: number;  // inteiro ≥ 0: aporte do mês
}
export interface RealQuotaMonth {
  month: Competence;
  monthlyReturn: number;      // RN-17
  value: number;              // cota real em base 100 no fim do mês
}
/**
 * RN-17: cota real em base 100 (100 no fim de `start − 1`), de `start` até
 * `end` no máximo, parando no primeiro mês não calculável. Lista vazia sem
 * fechamento em `start` ou com `vb(start) = 0`.
 */
export function realQuota(input: {
  closes: readonly RealQuotaClose[];
  start: Competence;
  end: Competence;
}): RealQuotaMonth[];

// apps/web/src/server/plan/month-close-repository.ts
listActiveValues(userId: string, from: Competence): Promise<RealQuotaClose[]>;

// apps/web/src/server/contracts/evolution.ts
type EvolutionPoint = {
  month: Competence;
  theoretical: number;
  cdi: number;
  lci: number;
  /** Cota real do usuário em base 100 (RN-17); `null` onde não é calculável. */
  real: number | null;
};

// apps/web/src/server/evolution/evolution.ts
function buildEvolution(input: {
  rows: ReadonlyArray<EvolutionRow>;
  selicSeries: SelicSeries;
  closes: readonly RealQuotaClose[];
  now: Date;
}): EvolutionView;

// apps/web/src/server/evolution/handlers.ts
type EvolutionDeps = {
  // ...as da SPEC-52
  readCloses: (userId: string, from: Competence) => Promise<RealQuotaClose[]>;
};
```

`buildEvolution` chama `realQuota({ closes, start: T, end: through })` só quando `through !== null`; o base recebe `real = 100` quando `closes` tem `T` com `vb > 0` (inclusive com `through = null`), e o ponto `T + i` recebe o `value` da posição `i` da lista, ou `null` além dela.

Resposta (200), exemplo da linha 4 da tabela (`theoretical` ilustrativo; `cdi` e `lci` do CA4 da SPEC-52):
```json
{
  "window": { "month": 3, "of": 36, "start": "2026-11", "end": "2029-10" },
  "through": "2026-12",
  "points": [
    { "month": "2026-10", "theoretical": 100, "cdi": 100, "lci": 100, "real": 100 },
    { "month": "2026-11", "theoretical": 100.83, "cdi": 101, "lci": 100.92, "real": 101.05 },
    { "month": "2026-12", "theoretical": 101.71, "cdi": 103.02, "lci": 102.776928, "real": 101.95520980669495 }
  ]
}
```

**Decisões:**
- Valor final do mês derivado do fechamento seguinte, `retorno(M) = (vb(M+1) − c(M)) / vb(M) − 1`, sem tabela nem migração — resposta 2 da issue (opção A); os meses concluídos ficam intactos. Alternativa descartada: o usuário informar o valor do fim do mês numa tabela nova (opção B).
- Só fechamentos ativos, e a cota real para no primeiro buraco, sem erro — resposta 3 da issue. Alternativa descartada: pular o mês faltante e seguir encadeando, que inventaria valor.
- Base 100 em `2026-10` e encadeamento a partir do `tracking_start`, com o mesmo ponto-base da teórica (recomendação da triagem) — a story pede o ponto-base da RN-16. Ajuste desta spec: o base só vale `100` quando há `F(2026-11)` com `vb > 0`, porque é ele que dá o valor do fim de `2026-10`; sem ele, `null`. Alternativa descartada: começar a base no primeiro fechamento do usuário, que descola a cota real da teórica; e base `100` sempre, que mostraria um ponto real sem nenhum valor do usuário.
- Campo `real` em cada ponto de `points`, `null` onde não há cota real, sem criar meses além de `through` (recomendação da triagem) — a SPEC-52 já previa acrescentar `real` ao mesmo ponto. Alternativa descartada: lista separada ou estender `points` com a teórica vazia, que muda o contrato existente.
- `vb(M) = 0` para a cota real ali, como num buraco (recomendação da triagem) — o retorno não é calculável e a story manda não inventar valor. Alternativa descartada: retorno zero e seguir encadeando.
- Fator `1 + retorno` negativo (`vb(M+1) < c(M)`) também para a cota real, e fator zero não para — uma cota abaixo de zero não tem sentido, e isso só acontece quando o aporte do plano não foi feito e a carteira caiu. Alternativa descartada: deixar a cota ficar negativa, ou limitá-la a zero, que inventaria valor.
- Cálculo em `realQuota` no núcleo, recebendo os fechamentos e devolvendo retorno e valor por mês — o `CLAUDE.md` põe todo cálculo financeiro em `packages/core`, e devolver o retorno deixa o teste do RN-17 direto. Alternativa descartada: calcular em `evolution.ts`, fora do núcleo; ou usar `base100` com os retornos, que exigiria montar os retornos fora do núcleo.
- Leitura por um método novo `listActiveValues` no repositório de fechamentos, com o filtro de usuário, ativo e competência no SQL — devolve só as três colunas necessárias, e o filtro de dono fica num lugar testado com o banco. Alternativa descartada: reusar `list(userId)` e filtrar em memória, que traz posições e ordens que a rota não usa.
- Atualizar a linha `Issue:` da story para #53 junto com a implementação (recomendação da triagem) — o `CLAUDE.md` manda atualizar a story ao concluir a issue. Alternativa descartada: um PR `docs` separado.
- Nomes em inglês (registrados no glossário): `realQuota`, `RealQuotaClose`, `RealQuotaMonth`, `monthlyReturn`, `listActiveValues`, `readCloses`, `real` (cota real em base 100). Alternativa descartada: `userQuota`, que não diz que é a cota "real" da RN-17.

**Fontes da documentação:**
- drizzle-orm 0.45.4 — sem doc consultada: `listActiveValues` usa `and`, `eq`, `isNull` (já importados em `month-close-repository.ts`) e `gte` (já usado em `monthly-returns.ts`); "não verificada" nesta sessão.
- next 16.4.6 — sem mudança na rota (`app/api/evolucao/route.ts` continua igual); nenhuma doc consultada.
- gh 2.105.0 — o desenho não usa o `gh`; nenhuma ajuda consultada.

**ADR:** nenhum.

## Testes
- `packages/core/test/tracking.test.ts`: CA1 a CA5, com nomes como `"RN-17: retorno do mês com o aporte no fim do mês"` e `"RN-17: a cota real para no primeiro mês sem fechamento"`.
- `apps/web/src/server/evolution/evolution.test.ts` (puro): CA6 a CA9, com retornos e fechamentos montados no teste e `now` injetado; os testes existentes da SPEC-52 passam a conferir `real`.
- `apps/web/src/server/evolution/handlers.test.ts`: CA11 e CA12 com dependências falsas; confere status, envelope, `Cache-Control: no-store`, a chamada de `readCloses` e a linha de log.
- `apps/web/src/server/plan/month-close-repository.test.ts`: CA10 com o banco de teste (dois usuários, um fechamento reaberto e reconcluído, um anterior a `2026-11`).
- Comandos: `make test` e `make lint`. Sem `make e2e`: a issue não toca tela.

## Passos de produção
nenhum.

## Riscos e dúvidas
- O fechamento grava o aporte do plano, não o executado. Resgate, aporte fora do plano ou aporte não feito aparecem como retorno na cota real. A `linguagem-e-avisos.md` deve ganhar o aviso na tela (#54).
- O fechamento de `M` pode ser feito depois do início de `M` (dias úteis, RN-03, ou fora do calendário); o valor de `vb(M+1)` é o do dia do fechamento, não o do último dia de `M`. A RN-17 não pede mais precisão que isso.
- Hoje (2026-11-24) a resposta real tem só o ponto-base, com `real` `100` ou `null`; os CAs com meses usam dados montados no teste. O primeiro ponto real além do base depende dos fechamentos de 2026-11 e de 2026-12 e dos retornos de 2026-11.

## Histórico
- 2026-11-24: criação.
- 2026-11-25: aprovada (label `spec-aprovada`).
