# SPEC-51: adiciona os testes de ponta a ponta dos fluxos críticos e a revisão de acessibilidade

**Issue:** #51 · **PRD:** item 24 do M4 (F1, F2, F3, F4 e F5) · **Classe:** implementacao-complexa · **Tamanho:** G
**Status:** aprovada · **Atualizada em:** 2026-11-24

## Contexto
Fecha o M4 e o MVP. As telas Hoje, Carteira, Plano, Sinais e Evolução, mais Aprender, já estão no `main` (#47 a #50 fechadas). A suíte de ponta a ponta hoje tem o alvo `make e2e`, que roda um único projeto (`smoke`) com os arquivos de fluxo já escritos (`today`, `plan`, `month-close`, `signals`, além de `positions`, `portfolio` e `perfil`). Faltam: separar os modos `critical` e `responsive` de `docs/qa/estrategia-de-testes.md`, cobrir dois fluxos que ainda não têm teste, e rodar a verificação de acessibilidade (WCAG 2.1 AA, RNF-06) nas seis telas e nos dois temas. O RNF-07 (sem rolagem horizontal de 360 px ao desktop) hoje é checado só em `smoke`, com três larguras.

## Objetivo
Quando a issue termina, `make e2e` roda os três modos (`smoke`, `critical`, `responsive`) contra um único build, com os cinco fluxos críticos verdes, as seis telas sem rolagem horizontal em quatro larguras e sem violação WCAG AA axe nos dois temas.

## Comportamento esperado
- `node tests/e2e/run.mjs` aceita um ou mais modos (`smoke critical responsive`) e os roda numa única preparação: um banco `ankyra_e2e`, migrações e um `next build`. Modo desconhecido sai com código 2, como hoje. `make e2e` roda os três modos; `npm run e2e:smoke` continua existindo.
- O Playwright recebe os projetos pedidos num só `npx playwright test --project smoke --project critical --project responsive`.
- Cada arquivo de `critical` e de `responsive` monta a própria base (posições, fechamentos e Selic) e não depende da ordem dos arquivos. Os helpers existentes (`helpers/selic.ts`, `helpers/month-closes.ts`, `helpers/rate-limit.ts`) são reutilizados.

**Os cinco fluxos críticos** (`docs/qa/estrategia-de-testes.md`):

| # | Fluxo | Teste | Situação |
|---|---|---|---|
| F1 | Informar posições → plano com a carteira de exemplo (V2) → concluir → Hoje mostra "Mês concluído." | `month-close.spec.ts` (ganha o passo "Hoje mostra Mês concluído.") e `plan.spec.ts` | Falta o passo da Hoje |
| F2 | Rebalancear fora do calendário mostra o aviso | `plan.spec.ts` (aviso ao trocar o modo) | Coberto |
| F3 | Alta simulada na tela Sinais mostra o valor em reais | `signals.spec.ts` (simulação com "Iriam R$ 1.000,00 …") | Coberto; o valor do teste é o da base de exemplo do próprio teste, não o R$ 87.000 citado na estratégia |
| F4 | Bloqueio por juros desatualizados | `today.spec.ts`, novo teste | Falta: sem Selic cobrindo `fim`, a Hoje mostra "Juros desatualizados." sem ação e `/plano` mostra o mesmo bloqueio |
| F5 | Fechamento aparece no histórico | `month-close.spec.ts` | Coberto |

**Modo `responsive`:** as seis telas (`/`, `/carteira`, `/plano`, `/sinais`, `/evolucao`, `/aprender`) em 360, 390, 768 e 1280 px, sem rolagem horizontal (`scrollWidth` do documento não maior que `clientWidth`). Esse trecho sai do `smoke.spec.ts` (CA6, hoje com 360, 768 e 1440 px).

**Modo `critical`, acessibilidade:** as seis telas nos temas claro e escuro, com axe (`@axe-core/playwright`) nas tags `wcag2a`, `wcag2aa`, `wcag21a` e `wcag21aa`. Nenhuma violação é aceita: a falha lista cada regra e os seletores afetados. Também: o foco por teclado percorre a navegação principal em ordem e cada item focado tem indicador visível (anel `--ring`).

**Correção de defeito:** o que o teste achar nas seis telas é corrigido no componente ou no token que o causa. A correção não desliga regra do axe, não exclui seletor e não baixa a asserção. Achado fora dessas telas vira issue nova, com `precisa-info` ou `feat`/`fix` conforme o caso.

## Critérios de aceite
| ID | Critério | Verificação |
|---|---|---|
| CA1 | `make e2e` roda os modos `smoke`, `critical` e `responsive` numa só preparação (um `next build`). `node tests/e2e/run.mjs` com modo desconhecido sai com código 2. | e2e (`make e2e`) e execução do modo inválido |
| CA2 | F1: depois de concluir o mês, `/` mostra "Mês concluído." | e2e (`month-close.spec.ts`) |
| CA3 | F2: trocar para o modo diferente da regra mostra o aviso de calendário ou de regra. | e2e (`plan.spec.ts`, no modo `critical`) |
| CA4 | F3: a alta simulada em `/sinais` mostra o valor em reais e "É uma simulação. Nada foi gravado.". | e2e (`signals.spec.ts`, no modo `critical`) |
| CA5 | F4: sem série da Selic cobrindo `fim`, `/` mostra "Juros desatualizados." com o apoio do bloqueio e sem link de ação; `/plano` não mostra o simulador. Nome do teste cita RN-23. | e2e (`today.spec.ts`, novo teste no modo `critical`) |
| CA6 | F5: depois de concluir, o mês aparece em `/plano/historico`. | e2e (`month-close.spec.ts`) |
| CA7 | Modo `responsive`: as seis telas em 360, 390, 768 e 1280 px sem rolagem horizontal. O CA6 do `smoke.spec.ts` sai desse arquivo. | e2e (`responsive.spec.ts`) |
| CA8 | Acessibilidade: as seis telas nos temas claro e escuro sem nenhuma violação axe nas quatro tags WCAG 2.x A e AA, o que inclui `image-alt` e `role-img-alt` (textos alternativos). | e2e (`accessibility.spec.ts`) |
| CA9 | Teclado: a partir de `/`, Tab percorre os itens de "Principal" em ordem, e cada item focado tem `outline` ou `box-shadow` visível nos dois temas. | e2e (`accessibility.spec.ts`) |
| CA10 | Contraste dos tokens: texto (`--ink`, `--soft`, `--mute`, `--accent`) sobre `--bg` com razão de pelo menos 4,5:1, e `--ring` sobre `--bg` com pelo menos 3:1, nos dois temas. Nome do teste cita RNF-06. | unitário (vitest em `apps/web/src/styles/`, lendo `tokens.css`) |
| CA11 | Nenhum teste de acessibilidade desabilita regra, exclui seletor (`disableRules`, `exclude`) ou pula tela: a suíte não contém `test.skip`, `.fixme` nem `disableRules` nas specs novas. | verificação por `grep` no PR, parte da revisão |
| CA12 | Os defeitos achados em CA8 e CA9 estão corrigidos. Se a correção muda um token, o valor novo vale nos dois temas e os testes de contraste (CA10) passam. Nenhum valor da metodologia ou de vetor muda. | e2e (CA8, CA9) e unitário (CA10) |
| CA13 | Cada arquivo de `critical` e de `responsive` passa rodando sozinho (`--project critical --grep <arquivo>`) e na suíte inteira, sem depender da ordem. | e2e, duas execuções |
| CA14 | `make lint`, `make test` e `make e2e` verdes; `tsc -p tests/e2e --noEmit` inclui os arquivos novos. | CI e local |
| CA15 | `docs/stories/4.8.testes-ponta-a-ponta-e-acessibilidade.story.md` criado a partir de `_modelo.story.md`, com os critérios marcados, a lista de arquivos alterados e as evidências. | revisão |

## Fora de escopo
- Teste das fontes reais (BCB, Anbima, Yahoo) e do modo de dados manual da estratégia: são roteiros de script, fora do PR.
- Tela `/entrar`, `/perfil` com o restante de Aprender e a Evolução de #54 além do que as seis telas já mostram.
- Auditoria com leitor de tela (NVDA, VoiceOver): não tem fonte no PRD; vira issue própria se for pedida.
- Regra financeira nova, mudança em `config/metodologia-v1.json` ou em vetores.
- Competência real no cabeçalho (`layout.tsx`).

## Desenho técnico
**Arquivos e módulos:**
- `package.json` (alterado): `devDependencies` ganha `@axe-core/playwright` `^4.14.0`; `scripts.e2e` = `node tests/e2e/run.mjs smoke critical responsive`; `e2e:smoke` continua.
- `Makefile` (alterado): alvo `e2e` chama `npm run e2e`.
- `tests/e2e/run.mjs` (alterado): `MODES = ["smoke", "critical", "responsive"]`; aceita uma lista de modos, valida cada um, e passa um `--project` por modo.
- `tests/e2e/playwright.config.ts` (alterado): projetos `smoke` (`smoke`, `positions`, `portfolio`, `perfil`), `critical` (`today`, `plan`, `month-close`, `signals`, `accessibility`) e `responsive` (`responsive`); `use: Desktop Chrome` em todos; `locale: pt-BR`.
- `tests/e2e/smoke.spec.ts` (alterado): sai o passo CA6 (larguras).
- `tests/e2e/responsive.spec.ts` (novo): os seis caminhos em 360, 390, 768 e 1280 px.
- `tests/e2e/accessibility.spec.ts` (novo): axe com `AxeBuilder({ page }).withTags([...])` nas seis telas × dois temas (o tema pelo cookie `theme`, como em `smoke.spec.ts`); teste de foco por Tab em `/`.
- `tests/e2e/today.spec.ts` (alterado): novo teste F4 (sem `seedSelicToday`, a base de Selic fica vazia para o teste; `afterEach` limpa posições).
- `tests/e2e/month-close.spec.ts` (alterado): passo "Hoje mostra Mês concluído." depois da conclusão.
- `apps/web/src/styles/tokens.contrast.test.ts` (novo): lê `tokens.css`, calcula a razão de contraste WCAG para os pares do CA10 nos dois temas.
- Correções de componente ou token: só os arquivos que o axe apontar (pela lista do relatório); estimativa de 1 a 5 arquivos em `apps/web/src/components/**` ou em `apps/web/src/styles/`.
- `docs/stories/4.8.testes-ponta-a-ponta-e-acessibilidade.story.md` (novo).

**Dados:** nenhuma tabela nem migração. Os helpers existentes apagam posições (via API), fechamentos e a Selic de teste. Todos rodam só contra `ankyra_e2e`.

**Interfaces:** nenhuma API nova. Os testes usam as rotas existentes (`PUT /api/posicoes`, a tela de plano e o histórico).

**Fontes da documentação:**
- `@axe-core/playwright` 4.14.0 — Context7 `/dequelabs/axe-core-npm`, consulta a `AxeBuilder#withTags` e `AxeBuilder#analyze` com Playwright. O Context7 listou as versões v4.11.0 e v4.13.0 para esta biblioteca: a 4.14.0 está "versão não confirmada". A API usada (`new AxeBuilder({ page }).withTags(...).analyze()`) é a mesma nas versões listadas.
- `axe-core` 4.14.0 — já está no `package-lock.json` como dependência transitiva; sem mudança de versão. Consulta: Context7 `/dequelabs/axe-core` (versão v4.14.0 listada).
- `@playwright/test` ^1.65.0 — já no projeto; uso de `--project` múltiplo e `test.step` já existente nos testes. Doc local: `node_modules/@playwright/test` (não consultada nesta etapa).
- gh 2.105.0 — nenhum comando novo.

**Decisões:**
- `@axe-core/playwright` como devDependency — é a integração oficial do axe com o Playwright que a estratégia cita, e evita chamar o axe-core cru. Alternativa descartada: chamar `axe-core` direto com `page.addScriptTag`, mais código para manter sem ganho.
- Um só build para os três modos, passando vários `--project` ao Playwright — o build do Next leva a maior parte do tempo do `make e2e`, e o CI já chama `make e2e` uma vez. Alternativa descartada: um comando por modo, que refaz o banco e o build três vezes.
- Os testes existentes de fluxo (`today`, `plan`, `month-close`, `signals`) migram do projeto `smoke` para `critical`, sem reescrita. Alternativa descartada: duplicar os fluxos num arquivo novo, que duplicaria o que já é testado.
- O teste de F3 mantém o valor do próprio arquivo (R$ 1.000,00 de BOVA11), não o R$ 87.000 da estratégia: o R$ 87.000 é um valor de exemplo da tela, e a base do teste é a carteira que o teste grava. Alternativa descartada: reescrever a base para chegar a R$ 87.000, que trocaria um teste que já passa por um número arbitrário.
- Acessibilidade roda as tags `wcag2a`, `wcag2aa`, `wcag21a` e `wcag21aa` sem exceção, porque o RNF-06 é WCAG 2.1 AA. Alternativa descartada: só `wcag2aa`, que deixaria de fora regras do 2.1 e é menos que o requisito.
- O contraste dos tokens tem teste unitário (vitest, sem navegador), além do axe — o axe só mede o que a página usa, e o token é a fonte. Alternativa descartada: calcular o contraste só no e2e, que não cobre tokens sem uso em tela.

**ADR:** nenhum (dependência de teste, sem decisão de arquitetura).

## Testes
- Unitário: `apps/web/src/styles/tokens.contrast.test.ts` (CA10). Comando: `make test`.
- Ponta a ponta: `critical` (CA2 a CA6, CA8, CA9, CA12, CA13), `responsive` (CA7), `smoke` sem o CA6 (CA1 de `run.mjs`). Comando: `make e2e`.
- Modo inválido: `node tests/e2e/run.mjs responsive-x` sai com código 2 (CA1).
- Ordem: `make e2e` duas vezes seguidas e `npx playwright test --project critical` sozinho (CA13).
- Lint e tipos: `make lint` (inclui `tsc -p tests/e2e --noEmit`) (CA14).

## Passos de produção
nenhum

## Riscos e dúvidas
- **Ordem entre projetos:** com projetos separados e `workers: 1`, o estado deixado por um arquivo pode afetar o próximo. Mitigação: cada arquivo limpa a própria base (CA13). Se mesmo assim algum teste depender de outro, o achado vai para a issue, não para um `test.describe.serial` maior.
- **Defeitos de acessibilidade em componentes compartilhados** (botões, barra de alocação, navegação): a correção muda seis telas de uma vez. O revisor deve conferir as capturas do `make e2e` nos dois temas antes do merge.
- **Duração:** `make e2e` com três modos pode passar de 10 minutos no CI. Se passar, a divisão entre PR e merge fica para uma issue de otimização, não para esta.
- **Dependência de `@axe-core/playwright`:** a versão 4.14.0 precisa estar instalada com `npm ci` no CI; o lockfile será atualizado no mesmo PR.

## Histórico
- 2026-11-24: criação.
- 2026-11-24: aprovada.
