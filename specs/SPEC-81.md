# SPEC-81: adiciona os links "por quê?" das telas para as lições

**Issue:** #81 · **PRD:** F10 (item 36 do fatiamento, M6) · **Fonte do escopo:** `docs/stories/6.5.links-por-que-das-telas.story.md` · **Classe:** implementacao-simples · **Tamanho:** P
**Status:** aprovada · **Atualizada em:** 2026-11-27

## Contexto
O princípio 6 do `PRODUCT.md` diz que todo número tem um "por quê" a um toque de distância, e a tabela de perguntas do mesmo arquivo manda a pergunta "por que a regra é assim?" para Aprender. As oito lições já existem em `content/aprender/` (#77) e cada uma abre em `/aprender/<slug>` (#78, SPEC-78). Falta ligar as telas de decisão às lições: a story 6.5 pede que cada tela principal mostre um link que abre a lição que explica a regra daquela tela. Não há lição nova.

## Objetivo
Hoje, Carteira, Plano, Sinais e Evolução mostram, em todos os seus estados, um link "Por quê?" que abre a lição que explica a regra da tela.

## Comportamento esperado

**Telas e lições** (recomendações 1 e 3 da triagem):

| Tela | Rota | Lição de destino |
|---|---|---|
| Hoje | `/` | `07-operando-a-carteira` (Operando a carteira) |
| Carteira | `/carteira` | `06-a-carteira-ancora` (A Carteira Âncora) |
| Plano | `/plano` | `07-operando-a-carteira` (Operando a carteira) |
| Sinais | `/sinais` | `05-regras-de-gestao-testadas` (Regras de gestão testadas) |
| Evolução | `/evolucao` | `02-como-testar-sem-se-enganar` (Como testar sem se enganar) |

Perfil, Aprender (e suas subpáginas), `/carteira/posicoes`, `/plano/historico` e `/plano/<AAAA-MM>` não recebem link.

**O link:**
1. Um link por tela (recomendação 2), no padrão "Link de ação" do `DESIGN.md` (o componente `ActionLink`, texto em `--link` com seta).
2. Texto visível e nome acessível: `Por quê? <título da lição>`, com o título tirado do frontmatter do arquivo (ex.: `Por quê? Operando a carteira`). O título no texto diz para onde o link leva, e o nome do link fica único na tela.
3. Destino: `/aprender/<slug>`, a lição inteira, sem âncora (recomendação 5). Tocar o link abre a página da lição da SPEC-78, com a navegação normal do app (o "Voltar para Aprender" de lá continua como está).
4. Posição: é o último elemento do conteúdo da tela, num bloco próprio depois da última seção. Em Hoje, fica antes do botão de sair; em Plano, depois do link do histórico. Fica fora do simulador do Plano e da abertura de Sinais, então simular não muda nem esconde o link.
5. Estados (recomendação 4): o link aparece igual em todos os estados de cada tela, porque a lição não depende dos dados do usuário:
   - Hoje: com posições, sem posições, juros desatualizados, sinal indisponível, mês concluído.
   - Carteira: sem posições e com posições, sinal dentro, fora ou indisponível.
   - Plano: simulação, bloqueado sem posições, bloqueado com juros desatualizados, mês concluído.
   - Sinais: sinal dentro, fora, indisponível e durante a simulação de alta.
   - Evolução: antes da janela, faltando retornos (`incomplete`), sem mês fechado e com gráfico.
6. **Lição que deixou de existir:** se o slug mapeado não estiver mais em `content/aprender/` (arquivo renomeado ou removido), a tela abre normalmente, sem o link e sem erro na página. Esse caso não deve chegar à `main`: um teste unitário falha quando um slug do mapa não corresponde a um arquivo (CA1).

## Telas

### hoje
**Rota:** /

**O que aparece:**
- Tudo o que a tela já mostra, sem mudança.
- No fim do conteúdo, antes de "Sair": o link `Por quê? Operando a carteira →`.

**Ações:**
- Tocar `Por quê? Operando a carteira` → abre `/aprender/07-operando-a-carteira`.

**Estados:**
| Estado | Como chegar | Captura |
|---|---|---|
| padrao | Selic semeada (`seedSelicToday`) e duas posições pela rota `PUT /api/posicoes` (as do `today.spec.ts`) | sim |
| sem-posicoes | Selic semeada e nenhuma posição | sim |
| juros-desatualizados | sem Selic semeada | não — o link é o mesmo do `padrao`; coberto pelo unitário do CA2 |
| carregando | `loading.tsx` do grupo `(app)` | não — dura menos que a captura |

**Referência:** nenhuma

### carteira
**Rota:** /carteira

**O que aparece:**
- Tudo o que a tela já mostra, sem mudança.
- No fim do conteúdo, depois de "Posições" (e de "Fora da estratégia", quando houver): `Por quê? A Carteira Âncora →`.

**Ações:**
- Tocar o link → abre `/aprender/06-a-carteira-ancora`.

**Estados:**
| Estado | Como chegar | Captura |
|---|---|---|
| padrao | as mesmas posições do `hoje--padrao` | sim |
| vazio | nenhuma posição | sim |

**Referência:** nenhuma

### plano
**Rota:** /plano

**O que aparece:**
- Tudo o que a tela já mostra, sem mudança.
- No fim, depois do link do histórico: `Por quê? Operando a carteira →`.

**Ações:**
- Tocar o link → abre `/aprender/07-operando-a-carteira`.

**Estados:**
| Estado | Como chegar | Captura |
|---|---|---|
| padrao | Selic semeada e as posições do `hoje--padrao` (simulação com o aporte padrão) | sim |
| sem-posicoes | Selic semeada e nenhuma posição (bloqueado) | sim |
| concluido | mês fechado pelo helper `helpers/month-closes.ts` | não — o link é o mesmo; coberto pelo unitário do CA4 |

**Referência:** nenhuma

### sinais
**Rota:** /sinais

**O que aparece:**
- Tudo o que a tela já mostra, sem mudança.
- No fim, depois de "Câmbio e inflação": `Por quê? Regras de gestão testadas →`.

**Ações:**
- Tocar o link → abre `/aprender/05-regras-de-gestao-testadas`.

**Estados:**
| Estado | Como chegar | Captura |
|---|---|---|
| padrao | Selic semeada (o estado que o `signals.spec.ts` já monta) | sim |
| simulacao | depois de tocar o botão de simular a alta | não — o link fica fora da abertura e não muda; coberto pelo unitário do CA5 |

**Referência:** nenhuma

### evolucao
**Rota:** /evolucao

**O que aparece:**
- Tudo o que a tela já mostra, sem mudança.
- No fim, depois de "Combinado da v1": `Por quê? Como testar sem se enganar →`.

**Ações:**
- Tocar o link → abre `/aprender/02-como-testar-sem-se-enganar`.

**Estados:**
| Estado | Como chegar | Captura |
|---|---|---|
| padrao | a base do e2e, sem mês fechado (o estado do `evolution.spec.ts`) | sim |

**Referência:** nenhuma

## Critérios de aceite
| ID | Critério | Verificação |
|---|---|---|
| CA1 | `WHY_LESSONS` tem exatamente as chaves `today`, `portfolio`, `plan`, `signals` e `evolution`, com os slugs da tabela de "Comportamento esperado", e `findLesson(slug)` devolve uma lição para cada um; renomear um desses arquivos de `content/aprender/` faz o teste falhar. | unitário (`apps/web/src/app/(app)/why-lessons.test.ts`) |
| CA2 | `WhyLink` renderiza um link com nome `Por quê? <título>` e `href` `/aprender/<slug>`; com um slug que `findLesson` não encontra, não renderiza nada e não lança erro. | unitário (`apps/web/src/app/(app)/why-link.test.tsx`) |
| CA3 | Hoje mostra `Por quê? Operando a carteira` com `href` `/aprender/07-operando-a-carteira` com posições, sem posições, com juros desatualizados, com sinal indisponível e com o mês concluído, e o link vem antes do botão de sair. | unitário (`apps/web/src/app/(app)/page.test.tsx`) |
| CA4 | Plano mostra `Por quê? Operando a carteira` com `href` `/aprender/07-operando-a-carteira` nos estados simulação, bloqueado sem posições, bloqueado com juros desatualizados e mês concluído, depois do link do histórico. | unitário (`apps/web/src/app/(app)/plano/page.test.tsx`) |
| CA5 | Sinais mostra `Por quê? Regras de gestão testadas` com `href` `/aprender/05-regras-de-gestao-testadas` com o sinal dentro, fora e indisponível, e o link continua na tela depois de tocar a simulação da alta. | unitário (`apps/web/src/app/(app)/sinais/page.test.tsx`) |
| CA6 | Carteira mostra `Por quê? A Carteira Âncora` (`/aprender/06-a-carteira-ancora`) sem posições e com posições; Evolução mostra `Por quê? Como testar sem se enganar` (`/aprender/02-como-testar-sem-se-enganar`) antes da janela, com retornos faltando e com gráfico. | unitário (`apps/web/src/app/(app)/carteira/page.test.tsx`, `apps/web/src/app/(app)/evolucao/page.test.tsx`) |
| CA7 | Perfil, `/aprender`, `/carteira/posicoes`, `/plano/historico` e `/plano/<AAAA-MM>` não têm link com nome começando por `Por quê?`. | unitário (testes de página existentes de cada rota) |
| CA8 | Fluxo completo: com sessão, Selic semeada e posições, em cada uma das cinco telas tocar o link `Por quê? …` leva à URL `/aprender/<slug>` da tabela, com o título da lição como `h1`; nas cinco, há um e só um link com nome começando por `Por quê?`. | e2e (`tests/e2e/why-links.spec.ts`) |
| CA9 | Sem sessão, `/`, `/carteira`, `/plano`, `/sinais` e `/evolucao` redirecionam para `/entrar` e nenhum link `Por quê?` aparece; abrir direto `/aprender/07-operando-a-carteira` também redireciona para `/entrar`. | e2e (`tests/e2e/why-links.spec.ts`) |
| CA10 | As cinco telas continuam passando nas verificações de `accessibility.spec.ts` e `responsive.spec.ts`, nos dois temas, com o link novo. | e2e (`tests/e2e/accessibility.spec.ts`, `tests/e2e/responsive.spec.ts`) |
| CA11 | `make screenshots` grava em `screenshots/` os pares `celular` e `computador` de `hoje--padrao`, `hoje--sem-posicoes`, `carteira--padrao`, `carteira--vazio`, `plano--padrao`, `plano--sem-posicoes`, `sinais--padrao` e `evolucao--padrao` (16 arquivos). | e2e (`make screenshots`) |
| CA12 | `apps/web/next.config.ts` inclui `LESSON_FILES` em `outputFileTracingIncludes` para `/`, `/carteira`, `/plano`, `/sinais` e `/evolucao`. | unitário (`apps/web/src/next-config.test.ts`, novo, importa o config e confere as cinco chaves) |
| CA13 | `make lint`, `make test` e `make e2e` verdes; story 6.5 com regras, critérios, tarefas, arquivos alterados e evidências; `docs/ux/telas-e-navegacao.md` e `docs/dominio/glossario.md` atualizados. | manual (saída dos comandos e diff) |

**Casos adversariais não aplicáveis:** ID de outro usuário na URL ou na API — o link não leva id e a lição não tem dono; entrada vazia ou inválida — o fluxo não recebe dado digitado nem enviado (slug inválido na URL da lição já é o CA12 da SPEC-78); duplo envio — o fluxo só navega, não cria nem altera dados; abuso de limite — o fluxo não tem regra com limite.

## Fora de escopo
- Lições novas ou mudança no texto das lições (#77).
- Âncoras para seções dentro de uma lição.
- Links "por quê?" por seção ou por número, e links em Perfil, Aprender, posições e histórico.
- Mudança na página da lição (SPEC-78), como um "voltar para a tela de origem".

## Desenho técnico
**Arquivos e módulos:**
- `apps/web/src/app/(app)/why-lessons.ts` (novo): `type WhyScreen = "today" | "portfolio" | "plan" | "signals" | "evolution"` e `WHY_LESSONS: Record<WhyScreen, string>` com os slugs da tabela.
- `apps/web/src/app/(app)/why-link.tsx` (novo): `WhyLink({ screen }: { screen: WhyScreen })`, componente de servidor que chama `findLesson(WHY_LESSONS[screen])` (`apps/web/src/server/lessons/lesson-files.ts`) e renderiza, dentro de um `div` com `styles.footerAction` de `screen.module.css`, `<ActionLink href={"/aprender/" + slug}>Por quê? {lesson.title}</ActionLink>`; sem lição, devolve `null`.
- Telas (alteradas): `apps/web/src/app/(app)/page.tsx` (antes do `div` do `SignOutButton`), `carteira/page.tsx` (depois de `OutsideStrategyList`), `plano/page.tsx` (nas três saídas, depois do link do histórico), `sinais/page.tsx` (depois de "Câmbio e inflação"), `evolucao/page.tsx` (depois de "Combinado da v1"). `plan-simulator.tsx` e `signal-opening.tsx` não mudam.
- Testes unitários: `why-lessons.test.ts` e `why-link.test.tsx` (novos); `page.test.tsx` de Hoje, Carteira, Plano, Sinais e Evolução (alterados, um caso por estado listado no CA); testes de Perfil, Aprender, posições e histórico ganham a asserção do CA7.
- E2e: `tests/e2e/why-links.spec.ts` (novo, entra no modo `critical` de `run.mjs`), reaproveitando `helpers/auth.ts`, `helpers/selic.ts`, `helpers/rate-limit.ts` e o `PUT /api/posicoes`, e devolvendo a base vazia no `afterEach`, como `today.spec.ts`.
- Screenshots: `tests/e2e/telas/why-links.spec.ts` (novo), no mesmo modelo de `tests/e2e/telas/learn.spec.ts` (função `shot`), alimentando o alvo `make screenshots` já existente.
- `apps/web/next.config.ts` (alterado): `outputFileTracingIncludes` ganha `LESSON_FILES` para `/`, `/carteira`, `/plano`, `/sinais` e `/evolucao`, porque hoje só as rotas de `/aprender` levam os arquivos das lições ao build.
- Documentação: `docs/ux/telas-e-navegacao.md` (o link nas seções das cinco telas), `docs/dominio/glossario.md` (nomes abaixo), story 6.5.

**Dados:** nenhum. Sem tabela, migração nem rota de API.

**Interfaces:**
- `WHY_LESSONS: Record<WhyScreen, string>`.
- `WhyLink({ screen }): JSX.Element | null`.

**Nomes em inglês (glossário):** link "por quê?" → `WhyLink`; lição de cada tela → `WHY_LESSONS`; tela de decisão → `WhyScreen` (`today`, `portfolio`, `plan`, `signals`, `evolution`).

**Decisões:**
- Telas: Hoje, Carteira, Plano, Sinais e Evolução (recomendação da triagem) — a tabela de perguntas do `PRODUCT.md` trata essas cinco como as telas de decisão, e Aprender é o destino. Alternativa descartada: só as quatro da navegação principal, sem Evolução.
- Um link por tela (recomendação da triagem) — a story pede um link por tela principal. Alternativa descartada: um por seção ou por número.
- Lição de cada tela conforme a tabela de "Comportamento esperado" (recomendação da triagem) — é a lição cujo conteúdo explica a regra mostrada na tela. Alternativas descartadas: lição 6 para Hoje, Plano e Sinais; lição 3 para Carteira; lição 7 para Evolução.
- O link aparece em todos os estados (recomendação da triagem) — a lição não depende dos dados do usuário, e o princípio 6 pede o "por quê" a um toque. Alternativa descartada: só quando há número calculado.
- Destino na lição inteira, sem âncora (recomendação da triagem) — a story fala em abrir a lição, e a página da SPEC-78 já atende. Alternativa descartada: âncora para uma seção, que quebra se o título da seção mudar.
- Texto `Por quê? <título da lição>` — diz para onde o link leva e deixa o nome acessível único. Alternativa descartada: só `Por quê?`, que esconde o destino de quem usa leitor de tela.
- Posição no fim do conteúdo de cada tela — a abertura do `DESIGN.md` tem uma ação só, e um lugar fixo deixa o link igual em todos os estados, fora do simulador do Plano e da abertura de Sinais. Alternativa descartada: na abertura, ao lado da conclusão, que disputaria com a ação principal.
- Título lido do arquivo com `findLesson`, e o link some se a lição não existir — o título fica numa fonte só e a tela nunca quebra por uma lição renomeada; o teste do CA1 impede que isso chegue à `main`. Alternativa descartada: título fixo no código, que fica velho quando a lição muda.

**Fontes da documentação:**
- Nenhuma biblioteca nova nem API nova de biblioteca: o link usa o `ActionLink` existente (`apps/web/src/components/ActionLink/ActionLink.tsx`, sobre `next/link`) e o `findLesson` da SPEC-78.
- gh 2.105.0 — `gh issue comment --help`, `gh issue edit --help` (só para publicar a spec; o desenho não usa o `gh`).

**ADR:** nenhum.

## Testes
- `make test`: `why-lessons.test.ts` (CA1) confere as chaves e que cada slug existe nos arquivos; `why-link.test.tsx` (CA2) confere nome, `href` e o `null` para slug desconhecido (com `findLesson` mockado); os testes de página (CA3 a CA7) montam cada estado com os loaders mockados, como já fazem, e procuram `getByRole("link", { name: /^Por quê\?/ })`.
- `make e2e`: `why-links.spec.ts` (CA8 e CA9); `accessibility.spec.ts` e `responsive.spec.ts` já têm as cinco rotas em `PATHS` (CA10).
- `make screenshots`: `telas/why-links.spec.ts` (CA11).

## Passos de produção
nenhum

## Riscos e dúvidas
- `findLesson` lê os arquivos de `content/aprender/` no servidor: sem as cinco rotas no `outputFileTracingIncludes` (CA12), o link sumiria no deploy sem quebrar nenhum teste local.
- Os testes de página de Hoje, Plano e Sinais mockam os loaders de sessão; o `findLesson` real lê arquivos no Vitest, o que já acontece nos testes de `/aprender`.

## Histórico
- 2026-11-27: criação.
- 2026-11-27: aprovada (label `spec-aprovada`).
