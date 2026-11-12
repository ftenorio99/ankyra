# SPEC-3: adiciona tokens, tema claro e escuro e componentes-base

**Issue:** #3 · **PRD:** RF-61, RNF-06, RNF-07 · **Classe:** implementacao-simples · **Tamanho:** G
**Status:** aprovada · **Atualizada em:** 2026-11-12

## Contexto
Terceira issue da Fundação (EPIC-1, story 1.3). A direção visual está em `DESIGN.md` (minimalista, tipográfica, claro e escuro) e o ADR 0006 manda implementá-la com CSS Modules e variáveis CSS, sem biblioteca de componentes. A #4 monta as telas em cima destes componentes. Depende só da #1 (monorepo, Vitest, ESLint, CI).

## Objetivo
`apps/web` passa a ter os nove tokens de cor nos temas claro e escuro, a fonte Schibsted Grotesk servida pelo próprio app, os 13 componentes-base testados e a página de desenvolvimento `/_design` que os mostra nos dois temas, com o tema trocando sem piscar.

## Comportamento esperado
1. `tokens.css` define os nove tokens (`--bg`, `--ink`, `--soft`, `--mute`, `--faint`, `--dim`, `--line`, `--line2`, `--link`) com os valores de `DESIGN.md`, no tema claro (padrão) e no escuro.
2. **Tema.** Sem escolha manual, o app segue o sistema (`prefers-color-scheme`). A escolha manual vale por cookie `theme` (`light` ou `dark`; um ano; `path=/`; `SameSite=Lax`). O layout raiz lê o cookie no servidor e escreve `data-theme` em `<html>` na própria resposta, então o primeiro quadro já sai no tema certo, sem script que troque depois. Cookie ausente ou com valor desconhecido: segue o sistema.
3. **Escolha de "Sistema".** Apaga o cookie e volta a seguir o sistema.
4. **Componentes** (nomes em inglês, textos em português): `Header`, `Navigation`, `Section`, `Conclusion`, `BigNumber`, `AllocationBar`, `ListRow`, `ExpandableBlock`, `Selector`, `ValueField`, `PrimaryButton`, `SecondaryButton`, `ActionLink`. Cada um em `apps/web/src/components/<Nome>/` com `<Nome>.tsx`, `<Nome>.module.css` e `<Nome>.test.tsx`.
5. **Elementos nativos.** `PrimaryButton` e `SecondaryButton` são `<button>`; `ActionLink` é `<a>`; `Selector` é um grupo de `<input type="radio">` com `<label>`; `ValueField` é `<input>` com `<label>`; `ExpandableBlock` é um `<button aria-expanded aria-controls>` com o conteúdo numa região; `Navigation` é `<nav>` com `<a>` e `aria-current="page"` no item ativo. Foco visível: contorno de 2 px `--link`, deslocado 2 px.
6. **`AllocationBar`** recebe `label`, `current` e `target` (percentuais) e expõe `role="img"` com texto alternativo "{label}: atual {current}%, alvo {target}%", com números em formato brasileiro. Escala fixa de 0 a 50% (`DESIGN.md`); valor acima de 50% é limitado a 100% da barra e o texto alternativo mostra o valor real.
7. **`/_design`.** Página só de desenvolvimento, em `apps/web/src/app/%5Fdesign/page.tsx`, que mostra todos os componentes e um controle de tema (Sistema, Claro, Escuro). Em produção responde `404`.
8. **Fonte.** Schibsted Grotesk (400, 500, 600 e 700, subconjunto latino) vem do pacote npm e é servida pelo próprio app; nenhuma requisição a domínio de terceiros. Reserva: `system-ui`. `font-variant-numeric: tabular-nums` nos números.
9. **Movimento.** Transições de até 150 ms em `ExpandableBlock` e `Selector`; com `prefers-reduced-motion: reduce`, nenhuma transição ou animação.
10. **Documento de design.** `docs/design.md` é a versão organizada de `DESIGN.md`, com os mesmos valores dos tokens, e já vem com esta spec.

Casos-limite:
- `--faint` só aparece em texto de 24 px ou mais (contraste 3,23:1 no claro). Texto menor com `--faint` é erro do teste de CA4.
- `--dim` não carrega texto nem informação sozinha (contraste 1,9:1 e 2,3:1); a barra de alocação traz o equivalente em texto.
- `ExpandableBlock` sem `aria-controls` válido ou sem rótulo: o teste falha.
- `AllocationBar` com `target` fora de 0 a 100 ou `current` negativo: lança erro de desenvolvimento (`RangeError`) em vez de desenhar uma barra enganosa.
- Valor de cookie `theme` com qualquer outro valor: ignorado, sem erro.

## Critérios de aceite
| ID | Critério | Verificação |
|---|---|---|
| CA1 | `tokens.css` define os nove tokens nos dois temas, e cada valor é igual ao da tabela de tokens do `DESIGN.md` | unitário: o teste lê `tokens.css` e a tabela do `DESIGN.md` e compara token a token |
| CA2 | os 13 componentes existem, são exportados por `src/components/index.ts` e cada um tem teste de renderização | unitário: Vitest com Testing Library |
| CA3 | `/_design` mostra os 13 componentes nos dois temas e responde `404` com `NODE_ENV=production` | unitário: teste da página (404 em produção); manual: abrir `/_design` com `make` no modo de desenvolvimento e olhar os dois temas |
| CA4 | todo par texto/fundo usado atinge 4,5:1 (3:1 para texto de 24 px ou mais), nos dois temas | unitário: o teste calcula o contraste WCAG a partir de `tokens.css` para a lista de pares usados e lê os `font-size` dos módulos CSS |
| CA5 | `AllocationBar` expõe o texto alternativo com atual e alvo e lança `RangeError` com valores fora do intervalo | unitário |
| CA6 | nenhum CSS dos componentes usa `box-shadow`, `text-shadow`, `gradient` ou `border-radius` diferente de 10 px (só em botões) | unitário: o teste varre `src/components/**/*.css` |
| CA7 | `ExpandableBlock` abre e fecha com Enter e Espaço, e `Selector` troca de opção com as setas, mantendo o foco visível | unitário: Testing Library com `user-event` |
| CA8 | nenhum valor hexadecimal de cor aparece fora de `tokens.css` (em CSS, TSX ou TS de `apps/web/src`) | unitário: o teste varre os arquivos |
| CA9 | com o cookie `theme=dark` a resposta do layout já traz `data-theme="dark"` em `<html>`; sem cookie ou com valor inválido não traz atributo; o CSS resolve o tema do sistema por `prefers-color-scheme` | unitário: teste do layout com `cookies()` simulado; teste que lê `tokens.css` e confere a regra `@media (prefers-color-scheme: dark)` com `:not([data-theme="light"])` |
| CA10 | a fonte é servida pelo app: o CSS não contém URL `http(s)://` de terceiros e o app importa os arquivos do pacote da fonte | unitário: varredura de `apps/web/src` por `http://` e `https://` em CSS |
| CA11 | `prefers-reduced-motion: reduce` zera transições e animações | unitário: o teste confere a regra em `base.css`; manual: ligar a preferência no sistema |
| CA12 | `docs/design.md` existe, sem marcadores `<...>`, e os tokens do cabeçalho batem com `tokens.css` | unitário: o teste lê o cabeçalho YAML e compara |
| CA13 | o CI continua verde com os testes novos | depois do merge — o resultado do CI só existe depois que o PR é aberto; a revisão confere o CI do próprio PR |
| CA14 | o glossário traz os nomes em inglês dos componentes | manual: leitura de `docs/dominio/glossario.md` |

## Fora de escopo
- Telas com dados e o gráfico da Evolução (#4 e depois).
- Gravar a escolha de tema em `preferences.theme`: fica para a tela de Perfil; esta issue usa só o cookie.
- Texto da interface fora dos exemplos da `/_design`, e o rótulo "valores de exemplo" (#4).
- Ícones e manifesto do PWA (#4).

## Desenho técnico
**Arquivos e módulos:**
- `apps/web/src/styles/tokens.css` (nove tokens, `color-scheme` por tema, regras de tema), `apps/web/src/styles/base.css` (reset mínimo, tipografia, `tabular-nums`, foco, `prefers-reduced-motion`).
- `apps/web/src/app/layout.tsx` (lê o cookie, define `data-theme`, importa os CSS e a fonte) e `apps/web/src/lib/theme.ts` (leitura e validação do valor do cookie, função pura).
- `apps/web/src/components/<Nome>/…` para os 13 componentes e `apps/web/src/components/index.ts`.
- `apps/web/src/components/ThemeControl/` (cliente: grava o cookie e atualiza `data-theme` na hora), usado só na `/_design` e depois no Perfil.
- `apps/web/src/app/%5Fdesign/page.tsx` e `apps/web/src/app/%5Fdesign/page.test.tsx`.
- Testes de política em `apps/web/test/`: `tokens.test.ts` (CA1, CA4, CA9), `css-rules.test.ts` (CA6, CA8, CA10, CA11), `design-doc.test.ts` (CA12).
- `apps/web/vitest.config.ts` (ambiente `jsdom`, plugin React, `css.modules`), `docs/dominio/glossario.md`, `docs/design.md`, `docs/stories/1.3.tokens-tema-e-componentes-base.story.md`.

**Dados:** nenhum.

**Interfaces:**
- `parseTheme(value: string | undefined): "light" | "dark" | undefined` em `src/lib/theme.ts`.
- Props principais: `Header({ appName, period })`; `Navigation({ items: {href, label}[], activeHref })`; `Section({ label, children })`; `Conclusion({ lead, rest? })`; `BigNumber({ value, caption? })`; `AllocationBar({ label, current, target })`; `ListRow({ label, value })`; `ExpandableBlock({ title, summary?, children, defaultOpen? })`; `Selector({ legend, name, options, value, onChange })`; `ValueField({ label, value, onChange, prefix? })`; `PrimaryButton`, `SecondaryButton` (props de `<button>`); `ActionLink({ href, children })`.

**Decisões:**
- Persistência do tema nesta issue só por cookie; `preferences.theme` fica para o Perfil — recomendação da triagem. Alternativa descartada: tornar a #3 dependente da #2.
- Nomes dos componentes em inglês, registrados no glossário — recomendação da triagem. Alternativa descartada: nomes em português como na story.
- `/_design` só em desenvolvimento, `404` em produção — recomendação da triagem. Alternativa descartada: protegê-la só por login.
- Pasta `%5Fdesign`, porque o Next.js trata `_pasta` como privada e fora do roteamento; o prefixo `%5F` gera o segmento de URL com sublinhado — doc do Next.js v16.4.5.
- `docs/design.md` criado nesta spec a partir do template da fábrica, com os valores de `DESIGN.md`; o `DESIGN.md` da raiz continua como referência detalhada — recomendação da triagem, que deixou a escolha para a spec. Alternativa descartada: usar só o `DESIGN.md`, que a fábrica não lê na aprovação visual.
- Fonte pelo pacote `@fontsource/schibsted-grotesk`, importando os CSS dos pesos 400, 500, 600 e 700 do subconjunto latino, em vez de `next/font/google`: o `next/font/google` baixa a fonte do Google no build e exige acesso de rede a terceiros; o pacote vem do registro npm. Alternativa descartada: `next/font/google`.
- Tema no servidor (atributo `data-theme` vindo do cookie) em vez de script de bloqueio no `<head>`: sem script, sem risco de CSP e sem piscar. Custo: o layout fica dinâmico, e isso já vale com o login da #2. Alternativa descartada: script inline que lê o cookie antes do primeiro quadro.
- Testes de política (tokens, contraste, hexadecimais, sombras) como testes Vitest que leem os arquivos, sem ferramenta nova de lint de CSS. Alternativa descartada: Stylelint, uma dependência a mais para regras que cabem em testes.
- Versões, conferidas em 2026-11-11 no registro npm: `@fontsource/schibsted-grotesk` 5.3.0, `@testing-library/react` 16.3.3, `@testing-library/user-event` 14.6.9, `@testing-library/jest-dom` 7.0.1, `jsdom` 31.0.0, `@vitejs/plugin-react` 6.3.0; Next.js, React e Vitest seguem as versões da #1.
- Contraste conferido na spec com a fórmula WCAG sobre `DESIGN.md`: todos os pares de texto passam; `--faint` fica em 3,23:1 e 4,94:1, só para texto de 24 px ou mais; `--dim` (1,91:1 e 2,32:1) não é texto.

**Fontes da documentação:**
- Next.js 16.4.6 — Context7 `/vercel/next.js/v16.4.5` (versão próxima, versão não confirmada): pastas privadas e prefixo `%5F`, `cookies()` assíncrono no layout, `notFound()`.
- `@fontsource/schibsted-grotesk` 5.3.0, Testing Library, `user-event`, `jsdom`, `@vitejs/plugin-react` — registro npm; documentação não consultada, versão não confirmada. Quem implementa confirma os nomes dos arquivos CSS do pacote da fonte após o `npm install`.
- gh 2.103.3 — nenhuma flag citada neste desenho.

**ADR:** nenhum. O ADR 0006 já decide CSS Modules e variáveis CSS.

## Testes
- CA1, CA4 e CA9: `tokens.test.ts` lê `tokens.css`, `DESIGN.md` e `docs/design.md` e calcula o contraste WCAG para a lista explícita de pares usados.
- CA6, CA8, CA10 e CA11: `css-rules.test.ts` varre `apps/web/src`.
- CA2, CA5 e CA7: um teste por componente com Testing Library; `user-event` para o teclado.
- CA3: `page.test.tsx` da `/_design` (renderiza e confere o `404` com `NODE_ENV=production`).
- CA12: `design-doc.test.ts`.
- Visual, à mão: `npm run dev` e abrir `/_design` nos dois temas, em 360 px e em 1440 px.
- Comandos: `make test` e `make lint`. `make e2e` não muda (Playwright chega na #4).

## Passos de produção
nenhum

## Riscos e dúvidas
- A #3 e a #2 mexem no layout raiz (`layout.tsx`) e no `ci.yml`: quem entrar depois resolve o conflito de merge.
- O `DESIGN.md` da raiz e o `docs/design.md` podem divergir com o tempo; o teste do CA12 compara só os tokens, e a regra de precedência está no próprio `docs/design.md`.
- O nome exato dos arquivos CSS do pacote da fonte e a compatibilidade do `@vitejs/plugin-react` 6 com o Vitest 5 não foram confirmados.
- A `/_design` fica atrás do login da #2 depois que ela entrar; é o comportamento desejado em desenvolvimento.

## Histórico
- 2026-11-11: criação.
- 2026-11-12: aprovada.
