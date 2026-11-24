# SPEC-50: adiciona o perfil e as preferências

**Issue:** #50 · **PRD:** F3, F5 (RF-26, RF-61) · **Classe:** implementacao-simples · **Tamanho:** M
**Status:** aprovada · **Atualizada em:** 2026-11-24

## Contexto
O plano já calcula com um aporte padrão e com a ordem mínima e o múltiplo de arredondamento de RN-09, mas esses valores estão fixos nos padrões: o RF-26 pede que o usuário os guarde. O RF-61 pede tema claro e escuro, seguindo o sistema ou a escolha do usuário. A tela `/perfil` (`docs/ux/telas-e-navegacao.md`, seção Perfil) reúne isso e mostra os avisos legais e a versão da metodologia. A tabela `preferences` já existe (migração `0000` e o schema), e o cadastro cria a linha do usuário; esta issue não muda o banco. O tema hoje vive só no cookie `theme` (`apps/web/src/lib/theme.ts`, `ThemeControl`).

## Objetivo
O usuário escolhe, em `/perfil`, o tema (sistema, claro ou escuro), o aporte padrão, a ordem mínima e o múltiplo de arredondamento, vê a versão da metodologia e os avisos, e sai da conta; as escolhas ficam gravadas no banco e são lidas pelo plano.

## Comportamento esperado

**Tela `/perfil`.** Seções na ordem da UX: **Tema**, **Plano** (aporte padrão, ordem mínima, múltiplo de arredondamento), **Metodologia** (versão em uso), **Avisos** e o botão **Sair**. Sem a seção "Exportar dados": ela fica para a issue do RF-65.

**Tema.** Três opções: "Sistema", "Claro" e "Escuro" (o `ThemeControl` que já existe). Ao escolher, o tema muda na hora (cookie e `data-theme`, como hoje) e a escolha é gravada em `preferences.theme`. Se a gravação falhar, a tela mostra "Não foi possível salvar o tema agora. Tente de novo." e mantém a escolha na tela.

**Plano.** Três campos em reais, no formato brasileiro (`parseBRL`, `formatBRL`), e o botão "Salvar". Os campos mostram os valores gravados ao abrir a tela. Ao salvar, a tela envia só os três campos em centavos inteiros.
- Aporte padrão: `0` a R$ 999.999.999.999,99.
- Ordem mínima: `0` (desliga a regra de RN-09) a R$ 999.999.999.999,99.
- Múltiplo de arredondamento: `0,01` (um centavo, desliga o arredondamento de RN-09) a R$ 999.999.999.999,99. Zero não é aceito.
- Campo vazio ou fora do formato: "Valor inválido. Use números, com vírgula para os centavos." no campo, sem gravar nada.
- Falha do servidor: "Não foi possível salvar agora. Tente de novo.", com os valores digitados mantidos.
- Salvo: "Preferências salvas." O plano lê as preferências gravadas (já lê hoje, em `server/plan/preferences.ts`).

**Metodologia.** "Metodologia v1" (`METHODOLOGY_VERSION`), só leitura.

**Avisos.** Texto estático do rodapé do Perfil em `docs/produto/linguagem-e-avisos.md`: "O Ankyra registra uma metodologia pessoal em teste. Não é recomendação de investimento."

**Sair.** O botão `SignOutButton` que já existe na casca das telas.

**Primeiro quadro (tema).** O cookie `theme` é a fonte da primeira pintura. Sem cookie e com sessão, o layout usa `preferences.theme` do banco. Sem cookie e sem sessão, vale o sistema. Isso faz o tema salvo acompanhar o usuário quando ele entra de outro aparelho.

**Cabeçalho.** O nome "Ankyra" no cabeçalho das telas autenticadas é um link para `/perfil`.

**API `GET /api/preferencias`.** Sem corpo.
- 200 com `{ theme, defaultContributionCents, minOrderCents, roundLotCents, methodologyVersion }`. Sem linha em `preferences`, os padrões: `system`, 500000, 10000, 1000 e a versão `v1`.
- 401 `nao-autenticado` sem sessão; 503 `banco-indisponivel` com o banco fora.

**API `PATCH /api/preferencias`.** Corpo JSON com um ou mais dos campos `theme` (`system`, `light` ou `dark`), `defaultContributionCents`, `minOrderCents` e `roundLotCents` (inteiros em centavos).
- 200 com o mesmo formato do `GET`, já com o valor gravado.
- 400 `json-invalido` quando o corpo não é JSON. 422 `dados-invalidos`, com `campos: [{ "campo": "<nome>" }]` e sem os valores, quando o corpo está vazio, tem campo desconhecido, tem tipo ou faixa inválida, ou tem `roundLotCents` igual a 0.
- 401 e 503 como no `GET`.
- Atualiza só os campos enviados, e grava `updatedAt`. Se não houver linha, cria com os padrões antes de aplicar a mudança.
- Toda resposta leva `Cache-Control: no-store`. Log só com a classe do erro, nunca com valores.

## Critérios de aceite
| ID | Critério | Verificação |
|---|---|---|
| CA1 | `GET /api/preferencias` sem linha em `preferences` responde 200 com `system`, 500000, 10000, 1000 e `v1`, e com `Cache-Control: no-store`. | unitário (handler com repositório falso) |
| CA2 | `PATCH` com um ou mais campos válidos responde 200 com o valor gravado; os campos que não vieram não mudam. | unitário (handler) |
| CA3 | RN-09: mínimo 0 e múltiplo de 1 centavo são aceitos (regra desligada); múltiplo 0, mínimo negativo, valor fracionado e valor acima de R$ 999.999.999.999,99 dão 422. Nome do teste cita RN-09. | unitário (contrato Zod) |
| CA4 | `PATCH` com corpo vazio, campo desconhecido ou `theme` fora de `system`, `light` e `dark` dá 422 `dados-invalidos`, com `campos` e sem valores na mensagem; corpo que não é JSON dá 400 `json-invalido`. | unitário (handler) |
| CA5 | Sem sessão, `GET` e `PATCH` dão 401 `nao-autenticado`; com o banco fora, 503 `banco-indisponivel`, com o log contendo só a classe do erro. | unitário (handler) |
| CA6 | A tela `/perfil` mostra as seções Tema, Plano, Metodologia, Avisos e o botão "Sair", com os valores gravados nos campos, "Metodologia v1" e o aviso do rodapé de `linguagem-e-avisos.md`. Não mostra "Exportar dados". | unitário (página com o carregador simulado) |
| CA7 | Escolher "Escuro" aplica `data-theme="dark"` e grava o cookie na hora, e faz `PATCH` com `theme: "dark"`; se o `PATCH` falhar, a tela mostra a mensagem de tema e mantém a escolha. | unitário (componente com `fetch` simulado) |
| CA8 | Primeiro quadro: com cookie, vale o cookie; sem cookie e com sessão, vale `preferences.theme`; sem cookie e sem sessão, vale o sistema (sem `data-theme`). | unitário (layout e leitura da sessão simulados) |
| CA9 | Salvar o aporte e os limites envia os valores em centavos; um campo vazio ou fora do formato mostra a mensagem do campo e não envia nada; uma falha do servidor mostra "Não foi possível salvar agora. Tente de novo." e mantém os valores digitados. | unitário (formulário com `fetch` simulado) |
| CA10 | O nome "Ankyra" do cabeçalho é um link para `/perfil`. | unitário (layout do app) |
| CA11 | Ponta a ponta: em `/perfil`, escolher "Escuro" e recarregar mantém o tema; salvar um aporte padrão e um limite e relê-los depois da recarga; restaura os padrões ao fim do teste. | e2e (`make e2e`) |
| CA12 | `make lint`, `make test` e `make e2e` verdes. | CI e local |

## Fora de escopo
- Exportar dados (RF-65, nível C): fica numa issue própria. Nenhum botão desabilitado no lugar.
- Seletor de versão da metodologia: só existe a `v1`, e uma nova versão é uma `v2` em arquivo novo (ADR 0004).
- Mudar `theme` sem o cookie no login: o login não lê as preferências antes da sessão existir.
- Telas que já mostram dados de exemplo (Sinais e Evolução); a Hoje já usa os dados reais (#48).

## Desenho técnico
**Arquivos e módulos:**
- `apps/web/src/server/contracts/preferences.ts` (novo): `patchPreferencesSchema` (Zod 4, `.strict()`, ao menos um campo), `PreferencesDto` e os limites `MAX_PREFERENCE_CENTS = 99_999_999_999_999`. Os limites de RN-09 ficam aqui, não no núcleo, porque são validação de entrada.
- `apps/web/src/server/preferences/repository.ts` (novo): `readPreferences(db, userId)` (padrões quando não há linha) e `updatePreferences(db, userId, patch, now)`, com `insert ... on conflict do update` sobre `preferences`.
- `apps/web/src/server/preferences/handlers.ts` (novo): `handleGetPreferences(deps)` e `handlePatchPreferences(request, deps)`, com o envelope de erro de `server/plan/handlers.ts`.
- `apps/web/src/server/preferences/deps.ts` (novo): `preferencesDeps(request)`.
- `apps/web/src/server/preferences/session-preferences.ts` (novo): `loadSessionPreferences()` para a página (redireciona sem sessão, como `loadSessionPlan`) e `readSessionTheme()` para o layout (devolve `undefined` sem sessão).
- `apps/web/src/app/api/preferencias/route.ts` (novo): `GET` e `PATCH`.
- `apps/web/src/app/(app)/perfil/page.tsx` (novo): componente de servidor; lê `loadSessionPreferences()` e monta as seções.
- `apps/web/src/app/(app)/perfil/plan-preferences-form.tsx` (novo, cliente): os três campos em reais e o botão "Salvar".
- `apps/web/src/app/(app)/perfil/perfil-text.ts` (novo): os textos da tela (rótulos, mensagens, avisos).
- `apps/web/src/components/ThemeControl/ThemeControl.tsx` (alterado): aceita `onChange?: (choice) => void`, chamado depois de aplicar o tema; sem a prop, o comportamento é o de hoje.
- `apps/web/src/app/layout.tsx` (alterado): `theme = parseTheme(cookie) ?? (await readSessionTheme())`.
- `apps/web/src/components/Header/Header.tsx` (alterado): `appName` aceita `href`, e vira link quando ele existe.
- `apps/web/src/app/(app)/layout.tsx` (alterado): passa `href="/perfil"` ao cabeçalho.
- `apps/web/src/lib/format.ts`: sem mudança (`parseBRL` e `formatBRL` já existem).

**Dados:** nenhuma tabela nova nem migração. Usa `preferences` (`theme`, `default_contribution_cents`, `min_order_cents`, `round_lot_cents`, `updated_at`), do schema atual.

**Interfaces:**
- `GET /api/preferencias` → 200 `PreferencesDto` (ver "Comportamento esperado").
- `PATCH /api/preferencias`: corpo parcial; entradas e erros como descritos no comportamento esperado.
- `ThemeControl({ initial?, onChange? })`: `onChange` recebe `"system" | "light" | "dark"`.
- Nomes novos (glossário): `PreferencesDto`, `patchPreferencesSchema`, `updatePreferences`, `readPreferences`, `handleGetPreferences`, `handlePatchPreferences`, `loadSessionPreferences`, `readSessionTheme`, `PlanPreferencesForm`.

**Decisões:**
- O cookie continua sendo a fonte da primeira pintura, e a escolha de tema também é gravada em `preferences.theme` — evita o flash de tema errado (`THEME_COOKIE`, `parseTheme`) e faz o tema existir no banco (recomendação da triagem). O layout lê o banco só quando não há cookie, que é o caso de outro aparelho. Alternativa descartada: só o banco, com flash de tema no primeiro quadro.
- `PATCH` parcial em vez de `PUT` completo (desvio da triagem, que falava em `GET`/`PUT`). O tema é gravado quando é escolhido, e os valores de aporte e limites quando "Salvar" é clicado; um `PUT` completo gravaria os valores da tela que ainda não foram salvos. Alternativa descartada: `PUT` completo com o tema enviado junto dos valores salvos, que exigiria a tela guardar um estado a mais.
- Avisos legais em texto estático, da tabela de avisos de `linguagem-e-avisos.md` (recomendação da triagem). Alternativa descartada: página própria, que não tem função além do rodapé.
- Versão da metodologia só exibida, sem seletor, porque existe só a `v1` (recomendação da triagem; ADR 0004).
- Botão "Sair" é o `SignOutButton` já existente (recomendação da triagem). Alternativa descartada: um botão novo na página, que duplicaria o fluxo de saída.
- Exportar dados fica de fora (recomendação da triagem), e nada aparece no lugar. Alternativa descartada: botão desabilitado, que seria um controle sem função.
- Limites da validação: ordem mínima 0 e múltiplo a partir de 1 centavo, para que a regra de RN-09 possa ser desligada como diz o documento; aporte padrão a partir de 0, porque um aporte zero é um caso válido da tela Hoje (`Nada a aplicar`). Teto de R$ 999.999.999.999,99 em todos, o mesmo de `MAX_CONTRIBUTION_CENTS`. Alternativa descartada: mínimo de R$ 0,01 para o aporte, que recusaria um aporte zero.
- Nome "Ankyra" no cabeçalho é o caminho até o Perfil, como diz a UX ("Evolução e Perfil são alcançados a partir de Hoje ... e o nome do app no cabeçalho"). Alternativa descartada: um link próprio na navegação, que a UX não prevê.
- O formulário usa `parseBRL` e `formatBRL`, que já existem em `lib/format.ts`, e a API recebe centavos inteiros (ADR 0007).

**Fontes da documentação:**
- next 16.4.6 — doc local `node_modules/next/dist/docs/01-app/03-api-reference/03-file-conventions/route.md` (handlers `GET` e `PATCH` em `route.ts`) e `cookies()`/`headers()` como já usados em `app/layout.tsx`.
- zod 4.6.7 — doc local `node_modules/zod/` (esquema com `.strict()` e `.refine`); padrão de `server/contracts/positions.ts`.
- react 19.3.1 — não verificada além do padrão já usado em `components/ThemeControl`.
- gh 2.105.0 — nenhum comando do `gh` no desenho técnico.

**ADR:** nenhum

## Testes
- `server/contracts/preferences.test.ts`: CA3 (RN-09, limites) e CA4 (esquema).
- `server/preferences/handlers.test.ts`: CA1, CA2, CA4 e CA5, com repositório falso e `log` espião.
- `server/preferences/session-preferences.test.ts`: `readSessionTheme` sem sessão e com sessão (CA8).
- `app/layout.test.tsx` (existente, ampliado): CA8, com cookie, sem cookie com sessão e sem cookie sem sessão.
- `app/(app)/layout.test.tsx` (existente, ampliado): CA10.
- `components/Header/Header.test.tsx` (existente, ampliado): link do nome do app.
- `app/(app)/perfil/page.test.tsx`: CA6 e CA12 (botão "Sair"), com o carregador simulado.
- `app/(app)/perfil/plan-preferences-form.test.tsx`: CA9, com `fetch` simulado.
- `components/ThemeControl/ThemeControl.test.tsx` (existente, ampliado): CA7, com `onChange` e `fetch` simulado.
- `tests/e2e/perfil.spec.ts`: CA11; restaura os padrões no `afterEach` (o `plan.spec.ts` roda depois e espera o aporte de R$ 5.000).
- Comandos: `make test`, `make lint`, `make e2e`.

## Passos de produção
nenhum

## Riscos e dúvidas
- Cookie velho em um aparelho com o tema diferente do banco: o cookie vence a primeira pintura, e a tela de perfil mostra o valor do banco. A troca de tema corrige os dois. Dá para trocar a regra depois, se incomodar.
- O layout passa a consultar o banco quando não há cookie. É uma leitura por requisição, só nesse caso.
- O teto de R$ 999.999.999.999,99 coincide com o de `MAX_CONTRIBUTION_CENTS`; se o contrato de aporte mudar, os dois mudam juntos.
- `EXAMPLE_SIGNAL` e outros dados de exemplo continuam em `example-data`; esta issue não os remove.

## Histórico
- 2026-11-24: criação.
- 2026-11-24: aprovada pelo usuário (label `spec-aprovada`).
