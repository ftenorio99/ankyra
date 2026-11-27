# SPEC-80: adiciona o quiz de revisão

**Issue:** #80 · **PRD:** F10 (RF-52; item 35 do fatiamento, M6) · **Fonte do escopo:** `docs/stories/6.4.quiz-de-revisao.story.md` · **Classe:** implementacao-simples · **Tamanho:** M
**Status:** aprovada · **Atualizada em:** 2026-11-26

## Contexto
O RF-52 (`docs/produto/prd.md`, Aprender) pede um quiz curto de revisão sobre as lições lidas. A #77 pôs as oito lições em `content/aprender/`, e a #78 (SPEC-78) cria a marcação de "lida" no banco (`lesson_reads`) e a tela `/aprender` com o progresso. A tela `/aprender` mostra "Quiz" sem link até esta issue. As decisões de triagem (comentário de 2026-11-26) fixam: o quiz usa a story 6.4 como escopo, só usa lições marcadas como lidas, mostra 3 perguntas por rodada e mostra a resposta certa e a explicação logo depois de cada pergunta.

## Objetivo
O usuário abre `/aprender/quiz`, responde uma rodada de 3 perguntas sobre as lições que marcou como lidas, vê na hora se acertou e qual é a resposta certa com a explicação, e começa outra rodada quando quiser.

## Comportamento esperado

**Banco de perguntas:** o arquivo `content/aprender/quiz.json` tem as perguntas. Cada pergunta diz a lição a que pertence (o slug do arquivo, sem `.md`), o enunciado, de 3 a 4 opções de texto, o índice da opção certa e a explicação. Há ao menos 3 perguntas por lição, em todas as 8 lições. O banco é validado com zod na leitura: arquivo inválido quebra o build dos testes, não a tela do usuário.

**Pool da rodada:** são as perguntas das lições que o usuário marcou como lidas, na ordem do banco. Lição não lida não entra. Uma marca de leitura de slug que não existe em `content/aprender/` é ignorada.

**Rodada:**
1. A rodada sorteia 3 perguntas distintas do pool. Com menos de 3 no pool, a rodada tem todas as que houver. Com pool vazio, a tela mostra o estado `sem-licoes`.
2. A tela mostra "Pergunta N de 3", o enunciado e as opções como botões em grupo de escolha única.
3. Ao escolher uma opção, as opções ficam desabilitadas e aparece o feedback, na hora: `Correta.` ou `Incorreta. A resposta certa é: <texto da opção certa>.`, seguido da explicação. A opção escolhida fica marcada.
4. Depois do feedback, o botão `Próxima pergunta` avança. Na terceira, o botão é `Ver resultado`.
5. O resultado mostra `<N> de 3 respostas certas.` (ou `de <total da rodada>`, quando o pool deu menos de 3), o botão `Nova rodada` e o link `Voltar para Aprender`.
6. `Nova rodada` sorteia de novo e zera o contador. A contagem e a rodada vivem só na tela: sair da página ou recarregar começa uma rodada nova.

**Bordas:**
- Nenhuma lição lida: a tela mostra `Marque uma lição como lida para ver as perguntas.` com o link `Voltar para Aprender`, e nenhum botão de resposta.
- Uma lição lida: a rodada sorteia de só as perguntas dessa lição. Se ela tiver 3 ou mais, a rodada tem 3.
- Todas as lições lidas: o pool é o banco inteiro (no mínimo 24 perguntas).
- O quiz não grava nada. Pontuação, histórico e estatísticas ficam fora desta issue (story 6.4).
- O feedback não usa celebração nem culpa (`docs/produto/linguagem-e-avisos.md`): o texto é o da lista acima.

**Acesso:** a página exige sessão. Sem sessão, redireciona para `/entrar`.

**Textos das perguntas e explicações:** são escritos a partir do texto das próprias lições, em linguagem própria, sem citar nem reproduzir material de terceiros. Quem revisa é o usuário, no PR.

## Telas

### quiz
**Rota:** /aprender/quiz

**O que aparece:**
- Título "Quiz de revisão" e o contador "Pergunta N de 3" (ou "Pergunta N de <total>" na rodada menor).
- O enunciado e as opções como botões.
- Depois da escolha: o rótulo `Correta.` ou `Incorreta. A resposta certa é: <opção>.`, a explicação e o botão `Próxima pergunta` (ou `Ver resultado`).
- No resultado: `<N> de <total> respostas certas.`, o botão `Nova rodada` e o link `Voltar para Aprender`.
- Sem lição lida: a frase de orientação e o link `Voltar para Aprender`.

**Ações:**
- Escolher uma opção → mostra o feedback e a explicação; as opções ficam desabilitadas.
- `Próxima pergunta` → próxima pergunta da rodada.
- `Ver resultado` → tela de resultado.
- `Nova rodada` → sorteia uma rodada nova, com contador zerado.
- `Voltar para Aprender` → `/aprender`.

**Estados:**
| Estado | Como chegar | Captura |
|---|---|---|
| padrao | lições 1 e 2 marcadas como lidas pelo helper do e2e; a primeira pergunta da rodada, sem resposta | sim |
| resposta | o mesmo, com a primeira pergunta respondida (feedback e explicação visíveis) | sim |
| resultado | o mesmo, com as 3 perguntas respondidas (`N de 3 respostas certas.`) | sim |
| sem-licoes | nenhuma marca de leitura no banco | sim |
| carregando | enquanto o quiz sorteia a rodada depois da montagem da página | não — dura menos que a captura |

**Referência:** nenhuma

## Critérios de aceite
| ID | Critério | Verificação |
|---|---|---|
| CA1 | `content/aprender/quiz.json` passa na validação: cada pergunta tem `id` único (`<slug>-<nn>`), `lesson` que existe em `listLessons()`, de 3 a 4 opções de texto não vazio e distintas, `answer` igual a um índice válido e `explanation` não vazia; cada uma das 8 lições tem ao menos 3 perguntas. | unitário (`apps/web/src/server/quiz/bank.test.ts`) |
| CA2 | `questionsForLessons(bank, slugs)` devolve só as perguntas das lições cujos slugs estão em `slugs`; slug sem perguntas não gera erro; slug desconhecido é ignorado. | unitário (`apps/web/src/server/quiz/bank.test.ts`) |
| CA3 | `pickRound(pool, random)` devolve no máximo 3 perguntas distintas (por `id`) e, com pool menor que 3, todas; com pool vazio, devolve `[]`; não altera o array recebido; com o mesmo `random`, devolve a mesma rodada. | unitário (`apps/web/src/app/(app)/aprender/quiz/round.test.ts`) |
| CA4 | Escolher a opção certa mostra `Correta.`; escolher outra mostra `Incorreta. A resposta certa é: <texto da certa>.`; nos dois casos mostra a explicação, desabilita as opções e mostra `Próxima pergunta`, ou `Ver resultado` na terceira. | unitário (`apps/web/src/app/(app)/aprender/quiz/quiz-round.test.tsx`) |
| CA5 | Respondidas as 3 perguntas, a tela mostra `<N> de 3 respostas certas.` com N igual ao número de acertos, `Nova rodada` e `Voltar para Aprender`; com pool de 2 perguntas, o total no texto é 2. | unitário (`apps/web/src/app/(app)/aprender/quiz/quiz-round.test.tsx`) |
| CA6 | `Nova rodada` zera o contador e volta à primeira pergunta de uma rodada sorteada de novo. | unitário (`apps/web/src/app/(app)/aprender/quiz/quiz-round.test.tsx`) |
| CA7 | O pool da página é só o das lições lidas: com as lições 1 e 2 marcadas no banco, `loadSessionLessons` é chamada uma vez e o pool tem só perguntas de `01-…` e `02-…`; com nenhuma marcada, a página renderiza `sem-licoes` e nenhuma pergunta. | unitário (`apps/web/src/app/(app)/aprender/quiz/page.test.tsx`) |
| CA8 | `/aprender` mostra "Quiz" como link para `/aprender/quiz`, e "Glossário" continua como está. | unitário (`apps/web/src/app/(app)/aprender/page.test.tsx`) |
| CA9 | Feedback anunciado: o texto de `Correta.` ou `Incorreta…` fica numa região com `aria-live="polite"`. | unitário (`apps/web/src/app/(app)/aprender/quiz/quiz-round.test.tsx`) |
| CA10 | Fluxo completo: com as lições 1 e 2 marcadas, `/aprender/quiz` mostra a pergunta 1 de 3; responder às três mostra `Ver resultado` e depois `N de 3 respostas certas.` com N entre 0 e 3; `Nova rodada` volta à pergunta 1. | e2e (`tests/e2e/quiz.spec.ts`) |
| CA11 | Sem nenhuma lição lida, `/aprender/quiz` mostra `Marque uma lição como lida para ver as perguntas.`, nenhum botão de opção, e o link leva a `/aprender`. | e2e (`tests/e2e/quiz.spec.ts`) |
| CA12 | Sem sessão, `/aprender/quiz` redireciona para `/entrar`, e a página não mostra nenhuma pergunta. | e2e (`tests/e2e/quiz.spec.ts`) |
| CA13 | Entrada inválida: `/aprender/quiz?rodada=<script>alert(1)</script>` carrega a página normal sem executar script, e nada muda no banco (o quiz não grava nada). | e2e (`tests/e2e/quiz.spec.ts`) |
| CA14 | `/aprender/quiz` passa nas verificações de acessibilidade e de largura de `accessibility.spec.ts` e `responsive.spec.ts`, nos dois temas. | e2e (`tests/e2e/accessibility.spec.ts`, `tests/e2e/responsive.spec.ts`) |
| CA15 | `make screenshots` grava em `screenshots/` os pares `celular` e `computador` de `quiz--padrao`, `quiz--resposta`, `quiz--resultado` e `quiz--sem-licoes` (8 arquivos). | e2e (`make screenshots`) |
| CA16 | As perguntas e as explicações seguem `docs/produto/linguagem-e-avisos.md` (sem celebração, sem culpa, sem citar material de terceiros) e foram revisadas pelo usuário no PR. | manual (revisão do PR; o agente não tem como aprovar o conteúdo) |
| CA17 | `make lint`, `make test` e `make e2e` verdes; a story 6.4 tem critérios, tarefas, arquivos alterados e evidências preenchidos; `docs/dominio/glossario.md` ganha os termos de "Nomes em inglês" desta spec. | manual (saída dos comandos e diff) |

**Casos adversariais não aplicáveis:** ID de outro usuário na URL ou na API — a página não recebe id, e o pool vem só da sessão; a tela não lê nem grava nada por id. Entrada vazia ou inválida — a tela não tem campo de texto e a resposta é uma opção escolhida de uma lista que o servidor montou; o parâmetro da URL do CA13 é ignorado e não é usado. Duplo envio — o quiz não envia nada ao servidor; o clique numa opção trava as opções na própria tela. Abuso de limite — não há regra de tamanho, quantidade ou frequência além das 3 perguntas por rodada.

## Fora de escopo
- Pontuação que persiste entre aparelhos e sessões, histórico de rodadas e estatísticas de desempenho (story 6.4).
- Repetição espaçada, escolha de lição específica para o quiz e modo de estudo com dica antes da resposta.
- Glossário (#79) e links "por quê?" das telas (#81).
- Conteúdo das lições (#77), que já está em `content/aprender/`.
- Quiz sobre lições não lidas.

## Desenho técnico
**Arquivos e módulos:**
- `content/aprender/quiz.json` (novo): o banco de perguntas, com 3 a 4 perguntas por lição das 8 lições.
- `apps/web/src/server/quiz/bank.ts` (novo): schema zod do banco, `loadQuizBank()` (lê e valida o JSON uma vez por processo, como `lesson-files.ts`) e `questionsForLessons(bank, slugs)`.
- `apps/web/src/server/quiz/bank.test.ts` (novo): CA1 e CA2.
- `apps/web/src/app/(app)/aprender/quiz/round.ts` (novo): `pickRound(pool, random)`, função pura. `random` é uma função `() => number` injetada; no navegador é `Math.random`.
- `apps/web/src/app/(app)/aprender/quiz/round.test.ts` (novo): CA3.
- `apps/web/src/app/(app)/aprender/quiz/page.tsx` (novo): servidor. Chama `loadSessionLessons()` (da SPEC-78, `apps/web/src/server/lessons/session-lessons.ts`), monta o pool com `questionsForLessons`, e passa para o componente. Sem lição lida, renderiza o estado `sem-licoes`.
- `apps/web/src/app/(app)/aprender/quiz/page.test.tsx` (novo): CA7.
- `apps/web/src/app/(app)/aprender/quiz/quiz-round.tsx` (novo, `"use client"`): mostra a rodada. Sorteia a rodada depois de montar (no `useEffect`), para não haver diferença entre servidor e navegador. Guarda em estado a pergunta atual, a resposta escolhida e os acertos. A região de feedback tem `aria-live="polite"`.
- `apps/web/src/app/(app)/aprender/quiz/quiz-round.test.tsx` (novo): CA4 a CA6 e CA9.
- `apps/web/src/app/(app)/aprender/page.tsx` (alterado): "Quiz" vira link para `/aprender/quiz`. A alteração fica em cima da SPEC-78, que muda o mesmo arquivo; quem entrar depois resolve o conflito.
- `apps/web/src/app/(app)/aprender/page.test.tsx` (alterado): CA8.
- `tests/e2e/quiz.spec.ts` (novo): CA10 a CA13. Marca as lições 1 e 2 pelo helper `tests/e2e/helpers/lesson-reads.ts`, criado na SPEC-78.
- `tests/e2e/telas/quiz.spec.ts` (novo): os quatro estados de CA15, no modo `telas` da SPEC-78.
- `tests/e2e/accessibility.spec.ts` e `tests/e2e/responsive.spec.ts` (alterados): `/aprender/quiz` entra em `PATHS`.
- `docs/stories/6.4.quiz-de-revisao.story.md` (preenchida ao concluir) e `docs/dominio/glossario.md` (termos abaixo).

**Dados:** nenhuma tabela nova e nenhuma migração. O quiz lê `lesson_reads` pelo que a SPEC-78 já cria; não grava nada.

**Interfaces:**
- `type QuizQuestion = { id: string; lesson: string; question: string; options: string[]; answer: number; explanation: string }`.
- `loadQuizBank(): { questions: QuizQuestion[] }`.
- `questionsForLessons(bank, slugs: Iterable<string>): QuizQuestion[]`.
- `pickRound(pool: readonly QuizQuestion[], random: () => number, size = 3): QuizQuestion[]`: embaralha uma cópia do pool (Fisher-Yates com `random`) e corta em `size`.
- `QuizRound` (props: `questions: QuizQuestion[]`, `lessonTitles: Record<string, string>`): o componente cliente. Para cada pergunta, usa o título da lição só no cabeçalho, se precisar.
- Rotas: `GET /aprender/quiz` (página). Não há API nova.

**Nomes em inglês (glossário):** quiz de revisão → `quiz` (`QuizRound`, `quiz-round.tsx`); pergunta → `question`; banco de perguntas → `quiz bank` (`quiz.json`, `loadQuizBank`); rodada → `round` (`pickRound`); resposta certa → `answer`; explicação → `explanation`; acertos → `correctCount`; nova rodada → `newRound`.

**Decisões:**
- Banco de perguntas em `content/aprender/quiz.json`, separado das lições. Alternativa descartada: perguntas dentro de cada arquivo `.md`, que mistura formato de lição com dado de quiz e complica a validação.
- Sorteio no navegador, depois de montar, com `Math.random` injetado. Alternativa descartada: sortear no servidor a cada carregamento, que pede uma segunda ida ao servidor para cada "Nova rodada" sem ganho nenhum.
- Pool só de lições lidas, decidido no servidor. Alternativa descartada: mandar o banco inteiro para o navegador e filtrar lá, que mostraria perguntas de lições não lidas no código da página.
- Feedback imediato (decisão da triagem, rodada 2).
- Sem gravação de acertos. Alternativa descartada: guardar a pontuação no banco, que a story 6.4 deixa fora de escopo.
- Quiz fica numa rota fixa `/aprender/quiz`, que o Next.js resolve antes de `/aprender/[licao]`. Nenhuma lição pode ter o slug `quiz`; o teste de `lesson-files` da SPEC-78 cobre a lista de slugs.

**Fontes da documentação:**
- next 16 (`apps/web/package.json`) — não verificada nesta etapa: a rota fixa `/aprender/quiz` ao lado da dinâmica `/aprender/[licao]` segue o comportamento padrão do App Router. Confirmar na implementação com a doc local `node_modules/next/dist/docs/`, se houver.
- zod — não verificada nesta etapa: uso de `z.object`, `z.array` e `.parse` já presente em `apps/web/src/server/contracts/`.
- gh 2.105.0 — `gh issue view --help`, `gh issue edit --help`.

**ADR:** nenhum (decisão local, sem efeito fora desta issue).

## Testes
- Unitários (`make test`): CA1 a CA9. O banco é validado no teste, então um erro de conteúdo quebra `make test`.
- Ponta a ponta (`make e2e`): CA10 a CA14, com o helper de leitura da SPEC-78.
- Telas (`make screenshots`): CA15.
- Lint e typecheck (`make lint`): CA17.
- Conteúdo: CA16, revisão humana no PR.

## Passos de produção
nenhum

## Riscos e dúvidas
- **Dependência da SPEC-78.** O quiz usa `loadSessionLessons`, `lesson_reads` e o helper de e2e da #78, que ainda não foram mergeados. A implementação só começa depois que a SPEC-78 estiver no `main`. Quem roda `/fabrica:implementar` antes disso vai achar os arquivos faltando: a etapa deve parar e dizer isso, não criar uma cópia.
- **Conteúdo escrito pelo agente.** As 24 a 32 perguntas são escritas pelo agente a partir das lições. Um erro de fato ou um trecho que copia material de terceiros passa se a revisão do PR não ler com atenção. Por isso o CA16 é humano e fica no PR.
- **Conflito em `aprender/page.tsx`.** A #78, esta issue e a #79 mexem no mesmo arquivo. A ordem de merge deve ser #78, #79, #80, e a #80 resolve o conflito.
- **Rota com nome de lição.** Se um dia a lição ganhar o slug `quiz`, a rota fixa esconde a lição. O teste de lista de slugs da SPEC-78 pega isso.

## Histórico
- 2026-11-26: criação.
- 2026-11-26: aprovada.
