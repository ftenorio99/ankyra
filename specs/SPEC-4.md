# SPEC-4: adiciona a casca das telas, a navegação, o PWA e o smoke

**Issue:** #4 · **PRD:** RF-62, RNF-06, RNF-07 · **Classe:** implementacao-complexa · **Tamanho:** G
**Status:** aprovada · **Atualizada em:** 2026-11-12

## Contexto
Última issue da Fundação (EPIC-1, story 1.4). Com o monorepo (#1), o login (#2) e os componentes e tokens (#3) prontos, falta montar o app real: layout com cabeçalho e navegação, as seis telas com a estrutura final e dados de exemplo fixos, a instalação como PWA (RF-62) e o primeiro teste de ponta a ponta. O mapa de rotas está em `docs/ux/telas-e-navegacao.md`. Esta spec supõe as três issues anteriores já integradas na `main`; se algum nome de arquivo ou de função delas tiver mudado na implementação, quem implementa usa o nome real e registra o desvio.

## Objetivo
O app autenticado mostra Hoje, Carteira, Plano, Sinais, Evolução e Aprender com a navegação do protótipo e valores de exemplo rotulados, é instalável como PWA, e `make e2e` roda um smoke do Playwright (login, seis telas, tema) localmente e no CI.

## Comportamento esperado
1. **Layout.** As seis telas ficam num grupo de rotas `(app)` cujo layout traz `Header` (nome do app e competência de exemplo) e `Navigation` (Hoje, Carteira, Plano, Sinais, Aprender). `/entrar` fica fora do grupo. No celular a navegação fica na base; a partir de 768 px ela sobe para o topo e o conteúdo vira uma coluna central de até 560 px. Sem rolagem horizontal de 360 a 1440 px.
2. **Rotas.** `/`, `/carteira`, `/plano`, `/sinais`, `/evolucao` e `/aprender`. Evolução não está na navegação: abre pelo link "Evolução →" de Hoje e volta por "← Hoje". Sub-rotas (`/carteira/posicoes`, `/plano/historico`, `/aprender/[licao]`, `/perfil`) não existem ainda.
3. **Navegação.** O item da rota atual recebe `aria-current="page"` e o estilo de ativo; navegar não recarrega a página inteira nem muda o tema.
4. **Conteúdo de exemplo.** Cada tela mostra a estrutura de `docs/ux/telas-e-navegacao.md` com valores fixos, tirados da carteira de exemplo de `docs/dominio/vetores-de-teste.md` (total R$ 472.000,00; Âncora 38,1%, Inflação 20,1%, Brasil 18,4%, Mundo 23,3%). Em toda tela com valores de exemplo aparece, visível, o rótulo "valores de exemplo". Os números são constantes em `apps/web/src/example-data/`, em centavos, e nunca calculados por regra.
5. **Telas.** Hoje, Carteira, Plano e Sinais seguem as tabelas do documento de UX. Plano mostra o campo de valor e as opções como somente leitura e o botão "Concluir o mês" desabilitado. Aprender lista as oito lições previstas sem conteúdo e os links "Glossário" e "Quiz" como texto sem destino. Evolução mostra as seções em texto ("Mês 1 de 36"), sem gráfico.
6. **Estados genéricos.** `loading.tsx` do grupo `(app)` mostra a estrutura com os números como `—`. `error.tsx` mostra uma frase em linguagem comum e o botão "Tentar de novo", que chama `retry`, sem código de erro nem detalhe técnico.
7. **PWA.** `app/manifest.ts` declara nome "Âncora", `display: "standalone"`, `start_url: "/"`, cores de fundo e de tema, e ícones de 192 e 512 px (mais uma versão `maskable`). Os ícones são gerados por `ImageResponse` (uma marca tipográfica simples). `public/sw.js` é um service worker mínimo: assume o controle e não guarda nada em cache, para que dados financeiros nunca fiquem em armazenamento do navegador. Um componente cliente o registra só em produção.
8. **Smoke do Playwright.** `npm run e2e:smoke` (e `make e2e`) sobe um Postgres isolado, aplica as migrações, constrói e inicia o app e roda, no Chromium: cria o acesso no primeiro uso e entra; visita as seis telas e confere o título de cada uma e o rótulo "valores de exemplo"; confere que "Evolução →" e "← Hoje" navegam; alterna entre tema claro e escuro e confere a cor de fundo calculada; confere a ausência de rolagem horizontal em 360, 768 e 1440 px; confere o link do manifesto e o registro do service worker.
9. **CI.** O workflow roda o smoke depois de `make lint` e `make test`, instalando o Chromium do Playwright.

Casos-limite:
- Rota inexistente ou erro de renderização: `error.tsx` e a página 404 padrão do Next.js, sem vazar detalhe.
- Sem sessão, todas as seis rotas redirecionam para `/entrar` (regra da #2); `manifest`, ícones e `sw.js` ficam públicos, porque o navegador os busca antes do login.
- Em desenvolvimento o service worker não é registrado (evita cache de código antigo).
- Preferência `prefers-reduced-motion` e tema continuam valendo em todas as telas (herdado da #3).
- O gráfico da Evolução e qualquer cálculo ficam fora; a tela só mostra texto.

## Critérios de aceite
| ID | Critério | Verificação |
|---|---|---|
| CA1 | navegar pelos cinco itens marca o item ativo (`aria-current="page"`) e preserva o tema | e2e: smoke, com tema escuro ligado antes de navegar |
| CA2 | "Evolução →" em Hoje abre `/evolucao` e "← Hoje" volta | e2e: smoke |
| CA3 | o manifesto declara nome, `standalone`, `start_url`, ícones de 192 e 512 px e um ícone `maskable`, e o `<head>` aponta para ele | unitário: teste de `manifest()`; e2e: smoke confere o `<link rel="manifest">` |
| CA4 | o app é instalável e abre em tela cheia num dispositivo real | depois do merge — a instalação real exige HTTPS público, que só existe depois do deploy; o CA3 e o CA5 cobrem o que o navegador exige antes |
| CA5 | o service worker é registrado em produção e não grava nada em cache: `sw.js` não usa `caches` nem `cache.put/add/addAll` | e2e: smoke confere o registro; unitário: teste varre `sw.js` |
| CA6 | não há rolagem horizontal de 360 a 1440 px em nenhuma das seis telas | e2e: smoke em 360, 768 e 1440 px |
| CA7 | a partir de 768 px a navegação está no topo e o conteúdo ocupa uma coluna central de até 560 px | e2e: smoke mede as caixas dos elementos em 1440 px |
| CA8 | as seis telas mostram a estrutura de `docs/ux/telas-e-navegacao.md` e o rótulo "valores de exemplo" | unitário: um teste por página; e2e: smoke |
| CA9 | os números de exemplo são constantes em centavos que somam o total da carteira de exemplo, e nada em `example-data` importa `@ancora/core` ou calcula | unitário: teste confere soma, tipos inteiros e ausência de importação |
| CA10 | `loading.tsx` mostra `—` no lugar dos números e `error.tsx` mostra a frase e o botão "Tentar de novo", que chama `retry`, sem detalhe técnico | unitário: Testing Library |
| CA11 | `npm run e2e:smoke` e `make e2e` rodam o smoke completo e saem com código diferente de zero se qualquer passo falhar | manual: `make e2e` local, e uma falha induzida |
| CA12 | o CI roda o smoke e fica verde no PR | depois do merge — o resultado do CI só existe depois que o PR é aberto; a revisão confere o CI do próprio PR |
| CA13 | `manifest`, ícones e `sw.js` são públicos no `proxy`; as demais rotas continuam exigindo sessão; e o teste de hexadecimais da #3 aceita cores só em `manifest.ts` e nas rotas de ícone | unitário: testes do `proxy` e da varredura de cores |
| CA14 | o glossário traz os nomes novos em inglês e a story 1.4 está atualizada com checklist, arquivos e evidências | manual: leitura dos dois arquivos |

## Fora de escopo
- Dados reais, formulários funcionais, cálculo de qualquer regra RN-xx e conteúdo das lições.
- Gráfico da Evolução e sub-rotas (`/perfil`, `/carteira/posicoes`, `/plano/historico`, `/plano/[AAAA-MM]`, `/aprender/*`).
- Modos `critical` e `responsive` do executor de e2e (só o `smoke` entra) e verificação de acessibilidade com axe.
- Cache offline, notificações push e atualização do service worker.

## Desenho técnico
**Arquivos e módulos:**
- `apps/web/src/app/(app)/layout.tsx` e `layout.module.css`; `loading.tsx` e `error.tsx` do grupo; páginas `(app)/page.tsx`, `carteira/page.tsx`, `plano/page.tsx`, `sinais/page.tsx`, `evolucao/page.tsx`, `aprender/page.tsx` (com `*.module.css` e testes).
- `apps/web/src/example-data/` (`portfolio.ts`, `signal.ts`, `plan.ts`, `lessons.ts`, `index.ts`) e `apps/web/src/lib/format.ts` (`formatBRL(cents)`, `formatPercent(value)`, `formatCompetence("AAAA-MM")`, em pt-BR com `Intl`; só formatação na borda, ADR 0007).
- `apps/web/src/app/manifest.ts`, `apps/web/src/app/icon.tsx` (com `generateImageMetadata` para 192 e 512 px e a versão `maskable`) e `apple-icon.tsx`, `apps/web/public/sw.js`, `apps/web/src/components/ServiceWorkerRegistration/` (cliente), cabeçalhos de `/sw.js` em `next.config.ts` (tipo, `Cache-Control: no-cache, no-store, must-revalidate`).
- `apps/web/src/proxy.ts` (#2): libera `/manifest.webmanifest`, `/icon*`, `/apple-icon*` e `/sw.js`.
- `tests/e2e/`: `playwright.config.ts`, `run.mjs` (executor com o modo `smoke`), `docker-compose.yml` (Postgres isolado em porta própria, `tmpfs`), `smoke.spec.ts`, `helpers/auth.ts`.
- `package.json` (raiz): `e2e:smoke` deixa de ser marcador. `Makefile`: `make e2e` já delega a ele (#1).
- `.github/workflows/ci.yml`: passo `npx playwright install --with-deps chromium` e `make e2e`, com o Postgres do serviço do job (`E2E_DATABASE_URL`).
- `docs/dominio/glossario.md` e `docs/stories/1.4.casca-das-telas-navegacao-pwa.story.md`.

**Dados:** nenhum esquema novo. O smoke usa um banco isolado (`ancora_e2e`), criado e descartado a cada execução, e nunca o de desenvolvimento.

**Interfaces:**
- `GET /manifest.webmanifest`, `/icon/<id>`, `/apple-icon`, `/sw.js`: públicos.
- `formatBRL(cents: number): string`, `formatPercent(value: number): string`, `formatCompetence(yyyymm: string): string`.
- `tests/e2e/run.mjs smoke`: sobe o banco isolado (ou usa `E2E_DATABASE_URL` no CI), migra, faz `next build` e `next start` e roda o Playwright.

**Decisões:**
- `make e2e` roda o smoke e delega ao script `e2e:smoke` — recomendação da triagem. Alternativa descartada: só `npm run e2e:smoke`.
- Seis rotas da story, sem as sub-rotas do mapa — recomendação da triagem. Alternativa descartada: criar todas as rotas do mapa.
- Nomes em inglês no código, textos e URLs em português, termos novos no glossário — recomendação da triagem. Alternativa descartada: URLs em inglês.
- Textos das telas seguem `docs/produto/linguagem-e-avisos.md` — recomendação da triagem. Os textos de exemplo vêm das tabelas de `docs/ux/telas-e-navegacao.md`.
- Executor de e2e próprio em `tests/e2e/run.mjs`, com Compose isolado, porque o código do sistema anterior não está neste repositório e o `reaproveitamento.md` manda portar por cópia seletiva só quando houver o original à mão. Alternativa descartada: depender de um banco já em execução.
- Smoke contra build de produção (`next build` e `next start`), porque o service worker só é registrado em produção. Alternativa descartada: rodar contra `next dev`, que não exercita o registro.
- Service worker sem cache — dados financeiros não ficam em armazenamento do navegador (`CLAUDE.md`, regras de privacidade). Alternativa descartada: cache offline do shell, que fica para uma issue própria.
- Ícones por `ImageResponse` (`app/icon.tsx`), sem arquivo binário no repositório e sem dependência de imagem. Alternativa descartada: PNGs gerados por script com `sharp`.
- Troca de tema no smoke por `emulateMedia` e pelo cookie `theme` da #3, porque o controle de tema vive no Perfil (fora desta issue). Alternativa descartada: criar o Perfil agora.
- Evolução sem gráfico, só texto — o gráfico é uma visualização própria de issue futura e a story 1.3 já o excluiu. Alternativa descartada: gráfico estático de exemplo.
- Manifesto e ícones são os únicos arquivos fora de `tokens.css` com cores hexadecimais, porque o formato exige valor literal; o teste da #3 ganha essa exceção explícita.
- Versões, conferidas em 2026-11-11 no registro npm: `@playwright/test` 1.65.0; Next.js, React e Vitest seguem as da #1.

**Fontes da documentação:**
- Next.js 16.4.6 — Context7 `/vercel/next.js/v16.4.5` (versão próxima, versão não confirmada): `app/manifest.ts` e `MetadataRoute.Manifest`, cabeçalhos de `/sw.js`, ícones por `ImageResponse` e `generateImageMetadata`, `error.tsx` (prop `retry`), `loading.tsx`.
- Playwright 1.65.0 — Context7 `/microsoft/playwright` (resolvido; sem consulta de conteúdo nesta spec): versão não confirmada. Quem implementa consulta a doc local após o `npm install` para `webServer`, projetos e `emulateMedia`.
- gh 2.103.3 — nenhuma flag citada neste desenho.

**ADR:** nenhum.

## Testes
- CA3 e CA13: `manifest.test.ts` e os testes do `proxy` e da varredura de cores.
- CA5: `sw.test.ts` varre `public/sw.js`.
- CA8 a CA10: testes por página, por `example-data` e por `loading`/`error`, com Testing Library.
- CA1, CA2, CA5 a CA8 e CA11: `tests/e2e/smoke.spec.ts`.
- Comandos: `make test`, `make lint` e `make e2e`.

## Passos de produção
nenhum

## Riscos e dúvidas
- A spec depende das #1, #2 e #3: a #4 só começa depois do merge das três, e os caminhos delas podem ter mudado.
- O Chromium do Playwright baixa de um domínio de terceiros na instalação; no CI funciona, e no sandbox local pode exigir liberar o host.
- Sem HTTPS público, a instalação real do PWA (CA4) só pode ser conferida depois do deploy.
- O `ImageResponse` precisa de fonte para texto; se a marca tipográfica exigir a Schibsted Grotesk, o ícone pode usar o glifo em fonte do sistema. Quem implementa confirma o resultado nos dois tamanhos.
- Os textos das telas são de exemplo e não podem soar como recomendação de investimento (`linguagem-e-avisos.md`); a revisão confere.
- A prop `retry` do `error.tsx` vem da doc do Next.js v16.4.5; se a 16.4.6 usar outro nome, o teste do CA10 acusa.

## Histórico
- 2026-11-11: criação.
- 2026-11-12: aprovada.
