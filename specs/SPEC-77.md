# SPEC-77: adiciona as oito lições revisadas em Markdown

**Issue:** #77 · **PRD:** F10 (RF-50; item 32 do fatiamento, M6) · **Fonte do escopo:** `docs/stories/6.1.conteudo-licoes-em-markdown.story.md` · **Classe:** implementacao-simples · **Tamanho:** M
**Status:** aprovada · **Atualizada em:** 2026-11-26

## Contexto
O princípio 6 do produto e o requisito RF-50 (`docs/produto/prd.md`) preveem uma área Aprender com oito lições em Markdown que explicam os fundamentos e o porquê de cada regra da Carteira Âncora. Esta issue (#77, derivada de `docs/stories/6.1.conteudo-licoes-em-markdown.story.md`) entrega o conteúdo textual dessas oito lições em `content/aprender/`, servindo de base para a tela de lista, leitura e progresso (#78), o quiz de revisão (#80) e os links "por quê?" (#81).

## Objetivo
Os oito arquivos Markdown numerados (`01-<slug>.md` a `08-<slug>.md`) existem em `content/aprender/` com frontmatter YAML (`ordem`, `titulo`, `resumo`), conteúdo completo apenas em texto (sem figuras), tom conforme `docs/produto/linguagem-e-avisos.md` e vocabulário próprio da Carteira Âncora sem citar nem reproduzir materiais de terceiros.

## Comportamento esperado

**Estrutura e nomes dos arquivos em `content/aprender/`:**
Devem existir exatamente oito arquivos, com os seguintes nomes e títulos previstos em `docs/ux/telas-e-navegacao.md` (seção 6):

| Ordem | Arquivo | Título (`titulo`) |
|---|---|---|
| 1 | `content/aprender/01-o-desafio-do-investidor-brasileiro.md` | `O desafio do investidor brasileiro` |
| 2 | `content/aprender/02-como-testar-sem-se-enganar.md` | `Como testar sem se enganar` |
| 3 | `content/aprender/03-diversificar-so-no-brasil-nao-basta.md` | `Diversificar só no Brasil não basta` |
| 4 | `content/aprender/04-cenarios-macro-na-pratica.md` | `Cenários macro na prática` |
| 5 | `content/aprender/05-regras-de-gestao-testadas.md` | `Regras de gestão testadas` |
| 6 | `content/aprender/06-a-carteira-ancora.md` | `A Carteira Âncora` |
| 7 | `content/aprender/07-operando-a-carteira.md` | `Operando a carteira` |
| 8 | `content/aprender/08-exercicios-praticos.md` | `Exercícios práticos` |

**Frontmatter YAML de cada arquivo:**
Cada arquivo começa com um bloco delimitado por `---` contendo exatamente três chaves:
- `ordem`: número inteiro de `1` a `8`.
- `titulo`: string com o título exato da tabela acima.
- `resumo`: string em linha única (sem quebras de linha, com no máximo 140 caracteres) resumindo a lição para exibição na lista `/aprender` (#78).

**Corpo em Markdown e conteúdo:**
- Apenas texto corrido e estrutura Markdown simples (`##` para seções internas, listas, tabelas ou citações quando útil). Não incluir `# H1` no início do corpo (o título vem do frontmatter) nem figuras, imagens (`![...](...)`), blocos `mermaid` ou tags HTML (`<img>`, `<svg>`).
- Base temática: material de referência indicado pelo autor na issue #77 (`ftenorioinkluziva/kb-vault`, pasta `paridade-risco`, incluindo `mini-curso-carteira-ancora`), consolidado e alinhado aos parâmetros e regras oficiais do repositório (`config/metodologia-v1.json`, `docs/metodologia/carteira-ancora-v1.md`, `docs/dominio/regras-de-negocio.md`, `docs/dominio/glossario.md`). Em caso de divergência de números ou parâmetros, prevalece `config/metodologia-v1.json`.
- Linguagem própria e tom (`docs/produto/linguagem-e-avisos.md`):
  - Português do Brasil, frases curtas, voz ativa, conclusão antes da explicação.
  - Proibido citar, nomear ou reproduzir cursos, apostilas, planilhas, instrutores ou materiais de terceiros.
  - Usar o vocabulário próprio da Carteira Âncora: blocos **Âncora**, **Inflação**, **Brasil** e **Mundo**; regra tática **sinal dos juros**.
  - Sem urgência artificial, sem celebração e sem culpa; deixar claro o caráter de metodologia pessoal em teste, sem recomendação de investimento nem envio automático de ordens.
  - Números no formato brasileiro (`R$ 5.000`, `13,75%`, `−4,9%` com sinal de menos tipográfico `−`).

## Telas
nenhuma (Interface: não)

## Critérios de aceite
| ID | Critério | Verificação |
|---|---|---|
| CA1 | Existem exatamente 8 arquivos em `content/aprender/` com os nomes de `01-o-desafio-do-investidor-brasileiro.md` até `08-exercicios-praticos.md`. | unitário (`apps/web/src/content/lessons-content.test.ts`) |
| CA2 | Cada arquivo tem frontmatter YAML válido com `ordem` (inteiro único de `1` a `8`), `titulo` (igual ao título previsto para a ordem) e `resumo` (string não vazia em linha única com até 140 caracteres). | unitário (`apps/web/src/content/lessons-content.test.ts`) |
| CA3 | Cada arquivo tem corpo Markdown não vazio, sem `# H1` duplicado no início do corpo e sem figuras (sem `![`, `<img`, `<svg` ou blocos `mermaid`). | unitário (`apps/web/src/content/lessons-content.test.ts`) |
| CA4 | As 8 lições cobrem os temas previstos em `docs/ux/telas-e-navegacao.md` a partir da referência em `ftenorioinkluziva/kb-vault` (`paridade-risco`), respeitam `config/metodologia-v1.json` e `docs/dominio/regras-de-negocio.md`, e seguem `docs/produto/linguagem-e-avisos.md` (linguagem própria, sem referências a terceiros, blocos Âncora/Inflação/Brasil/Mundo, sinal dos juros e formatação brasileira). | manual (revisão editorial no PR) |
| CA5 | `docs/stories/6.1.conteudo-licoes-em-markdown.story.md` é atualizada com o checklist marcado, arquivos alterados e evidências de `make lint` e `make test` verdes. | manual (inspeção do diff e saída dos comandos) |

## Fora de escopo
- Lista de lições, página de leitura `/aprender/[slug]` e marcação de progresso (Story 6.2 / #78).
- Glossário pesquisável (Story 6.3 / #79).
- Quiz de revisão (Story 6.4 / #80).
- Links "por quê?" nas telas principais (Story 6.5 / #81).
- Produção de figuras, gráficos ou diagramas para as lições (definido na issue #77 que a entrega é apenas texto).

## Desenho técnico
**Arquivos e módulos:**
- `content/aprender/01-o-desafio-do-investidor-brasileiro.md` (novo)
- `content/aprender/02-como-testar-sem-se-enganar.md` (novo)
- `content/aprender/03-diversificar-so-no-brasil-nao-basta.md` (novo)
- `content/aprender/04-cenarios-macro-na-pratica.md` (novo)
- `content/aprender/05-regras-de-gestao-testadas.md` (novo)
- `content/aprender/06-a-carteira-ancora.md` (novo)
- `content/aprender/07-operando-a-carteira.md` (novo)
- `content/aprender/08-exercicios-praticos.md` (novo)
- `apps/web/src/content/lessons-content.test.ts` (novo — teste unitário de contrato dos arquivos Markdown)
- `docs/stories/6.1.conteudo-licoes-em-markdown.story.md` (atualização de estado, checklist, arquivos alterados e evidências)

**Dados:** nenhum.

**Interfaces:** contrato de arquivo em `content/aprender/NN-<slug>.md` com frontmatter YAML plano (`ordem`, `titulo`, `resumo`) e corpo Markdown em português do Brasil.

**Decisões:**
- Formato dos arquivos em `content/aprender/`: usar arquivos numerados `01-<slug>.md` a `08-<slug>.md` com frontmatter YAML (`ordem`, `titulo`, `resumo`) (recomendação da triagem) — permite que a tela `/aprender` (#78) liste as lições em ordem com título e uma linha de resumo sem precisar interpretar o corpo Markdown. Alternativa descartada: arquivos Markdown sem frontmatter extraindo o título do primeiro `# H1`, pois deixaria o resumo implícito no corpo.
- Teste de contrato em `apps/web/src/content/lessons-content.test.ts` com parser simples de frontmatter plano — valida os 8 arquivos via `make test` sem adicionar nova dependência de parsing YAML ao `package.json` antes da #78. Alternativa descartada: instalar `gray-matter` já nesta issue, desnecessário enquanto não há renderização na aplicação.

**Fontes da documentação:**
- `vitest` 5.1.0 — já configurado no repositório (`package.json` e `apps/web/package.json`); nenhuma biblioteca nova adicionada.

**ADR:** nenhum.

## Testes
- **Unitário (`make test`):** `apps/web/src/content/lessons-content.test.ts` lê `content/aprender/` a partir da raiz do repositório e verifica CA1 (exatamente os 8 arquivos esperados), CA2 (`ordem` 1–8 sem repetição, `titulo` exato e `resumo` em linha única até 140 caracteres) e CA3 (corpo não vazio, sem `# H1` inicial, sem imagens `![`, `<img`, `<svg` ou `mermaid`).
- **Lint e tipos (`make lint`):** garante formatação Prettier, ESLint e `tsc --noEmit` verdes no novo arquivo de teste.
- **Manual:** revisão de texto das 8 lições contra `docs/produto/linguagem-e-avisos.md`, `config/metodologia-v1.json` e `docs/dominio/regras-de-negocio.md` (CA4), e conferência de `docs/stories/6.1.conteudo-licoes-em-markdown.story.md` (CA5).

## Passos de produção
nenhum.

## Riscos e dúvidas
- Risco editorial de ajuste de tom ou foco em alguma lição durante a revisão do PR pelo autor.
- Cuidado redobrado ao sintetizar o material de referência em `ftenorioinkluziva/kb-vault`: nenhum trecho literal ou nome de material de terceiro pode permanecer nas lições.

## Histórico
- 2026-11-26: criação.
- 2026-11-26: aprovada.
