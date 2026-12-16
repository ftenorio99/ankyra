# PRD: Ankyra

**Status:** rascunho · **Atualizado em:** 2026-11-12

Este é o PRD no formato da fábrica: funcionalidades (F), marcos e fatiamento, que o `/fabrica-cc:backlog` lê. O detalhe dos requisitos (RF-xx e RNF-xx) e os critérios de aceite do MVP continuam em [docs/produto/prd.md](produto/prd.md). As regras ficam em [docs/dominio/regras-de-negocio.md](dominio/regras-de-negocio.md), e os épicos e as stories em `docs/epics/` e `docs/stories/`. Cada F abaixo agrupa RFs daquele documento.

## Resumo
O Ankyra é um aplicativo pessoal (PWA, pensado primeiro para o celular) que opera a Carteira Âncora v1 de ponta a ponta: gera o plano de cada mês, registra o fechamento e acompanha o resultado contra a régua do CDI. Ele existe para trocar uma rotina mensal de planilha e script por três respostas diretas: se há algo a fazer, o que comprar ou vender, e como a estratégia está indo.

## Problema
A regra da metodologia é simples, mas a execução mensal tem atrito: atualizar dados, checar o Copom, calcular quanto falta em cada bloco, lembrar do calendário de rebalanceamento. Hoje isso é feito com planilha e script. É fácil agir por impulso em mês ruim ou em dia de decisão de juros e, sem registro, não dá para julgar a estratégia com honestidade depois de três anos.

## Público
Um investidor pessoa física que já decidiu seguir a metodologia e quer executá-la com disciplina, gastando poucos minutos por mês. No início, um único usuário: o autor. O app deve funcionar para quem não lembra os detalhes da regra e só quer saber o que fazer.

## Objetivos e métricas de sucesso
| Objetivo | Como medir | Meta do MVP |
|---|---|---|
| Rotina mensal rápida | Tempo entre abrir o app e concluir o mês | Menos de 5 minutos |
| Disciplina de registro | Meses com plano gerado e marcado como concluído | 100% dos meses |
| Cálculo correto | Divergência entre as ordens do app e os vetores de referência | Zero |
| Sinal compreensível | O usuário explica o estado do sinal dos juros lendo só a tela Sinais | Sim |

## Escopo do MVP
| ID | Funcionalidade | Prioridade | Descrição |
|---|---|---|---|
| F1 | Hoje | obrigatória | Ver a conclusão do mês em uma frase, o patrimônio, os quatro blocos, o estado do sinal, as próximas datas e, quando houver bloqueio, o que resolver (RF-01 a RF-06). |
| F2 | Carteira com posições à mão | obrigatória | Cadastrar e editar posições, ver blocos com peso, alvo e desvio, posições fora da estratégia e a divisão do risco (RF-10 a RF-13). |
| F3 | Plano do mês | obrigatória | Informar o aporte, ver as ordens recalculadas na hora com a explicação, escolher rebalanceamento fora do calendário com aviso, concluir o mês e consultar meses concluídos (RF-20 a RF-22, RF-24 a RF-26). |
| F4 | Sinais dos juros | obrigatória | Ver o estado da regra e o porquê, a explicação em três passos, as últimas decisões da Selic, a próxima reunião, a simulação de alta e o aviso de mudança depois do fechamento (RF-30 a RF-33, RF-35). |
| F5 | Acesso, tema e instalação | obrigatória | Entrar com e-mail e senha, sessão persistente, tema claro e escuro, instalar como PWA (RF-60 a RF-62). |
| F6 | Dados de mercado automáticos | obrigatória | Selic e demais dados atualizados uma vez por dia, sem intervenção (RF-63). |
| F7 | Evolução contra a régua | desejável | Mês da janela de 36 meses, gráfico em base 100 (cota teórica, cota real, CDI, LCI 92%), resultados de referência e o combinado da v1 (RF-40 a RF-43). |
| F8 | Focus e termômetros | desejável | Expectativas do Focus e termômetro de câmbio e inflação, só informativos (RF-34, RF-36). |
| F9 | Estimativa de imposto | desejável | Estimar o imposto das vendas quando houver preço médio (RF-23). |
| F10 | Aprender | desejável | Lições, glossário pesquisável, quiz e links "por quê?" das telas (RF-50 a RF-52). |
| F11 | Open Finance | desejável | Sincronizar posições com revisão humana do mapeamento (RF-15). |
| F12 | Notificações | desejável | Lembrete mensal de plano disponível e aviso de mudança da Selic (RF-64). |
| F13 | Exportação de fechamentos | desejável | Exportar os fechamentos em CSV (RF-65). |
| F14 | Importação de posições | desejável | Importar posições de arquivo CSV (RF-14). |
| F15 | Interfaces de leitura | desejável | Chave de API com escopo, CLI e servidor MCP de leitura e simulação (Épico 8). |

As fases do PRD detalhado ficam assim: MVP = F1 a F6 (épicos 1 a 4); Acompanhamento = F7, F8, F9 e F10 (épicos 5 e 6); Integrações = F11, F12, F13 e F15 (épicos 7 e 8).

## Fora de escopo
- Execução de ordens em corretora: o app apoia a decisão e não executa nada.
- Recomendação de investimentos ou ajuste da metodologia ao perfil do usuário.
- Vários usuários ou perfis de risco.
- Backtests dentro do app: os testes vivem fora dele, e aqui entram só os resultados de referência.
- Aplicativo nativo.
- Controle de gastos, cartões e empréstimos.
- Edição dos pesos pelo usuário: a metodologia é imutável por versão (ADR 0004).

## Requisitos não funcionais
Detalhe em RNF-01 a RNF-10 de [docs/produto/prd.md](produto/prd.md#4-requisitos-não-funcionais). Em resumo:
- **Correção:** o núcleo reproduz todos os vetores de `docs/dominio/vetores-de-teste.md`, e toda regra RN-xx tem teste nomeado.
- **Desempenho:** tela Hoje utilizável em até 2 s em 4G; recálculo do plano em até 100 ms depois de digitar.
- **Disponibilidade dos dados:** a falha de uma fonte externa não derruba o app; ele usa o último dado válido e mostra a data.
- **Segurança e privacidade:** sessão por cookie seguro, senhas com hash forte, segredos só em variáveis de ambiente, nenhum dado financeiro em logs, sem analytics de terceiros, exportação e exclusão completas.
- **Acessibilidade e responsividade:** WCAG 2.1 AA, de 360 px ao desktop sem rolagem horizontal.
- **Rastreabilidade:** todo fechamento guarda a versão da metodologia e as entradas do cálculo.
- **Idioma:** português do Brasil, com números, moeda e datas no padrão brasileiro.

## Restrições e premissas
- Stack: monorepo com Next.js (App Router) e PWA em `apps/web`, núcleo puro em `packages/core`, clientes de dados em `packages/market-data`, Postgres com Drizzle (`docs/arquitetura/visao-geral.md` e ADRs).
- Cálculo financeiro só em `packages/core`: puro, sem rede, banco, relógio nem framework.
- Dinheiro em inteiros de centavos (ADR 0007); competência `AAAA-MM`; fuso `America/Sao_Paulo`.
- `config/metodologia-v1.json` e os vetores de teste são imutáveis; mudança de regra é uma v2 em arquivo novo (ADR 0004).
- Linguagem própria: sem citar nem reproduzir materiais de terceiros (`docs/produto/linguagem-e-avisos.md`).
- Visual minimalista e tipográfico, claro e escuro (`DESIGN.md`).

## Riscos
| Risco | Impacto | Mitigação |
|---|---|---|
| A série 432 do BCB atrasa | alto | Bloqueio "juros desatualizados" (RN-23) e nova tentativa automática. |
| Fontes sem contrato de serviço (Anbima, Yahoo) | médio | Só alimentam a Evolução; cache e tolerância a falha (RNF-03). |
| O calendário do Copom muda todo ano | médio | Tabela em `config/copom.json`, revisada a cada dezembro. |
| O usuário esquece de atualizar as posições | médio | Aviso de posições antigas (RN-14); sincronização na fase de integrações (F11). |
| Tentação de mexer na regra | alto | Metodologia imutável por versão (ADR 0004). |

## Perguntas em aberto
- RF-40 (mês da janela e data de revisão) é M no PRD detalhado, mas a tela Evolução está no Épico 5. O mês da janela já aparece na Hoje (RF-02). Falta decidir se RF-40 entra antes, no M4. Decide: o autor.
- F14 (importação CSV, RF-14) não tem story em nenhum épico e ficou sem item no fatiamento. Decide: o autor.
- Incluir o calendário do Copom de 2027 em `config/copom.json` (item 14).
- Fornecer as fixtures de referência do item 9 (`dados_v1.csv`, `selic_meta_diaria.csv` e a cota do script de referência), que ficam fora do repositório.
- Decidir se o framework de agentes do autor será instalado neste repositório (ver `AGENTS.md`).

## Fatiamento
Itens de 1 a 2 dias de trabalho humano, agrupados por marco e em ordem de dependência dentro de cada marco. O número do item é fixo: não renumere; item novo recebe o próximo número livre.

Cada marco corresponde a um épico de `docs/epics/` e cada item a uma story (M1 = Épico 1, itens 1 a 4 = stories 1.1 a 1.4, e assim por diante). O título do item já é o título da issue, no padrão `feat: ...`.

### M1 · Fundação (F5)
- **1.** feat: cria o scaffold do monorepo e os portões de qualidade (base) · #1
- **2.** feat: adiciona banco, Compose e autenticação (F5) · depende de 1 · #2
- **3.** feat: adiciona tokens, tema claro e escuro e componentes-base (F5) · depende de 1 · #3
- **4.** feat: adiciona a casca das telas, a navegação, o PWA e o smoke (F5) · depende de 2, 3 · #4

### M2 · Núcleo da metodologia (F1, F2, F3, F4, F7)
- **5.** feat: adiciona dinheiro, competência e carga da metodologia (base) · depende de 1 · #14
- **6.** feat: adiciona o sinal dos juros e os pesos efetivos (F4) · depende de 5 · #15
- **7.** feat: adiciona o tipo do plano e o calendário (F3) · depende de 6 · #16
- **8.** feat: adiciona as ordens do plano (F3) · depende de 6, 7 · #17
- **9.** feat: adiciona a série teórica e a fixture de referência (F7) · depende de 6, 7 · #18
- **10.** feat: adiciona posições, bloqueios e a frase do mês (F1, F2) · depende de 8 · #19

### M3 · Dados de mercado (F3, F4, F6, F7, F8)
- **11.** feat: adiciona o cliente SGS e a série da Selic desde 2010 (F6) · depende de 2, 5 · #20
- **12.** feat: adiciona o job diário da Selic, o frescor e a rota de saúde (F6) · depende de 11 · #21
- **13.** feat: adiciona as expectativas da Selic do Focus (F8) · depende de 12 · #22
- **14.** feat: adiciona o calendário do Copom (F3, F4) · depende de 5 · #23
- **15.** feat: adiciona os retornos mensais de CDI, Anbima, Ibovespa, VT e PTAX (F7) · depende de 12 · #24
- **16.** feat: adiciona a semente histórica desde 2012 (F7) · depende de 15 · #25

### M4 · Carteira e plano (F1, F2, F3, F4, F5)
- **17.** feat: adiciona o cadastro manual de posições, o mapeamento e a lista fora da estratégia (F2) · depende de 4, 10 · #44
- **18.** feat: adiciona a tela Carteira com blocos expansíveis e a divisão do risco (F2) · depende de 17 · #45
- **19.** feat: adiciona a simulação do plano com recálculo ao digitar (F3) · depende de 8, 12, 14, 17 · #46
- **20.** feat: adiciona a conclusão do mês, o fechamento imutável e o histórico (F3) · depende de 19 · #47
- **21.** feat: adiciona a tela Hoje com conclusão, bloqueios e datas (F1) · depende de 10, 14, 20 · #48
- **22.** feat: adiciona a tela Sinais com justificativa, histórico e simulação (F4) · depende de 6, 12, 14 · #49
- **23.** feat: adiciona o perfil e as preferências (F3, F5) · depende de 4 · #50
- **24.** test: adiciona os testes de ponta a ponta dos fluxos críticos e a revisão de acessibilidade (base) · depende de 18, 20, 21, 22, 23 · #51

### M5 · Evolução e termômetros (F2, F7, F8, F9)
- **25.** feat: adiciona as séries em base 100 e a API de evolução (F7) · depende de 9, 16, 24 · #52
- **26.** feat: adiciona o valor mensal da carteira e a cota real (F7) · depende de 20, 25 · #53
- **27.** feat: adiciona a tela Evolução com gráfico e referências dos testes (F7) · depende de 25, 26 · #54
- **28.** feat: adiciona o Focus na tela Sinais (F8) · depende de 13, 22 · #55
- **29.** feat: adiciona a estimativa de imposto nas vendas (F9) · depende de 19 · #56
- **30.** feat: adiciona a divisão do risco com os pesos atuais (F2) · depende de 18 · #57
- **31.** feat: adiciona o termômetro de câmbio e inflação (F8) · depende de 15, 22 · #58

### M6 · Aprender (F10)
- **32.** feat: adiciona as oito lições revisadas em Markdown (F10) · depende de 4 · #77
- **33.** feat: adiciona a lista de lições, a leitura e o progresso (F10) · depende de 32 · #78
- **34.** feat: adiciona o glossário pesquisável (F10) · depende de 4 · #79
- **35.** feat: adiciona o quiz de revisão (F10) · depende de 32 · #80
- **36.** feat: adiciona os links "por quê?" das telas para as lições (F10) · depende de 24, 33 · #81

### M7 · Open Finance (F9, F11)
- **37.** feat: porta o cliente, a conexão e a persistência do agregador para investimentos (F11) · depende de 24 · #82
- **38.** feat: adiciona o mapeamento automático para as seis classes (F11) · depende de 37 · #83
- **39.** feat: adiciona a tela de revisão de mapeamento (F11) · depende de 38 · #84
- **40.** feat: adiciona a sincronização periódica, o webhook e o frescor (F11) · depende de 38 · #85
- **41.** feat: traz preço médio e quantidade da instituição para a estimativa de imposto (F9, F11) · depende de 29, 40 · #86

### M8 · Notificações, interfaces e publicação (F12, F13, F15)
- **42.** feat: adiciona a publicação com imagem, Compose de produção, cópias de segurança e runbook (base) · depende de 24 · #92
- **43.** feat: adiciona o agendamento dos jobs no servidor (base) · depende de 12, 42 · #93
- **44.** feat: adiciona o lembrete mensal e o aviso de mudança da Selic (F12) · depende de 43 · #94
- **45.** feat: adiciona a chave de API com escopo e a CLI de leitura (F15) · depende de 42 · #95
- **46.** feat: adiciona o servidor MCP de leitura e simulação (F15) · depende de 45 · #96
- **47.** feat: adiciona a exportação dos fechamentos em CSV (F13) · depende de 20 · #97

## Histórico
- 2026-11-12: criação, a partir de `docs/produto/prd.md` v1.0, `PRODUCT.md`, do roadmap e dos épicos 1 a 8.

### Mudanças
| Data | Tipo | F | Motivo | Decisão | Issues |
|---|---|---|---|---|---|
