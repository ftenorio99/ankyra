# SPEC-25: adiciona a semente histórica desde 2012

**Issue:** #25 · **PRD:** F7 (item 16 do fatiamento, M3; story 3.6 do épico 3, `docs/stories/3.6.semente-historica.story.md`, criada na implementação) · **Classe:** implementacao-simples · **Tamanho:** M
**Status:** aprovada · **Atualizada em:** 2026-11-22

## Contexto
A Evolução (F7) e a cota teórica (RN-16) precisam dos retornos mensais desde 2012 e da meta Selic diária desde 2010. O job `series-mensais` (#24, já na `main`) só preenche as últimas 12 competências fechadas, e o job da Selic (#21) busca a série no SGS. `docs/arquitetura/fontes-de-dados.md` (seção "Carga inicial") pede que a história seja carregada uma vez a partir dos arquivos da base de pesquisa (`dados_v1.csv` e `selic_meta_diaria.csv`, já versionados em `packages/core/test/fixtures/`), e depois só incrementos. Esta issue cria essa carga, pelo comando `npm run dados:semente`.

## Objetivo
`npm run dados:semente`, rodado num banco migrado, grava em `monthly_returns` os 178 meses × 7 séries de `dados_v1.csv` e em `selic_target` os 6.152 dias de `selic_meta_diaria.csv`, sem sobrescrever nenhuma linha que já exista, e uma segunda execução não muda nada.

## Comportamento esperado

### Entradas
Os dois arquivos são lidos de `packages/core/test/fixtures/`, só para leitura (não são copiados, alterados nem regravados):

| Arquivo | Formato esperado | Linhas de dados hoje |
|---|---|---|
| `dados_v1.csv` | cabeçalho `,` + uma coluna por série; cada linha `AAAA-MM,<valor>,…`, valor em fração | 178 (`2012-01` a `2026-10`) |
| `selic_meta_diaria.csv` | cabeçalho `,selic`; cada linha `AAAA-MM-DD,<valor>`, valor em % a.a. | 6.152 (`2010-01-01` a `2026-11-04`) |

### Validação (antes de gravar qualquer coisa)
Os dois arquivos são lidos e validados por inteiro antes de abrir a transação. Qualquer item abaixo fora da regra é **erro de formato**: nada é gravado em nenhuma das duas tabelas.

- **Linhas:** separador `,`, fim de linha `\n` ou `\r\n`. Linhas vazias no fim do arquivo são ignoradas; uma linha vazia no meio é erro.
- **`dados_v1.csv`, cabeçalho:** a 1ª célula é vazia e as demais são exatamente as 7 séries de `RETURN_SERIES` (`IRFM`, `IMAB5`, `IMAB5P`, `CDI`, `USD`, `IBOV`, `GLOBAL`), cada uma uma vez, em qualquer ordem. Coluna a mais, a menos ou repetida é erro.
- **`dados_v1.csv`, linhas:** 8 células; a 1ª é uma competência `AAAA-MM` com mês de `01` a `12` (`isCompetence` do núcleo), sem repetição no arquivo; cada valor é um número decimal, aceita notação científica (`1.2e-05`, como em 3 linhas do arquivo atual), convertido com `Number` sem arredondar, finito e maior que `-1` (retorno de `-100%` ou menor é erro). Célula vazia é erro.
- **`selic_meta_diaria.csv`, cabeçalho:** exatamente `,selic`.
- **`selic_meta_diaria.csv`, linhas:** 2 células; a 1ª é uma data civil real `AAAA-MM-DD` (`2026-02-30` é erro), sem repetição; a 2ª casa com `^[0-9]{1,4}(\.[0-9]{1,2})?$` (cabe em `numeric(6,2)`) e é gravada como texto, sem passar por ponto flutuante, como na #20.
- Arquivo vazio (só cabeçalho ou nada) é erro.

### Gravação
- Uma transação para as duas tabelas. Se qualquer inserção falhar, nada fica gravado.
- `monthly_returns`: uma linha por (competência, série), com `value` = o número lido e `source = "seed"`.
- `selic_target`: uma linha por data, com `value` = o texto lido.
- Conflito com linha existente (mesma chave): **não sobrescreve** (`ON CONFLICT DO NOTHING`). Vale para linha gravada pelos jobs (#21, #24) e por uma execução anterior da semente. O valor, o `source` e as demais linhas ficam como estavam.
- Lotes de até 1.000 linhas por `INSERT`, como em `upsertSelicTarget`.
- A semente não toca em `source_freshness` nem em outra tabela.
- Linhas já gravadas fora do intervalo dos arquivos (ex.: `2026-11` vindo do job) não são lidas, alteradas nem apagadas.

### Saída do comando
- **Sucesso:** código de saída `0` e uma linha só, com contagens e nada mais:
  `semente: monthly_returns inseridas=<n> existentes=<m>; selic_target inseridas=<n> existentes=<m>`
  `inseridas` é o número de linhas que o `INSERT` devolveu (`.returning()`); `existentes` = linhas do arquivo − `inseridas`.
- **Falha:** código de saída `1` e uma linha `semente: falhou (<código>)`, mais `arquivo=<nome> linha=<n>` no erro de formato (nome do arquivo sem pasta; número da linha no arquivo, contando o cabeçalho como 1):

| Situação | `<código>` |
|---|---|
| `DATABASE_URL` ausente ou vazia | `sem-database-url` |
| arquivo não encontrado ou sem permissão | `arquivo` |
| erro de formato (seção "Validação") | `formato` |
| conexão ou erro do banco (inclui tabela inexistente, banco sem migração) | `banco` |

- Nenhuma saída (sucesso ou falha) traz valores das séries, caminho absoluto, `DATABASE_URL` nem a mensagem crua do erro.
- O comando lê `DATABASE_URL` do ambiente, carregando antes o `.env` da raiz do monorepo se existir (como `apps/web/scripts/next-with-env.mjs`). Não exige `BETTER_AUTH_SECRET` nem `BETTER_AUTH_URL`.

## Critérios de aceite
| ID | Critério | Verificação |
|---|---|---|
| CA1 | Banco vazio: `seedHistory` com os dois arquivos reais grava 1.246 linhas em `monthly_returns` (178 competências × 7 séries, de `2012-01` a `2026-10`), todas com `source = "seed"`, e 6.152 linhas em `selic_target` (`2010-01-01` a `2026-11-04`); devolve `inserted` = 1.246 e 6.152 e `existing` = 0 e 0 | integração (`ankyra_test`) |
| CA2 | Valores sem arredondar: para toda linha de `dados_v1.csv`, o `value` gravado é estritamente igual (`===`) a `Number(<texto da célula>)`, inclusive nas 3 células em notação científica; para toda linha de `selic_meta_diaria.csv`, `value` lido do banco é numericamente igual ao texto do arquivo (`8.75` → `"8.75"`) | integração |
| CA3 | Idempotência: segunda execução logo depois da primeira devolve `inserted` = 0 e 0, `existing` = 1.246 e 6.152, e o conteúdo das duas tabelas (todas as colunas) é idêntico ao da primeira execução | integração |
| CA4 | Não sobrescreve: com `monthly_returns` já contendo (`2026-10`, `CDI`, `0.5`, `cdi`) e (`2026-11`, `CDI`, `0.01`, `cdi`) e `selic_target` com (`2026-11-04`, `"15.00"`), a semente mantém essas três linhas com os valores e o `source` de antes, grava as outras 1.245 e 6.151 linhas e devolve `existing` = 1 e 1 | integração |
| CA5 | Tudo ou nada no formato: com um `dados_v1.csv` de teste em que a linha 50 tem `abc` numa célula, a semente lança erro de formato com `file = "dados_v1.csv"` e `line = 50`, e as duas tabelas continuam vazias (inclusive `selic_target`, cujo arquivo era válido) | integração, com conteúdo de arquivo injetado |
| CA6 | Validação de `dados_v1.csv`: cada caso abaixo é erro de formato com o número de linha certo — cabeçalho sem `USD`; cabeçalho com `CDI` duas vezes; linha com 7 células; competência `2026-13`; competência repetida; célula vazia; valor `-1`; valor `Infinity`; linha vazia no meio. Um valor `-0.99`, um `1.2e-05` e linhas vazias no fim do arquivo são aceitos | unitário (parser puro) |
| CA7 | Validação de `selic_meta_diaria.csv`: cada caso abaixo é erro de formato — cabeçalho `,meta`; data `2026-02-30`; data repetida; valor `12.345`; valor `12345.00`; valor vazio; arquivo só com cabeçalho. Fim de linha `\r\n` é aceito | unitário (parser puro) |
| CA8 | Tudo ou nada no banco: com o `insert` de `selic_target` injetado para lançar no 2º lote, `monthly_returns` também fica vazia depois da chamada (transação desfeita) | integração |
| CA9 | A semente não toca em `source_freshness`: com uma linha `cdi` pré-existente, ela fica igual depois da semente, e nenhuma linha nova é criada | integração |
| CA10 | CLI: `runSeedCli` com `DATABASE_URL` ausente sai com `1` e escreve `semente: falhou (sem-database-url)`; com um arquivo inexistente sai com `1` e `semente: falhou (arquivo)`; com erro de formato sai com `1` e `semente: falhou (formato) arquivo=dados_v1.csv linha=<n>`; com sucesso sai com `0` e a linha de contagens da seção "Saída do comando". Em nenhum caso a saída contém um marcador posto no valor da `DATABASE_URL`, no caminho da pasta ou num valor do CSV de teste | unitário, com `env`, leitura de arquivo e `log` injetados |
| CA11 | Os arquivos de `packages/core/test/fixtures/` seguem com o SHA-256 do `LEIAME.md` depois dos testes (o teste existente de `tracking.test.ts` continua passando) e não há cópia deles fora dessa pasta (`git ls-files '*dados_v1.csv' '*selic_meta_diaria.csv'` lista só os dois de lá) | `make test`; manual — o comando `git ls-files` |
| CA12 | Comando real em dev: com `make db-up` e `make db-migrate`, `npm run dados:semente` na raiz imprime `inseridas=1246` e `inseridas=6152` na 1ª vez e `inseridas=0 existentes=1246` e `inseridas=0 existentes=6152` na 2ª, com código de saída `0` nas duas | manual, banco de dev; saída colada nas evidências da story |
| CA13 | `make lint` e `make test` verdes; story 3.6 criada; glossário, `modelo-de-dados.md` (`source` passa a listar `seed` e "Sem seed" sai), `fontes-de-dados.md` ("Carga inicial" diz que a semente lê os arquivos de `packages/core/test/fixtures/`, sem cópia) e `docs/operations/ambiente-local.md` (como e quando rodar a semente) atualizados | `make lint`, `make test`; manual — leitura dos documentos |

## Fora de escopo
- Buscar a história nas fontes reais (SGS, Anbima, Yahoo): o job da #24 cobre só a janela recente; a semente usa os arquivos.
- Atualizar o frescor (`source_freshness`): o frescor mede as fontes reais, e a próxima execução dos jobs já calcula `covers_until` sobre a tabela inteira.
- Ler os retornos do banco para a Evolução e a cota teórica: item 25 do fatiamento.
- Rodar a semente sozinha no deploy ou no `make db-migrate`: ela é um comando explícito.
- Conferir o SHA-256 dos arquivos dentro do comando: o teste existente já protege os arquivos no repositório.
- Apagar ou corrigir linhas já gravadas que divirjam dos arquivos.

## Desenho técnico
**Arquivos e módulos:**
- `apps/web/src/server/market-data/history-seed.ts` (novo):
  - `parseReturnsCsv(content: string)` e `parseSelicCsv(content: string)`: puros, validam e devolvem as linhas; lançam `SeedFormatError` com `file` e `line`.
  - `seedHistory(input)`: grava numa transação, com `ON CONFLICT DO NOTHING` e `.returning()` para contar.
  - `SEED_FILES`: os nomes dos dois arquivos; `SEED_SOURCE = "seed"`.
- `apps/web/src/server/market-data/history-seed.test.ts` (novo): CA1 a CA9, no `ankyra_test`, limpando `monthly_returns`, `selic_target` e `source_freshness` antes de cada caso.
- `apps/web/src/cli/seed-history.ts` (novo): `runSeedCli` (testável) e a chamada de topo que carrega o `.env` da raiz, lê os dois arquivos de `packages/core/test/fixtures/` (caminho resolvido a partir de `__dirname`), abre um `Pool` próprio do `pg` só com `DATABASE_URL`, roda `seedHistory`, fecha o pool e sai com o código. Fica em `src/` para entrar no `tsc --noEmit` do app. Teste em `apps/web/src/cli/seed-history.test.ts` (CA10).
- `apps/web/package.json`: script `"dados:semente": "tsx src/cli/seed-history.ts"` e `tsx` em `devDependencies` (`^4.23.15`, a versão já no lockfile).
- `package.json` (raiz): script `"dados:semente": "npm run dados:semente -w @ankyra/web"`.
- Docs: `docs/stories/3.6.semente-historica.story.md` (nova, no modelo `_modelo.story.md`), `docs/dominio/glossario.md`, `docs/arquitetura/modelo-de-dados.md`, `docs/arquitetura/fontes-de-dados.md`, `docs/operations/ambiente-local.md`.
- Sem mudança em `packages/core/test/fixtures/` nem em `schema.ts`.

**Dados:** sem migração. Usa `monthly_returns` (#24) e `selic_target` (#20) como estão. `source` ganha o valor `seed`, só no código e na documentação (a coluna não tem `CHECK`).

**Interfaces:**
```ts
// apps/web/src/server/market-data/history-seed.ts
export const SEED_SOURCE = "seed";
export const SEED_FILES = { returns: "dados_v1.csv", selic: "selic_meta_diaria.csv" } as const;
export class SeedFormatError extends Error { file: string; line: number }
export type SeedReturnRow = { competence: Competence; assetClass: ReturnSeries; value: number };
export type SeedSelicRow = { date: CivilDate; value: string };
export function parseReturnsCsv(content: string): SeedReturnRow[];
export function parseSelicCsv(content: string): SeedSelicRow[];
export type SeedResult = {
  monthlyReturns: { inserted: number; existing: number };
  selicTarget: { inserted: number; existing: number };
};
export function seedHistory(input: {
  db: Database;
  returnsCsv: string;
  selicCsv: string;
}): Promise<SeedResult>;

// apps/web/src/cli/seed-history.ts
export function runSeedCli(input: {
  env: Record<string, string | undefined>;
  readFixture: (name: string) => Promise<string>;
  connect: (databaseUrl: string) => { db: Database; close: () => Promise<void> };
  log: (line: string) => void;
}): Promise<0 | 1>;
```
O parser valida os dois arquivos antes de `seedHistory` abrir a transação, então um erro de formato num deles impede a gravação dos dois (CA5).

**Nomes em inglês** (entram no glossário):

| Português | Inglês no código |
|---|---|
| semente histórica | `seedHistory`, `SeedResult` |
| fonte "semente" em `monthly_returns` | `SEED_SOURCE` (`"seed"`) |
| arquivos da semente | `SEED_FILES`, `parseReturnsCsv`, `parseSelicCsv` |
| erro de formato da semente | `SeedFormatError` |
| comando da semente | `runSeedCli` (comando `npm run dados:semente`) |

**Decisões:**
- Carrega retornos mensais **e** Selic diária, porque a seção "Carga inicial" de `fontes-de-dados.md` descreve as duas séries e o custo é baixo (recomendação da triagem). Alternativa descartada: só os retornos, já que a #20 carrega a Selic desde 2010 pelo SGS.
- `INSERT … ON CONFLICT DO NOTHING`, sem sobrescrever linhas existentes, porque a doc fala em carga única seguida de incrementos e os jobs gravam dados das fontes reais (recomendação da triagem). Alternativa descartada: upsert que sobrescreve, que trocaria dados das fontes reais pelos da base de pesquisa.
- Lê direto de `packages/core/test/fixtures/`, sem copiar, para não criar duas fontes de verdade de um arquivo imutável (recomendação da triagem). Alternativa descartada: segunda cópia junto ao script. `fontes-de-dados.md` é corrigido.
- O teste confere a contagem completa (178 × 7 e 6.152) e que a segunda execução não muda nada (recomendação da triagem). Alternativa descartada: conferir só amostras, que deixaria passar linha faltando.
- Nomes em inglês da SPEC-24 (`monthly_returns`, `competence`, `asset_class`, `value`) e valores como estão nos CSVs, sem arredondar (recomendação da triagem). Alternativa descartada: nomes do modelo de dados antigo em português.
- `source = "seed"` nas linhas de `monthly_returns`, para distinguir a origem das linhas dos jobs (`cdi`, `ptax`, `anbima`, `yahoo`); a SPEC-24 deixou o valor para esta issue. Alternativa descartada: reusar o nome da fonte de cada classe, o que esconderia que o dado veio da base de pesquisa.
- Uma transação para as duas tabelas e validação completa antes de gravar, para que um arquivo com defeito nunca deixe uma carga pela metade. Alternativa descartada: uma transação por tabela, que deixaria a Selic gravada sem os retornos.
- A semente não registra frescor: `source_freshness` mede a última coleta real de cada fonte, e gravar sucesso ali a partir de um arquivo mascararia uma fonte que nunca rodou. Alternativa descartada: `recordSuccess` com `covers_until = 2026-10-31`.
- Roda com `tsx`, declarado em `devDependencies` do app. O Node 26 remove tipos sozinho, mas não resolve os imports sem extensão do código do app (`../../db/schema`), e `tsx` já está no lockfile como dependência transitiva. Alternativa descartada: compilar o script com `tsc` para JavaScript antes de rodar, um passo de build a mais só para um comando.
- O nome do comando fica `dados:semente`, como já documentado em `ambiente-local.md` e na triagem: é interface com o usuário, como as rotas `/api/jobs/series-mensais`. Alternativa descartada: `data:seed`, que mudaria um comando já documentado.
- O CLI abre um `Pool` próprio só com `DATABASE_URL`, em vez de `getDb()`, porque `readEnv` exige as variáveis do Better Auth, que a semente não usa. Alternativa descartada: exigir o `.env` completo para uma carga de dados.

**Fontes da documentação:**
- drizzle-orm 0.45.4: Context7 `/drizzle-team/drizzle-orm-docs` (`onConflictDoNothing` e `.returning()` no insert de Postgres); versão não confirmada (doc geral). `transaction` como em `selic-target.ts`.
- tsx 4.23.15: doc local `node_modules/tsx/README.md` (uso `tsx <arquivo>`); a versão é a do `package-lock.json`.
- pg 8.23.1: `Pool` com `connectionString`, como em `apps/web/src/db/migrate.ts`.
- Node 26 (`process.loadEnvFile`, `process.features.typescript = "strip"`): conferido no runtime local (v26.13.0) e em `apps/web/scripts/next-with-env.mjs`.
- gh 2.105.0: nenhum comando do `gh` no desenho técnico.

**ADR:** nenhum.

## Testes
- `apps/web/src/server/market-data/history-seed.test.ts`:
  - parsers puros: CA6 e CA7, com conteúdos de CSV escritos no próprio teste;
  - integração no `ankyra_test`: CA1 a CA5, CA8 e CA9, lendo os arquivos reais de `packages/core/test/fixtures/` só para leitura (CA1 a CA4, CA9) ou conteúdo injetado (CA5); CA8 com um `db` que delega ao real e lança no 2º lote de `selic_target`.
- `apps/web/src/cli/seed-history.test.ts`: CA10, com `env`, `readFixture`, `connect` e `log` falsos (o caso de sucesso usa o `ankyra_test`).
- `packages/core/test/tracking.test.ts` (existente, sem mudança): parte do CA11.
- Comandos: `make db-up`, `make test`, `make lint`; CA12 manual em dev com `make db-migrate` e `npm run dados:semente` duas vezes. Sem tela, então sem `make e2e`.

## Passos de produção
- Depois da migração `0003_monthly_returns` (#24) aplicada, rodar uma vez `npm run dados:semente` com a `DATABASE_URL` de produção, no ambiente do deploy. Rodar de novo é seguro (não sobrescreve nada).

## Riscos e dúvidas
- Se a semente rodar depois do job `series-mensais` (#24) em produção, os 12 meses recentes ficam com os valores das fontes reais e o resto com os da base de pesquisa. É o comportamento pedido (CA4); a paridade entre os dois já é conferida pelo CA2 da SPEC-24.
- `tsx` passa a ser dependência direta: se uma versão futura do Node resolver imports sem extensão, a troca por `node` puro entra num PR `chore`.
- `dados_v1.csv` termina em `2026-10`. O mês de `2026-11` em diante depende só do job da #24.

## Histórico
- 2026-11-22: criação.
- 2026-11-22: aprovada.
