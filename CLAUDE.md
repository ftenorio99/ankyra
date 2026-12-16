# CLAUDE.md

Regras deste projeto para o Claude Code. Ajustes específicos do projeto ficam na seção "Projeto", no fim do arquivo.

## Fluxo da fábrica
O ciclo da issue roda pela Fábrica nativa do Claude Code (plugin `fabrica-cc`, repositório `fabrica-claude-code`). O ciclo completo tem duas aprovações humanas, a spec antes de qualquer código e o PR antes do merge; a trilha leve, para issue clara e não sensível, tem só a do PR. `/fabrica-cc:status <nº>` mostra em que ponto a issue está, e `/fabrica-cc:avancar <nº>` roda as etapas até o próximo portão.

1. Issue com a label `agente` → `/fabrica-cc:triagem <nº>`. Se faltar informação: perguntas na issue + `precisa-info`. Numa issue `P` ou `M` clara e não sensível, a triagem publica uma spec curta e aplica `trilha-leve`, e o fluxo segue direto para o passo 4.
2. `/fabrica-cc:spec <nº>`: a spec, com critérios de aceite, vai num comentário da issue que começa com `<!-- fabrica-cc:spec -->` → `spec-pronta`.
3. O usuário aplica `spec-aprovada`. Sem essa label, aplicada pelo usuário depois da última versão da spec, não escreva código para a issue. A exceção é a trilha leve: com `trilha-leve` aplicada pela triagem, a spec curta libera a implementação sem `spec-aprovada` (ADR 0018 da Fábrica).
4. `/fabrica-cc:implementar <nº>`: o subagente `implementador` trabalha numa worktree própria, escreve o teste de cada critério e roda `make lint` e os testes que o sandbox permite. Testes que precisam de Docker ficam com o CI do PR. Falhou duas vezes → pare e reporte na issue com `escalonado`.
5. `/fabrica-cc:revisar <nº>`: um revisor novo a cada rodada, contra a spec (na trilha leve, sem revisor) → PR com `Fixes #<nº>` e evidência por critério → CI verde → `pronto-revisao`.
6. O usuário revisa e aprova o merge.

O agente fala com o GitHub pela identidade do GitHub App da Fábrica: `fabrica-cc-gh` no lugar de `gh` e `fabrica-cc-git` para `push`, `fetch` e `pull`. Mudança em `.github/workflows/` é enviada pelo usuário (ADR 0021 da Fábrica). A Fábrica anterior (plugin `fabrica`, skills `/fabrica:*`) está aposentada: não a use neste repositório, porque as duas gerações usam as mesmas labels.

Documentos: `docs/prd.md` (produto) e `docs/adr/` (decisões de arquitetura). As specs ficam nos comentários das issues; `specs/` guarda as da Fábrica anterior.

## Idioma
- Código em **inglês**: nomes de variáveis, funções, classes, arquivos e pastas.
- Em **português**: comentários, documentação, issues, specs, PRs e descrições de commit.

## Git e GitHub
- A `main` nunca recebe commit ou push direto; toda mudança entra por PR a partir de uma branch da `main` atualizada.
- Branches: `<tipo>/<nº-da-issue>-<descricao-curta>`, em minúsculas e com hífens (ex.: `feat/12-tela-login`). Sem issue, omita o número.
- Todo `feat` e `fix` começa por uma issue. `chore`, `docs` e `style` pequenos podem ir sem issue.
- Commits no padrão Conventional Commits, prefixo em inglês e descrição em português, no imperativo, minúsculas e sem ponto final: `feat: adiciona tela de login`.
- Tipos: `feat`, `fix`, `docs`, `style`, `refactor`, `test`, `chore`, `build`, `ci`, `perf`.
- O título do PR segue o mesmo padrão (vira a mensagem do squash). Merge com squash, apagando a branch, só depois da confirmação do usuário.

## Segredos
- Nunca commitar credenciais, tokens ou `.env`. Versione um `.env.example` sem valores reais.
- `.env`, `.env.local`, `.env.development` e `.env.test` só têm valores de dev ou de homologação: o agente os lê. Os segredos de produção ficam no provedor (os secrets do deploy), nunca na máquina.
- Os hosts e os literais de produção (prefixos de chave, nomes de variáveis) ficam listados em `.fabrica/producao.txt`. As etapas de agente não rodam comando que os cite, e o sandbox bloqueia os hosts na rede.
- Antes de cada commit, revise o que está em stage (`git diff --staged`).

## Versões e dependências
- Projeto novo nasce na **LTS mais recente** do runtime (ex.: Node) e na versão estável atual de cada dependência principal. Confira na hora, pela fonte oficial (ex.: `https://nodejs.org/dist/index.json`) ou pelo Context7; nunca use a versão de memória do modelo.
- Fixe a versão do runtime num lugar só, lido pelo CI e pelo Docker (ex.: `.nvmrc`), e repita a faixa em `engines` do `package.json`.
- Quando sair uma LTS nova, a atualização entra por um PR `chore` com lint, testes e build verdes.

## Projeto

Ankyra: aplicativo de apoio à decisão para a Carteira Âncora (metodologia própria de alocação, com o CDI como base e régua). Produto e requisitos em `PRODUCT.md` e `docs/produto/prd.md`. O app não executa ordens nem recomenda investimentos.

### Como a fábrica usa a documentação existente
- As **stories** em `docs/stories/` descrevem o escopo de produto de cada entrega. Cada story vira **uma issue** do GitHub (título `feat: ...`, corpo apontando para o arquivo da story, label `agente`). A issue conduz o fluxo; a story continua sendo a fonte do que entregar.
- A spec (`specs/SPEC-<nº>.md`) deriva da story e traz os critérios de aceite verificáveis. Ao concluir, marque os critérios na story e liste os arquivos alterados, como a story já prevê.
- Ordem de verdade, em caso de conflito ou lacuna: `config/metodologia-v1.json` → `docs/dominio/regras-de-negocio.md` → `docs/produto/prd.md` → story → spec. Na dúvida, pare e pergunte na issue (`precisa-info`).
- Onde a documentação antiga contradiz este arquivo (branches `story/...`, commits com `[2.2]`, papéis `@dev`/`@qa`, comandos `npm run`, nomes de domínio em português), vale este arquivo. A migração dos documentos está na issue de padronização.

### Regras do produto que não mudam
- O conteúdo e os valores de `config/metodologia-v1.json` e dos vetores de `docs/dominio/vetores-de-teste.md` são imutáveis: nunca os altere para fazer um teste passar. Mudança de peso ou de regra é uma v2, em arquivo novo (ADR 0004). Renomear chaves para inglês, sem mexer nos valores, é permitido só pela issue de padronização.
- Cálculo financeiro mora só em `packages/core`: puro, sem rede, banco, relógio nem framework. Datas e valores entram por parâmetro e são testados contra os vetores.
- Dinheiro em inteiros de centavos no domínio e no banco (ADR 0007). Competência mensal como `AAAA-MM`; fuso `America/Sao_Paulo`.
- Todo RN-xx tem ao menos um teste que cita o identificador da regra no nome.
- Linguagem própria: não cite nem reproduza cursos ou materiais de terceiros em código, interface ou documentação. Textos seguem `docs/produto/linguagem-e-avisos.md`.
- Dados pessoais e financeiros nunca vão para logs, mensagens de erro nem serviços externos. Única exceção (ADR 0014): o servidor MCP que o próprio usuário liga com a chave de API dele pode entregar esses dados ao cliente MCP, inclusive quando o cliente os repassa ao provedor do modelo. Logs, mensagens de erro e outros serviços externos continuam proibidos.
- Visual: siga `DESIGN.md` (minimalista, tipográfico, claro e escuro).

### Idioma do código
Vale a regra da fábrica: **código em inglês**, inclusive os nomes do domínio (o que a documentação chama de `blocoBrasil` ou `planoDoMes` passa a ter nome em inglês). Até a issue de padronização fechar, a spec de cada issue define o nome em inglês de cada termo novo e o registra no glossário (`docs/dominio/glossario.md`). Textos de interface, documentação e comentários continuam em português.

### Stack e mapa
Detalhes em `docs/arquitetura/visao-geral.md` e nas ADRs.

| Caminho | Conteúdo |
|---|---|
| `apps/web/` | Next.js (App Router), PWA, rotas de API |
| `packages/core/` | Regras RN-xx, sem efeitos colaterais |
| `packages/market-data/` | Clientes de BCB, Anbima e Yahoo, com cache |
| `config/` | Metodologias versionadas |
| `content/aprender/` | Lições (Markdown) |
| `docs/` | Produto, domínio, arquitetura, épicos, stories, QA |
| `tests/e2e/` | Playwright |

### Comandos
O jeito único de testar o projeto é o `Makefile`: `make test` (inclui os vetores de `packages/core`), `make lint` (lint e typecheck) e `make e2e` (Playwright, quando a issue tocar em tela). Os alvos delegam aos scripts do `package.json`. O `Makefile` nasce na issue da story 1.1.

Antes de concluir uma issue: `make lint` e `make test` verdes, `make e2e` quando houver tela, e a story atualizada com checklist, arquivos alterados e evidências.
