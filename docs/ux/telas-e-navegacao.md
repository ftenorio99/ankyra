# Telas e navegação

Referência visual: protótipo em <https://claude.ai/artifact/BSj4ArUxhqYf6y1PqDx2oY>. Sistema visual: [`DESIGN.md`](../../DESIGN.md). Textos: [`linguagem-e-avisos.md`](../produto/linguagem-e-avisos.md).

## Mapa

```
/entrar
/                    Hoje
/carteira            Carteira
/carteira/posicoes   Editar posições (manual)
/carteira/mapeamento Revisão de mapeamento do Open Finance
/plano               Plano do mês corrente
/plano/historico     Meses concluídos
/sinais              Sinal dos juros
/evolucao            Evolução (aberta a partir de Hoje)
/aprender            Lições
/aprender/[licao]    Uma lição
/aprender/glossario
/aprender/quiz
/perfil              Tema, plano, chaves de API, metodologia, Open Finance, avisos legais, sair
/financas            Saúde financeira (aberta a partir de Hoje e da Carteira)
/perfil/eventos      Eventos do webhook do Open Finance
```

Navegação principal (base da tela no celular, topo em telas largas): **Hoje · Carteira · Plano · Sinais · Aprender**. Evolução e Perfil são alcançados a partir de Hoje (link "Evolução →" e o nome do app no cabeçalho).

## Estrutura comum

1. Cabeçalho: nome do app e competência.
2. Seção de abertura: rótulo pequeno, conclusão grande, um parágrafo de apoio, uma ação.
3. Seções seguintes separadas por linha fina, cada uma com rótulo e conteúdo.
4. Navegação.

Hoje, Carteira, Plano, Sinais e Evolução terminam com um link "Por quê? <título da lição> →", que abre a lição que explica a regra da tela (SPEC-81). É o último elemento do conteúdo e aparece em todos os estados da tela.

## 1. Hoje (`/`)

| Seção | Conteúdo | Dados |
|---|---|---|
| Este mês | Frase de RN-25; parágrafo de apoio; botão "Ver o plano do mês" | Plano corrente |
| Patrimônio na estratégia | Valor total; "Mês N de 36"; links Evolução e Finanças | Posições, RN-18 |
| Blocos | Quatro linhas: nome, atual / alvo, barra com marca do alvo; link "Abrir carteira" | RN-02, RN-11 |
| Sinal dos juros | "Brasil dentro." ou "Brasil fora." com uma frase de justificativa; link "Entender o sinal" | RN-04 |
| Datas | Próximo Copom; próximo rebalanceamento | `config/copom.json`, RN-06 |

Estados: sem posições ("Informe suas posições para começar →"); juros desatualizados; mês concluído.

No fim, antes de "Sair": "Por quê? Operando a carteira →" (`/aprender/07-operando-a-carteira`).

## 2. Carteira (`/carteira`)

| Seção | Conteúdo |
|---|---|
| Abertura | Valor total; "4 blocos. Toque em um para ver os ativos." |
| Blocos | Lista expansível. Fechado: nome, valor, barra, "38,1% · alvo 40% · −1,9 pp". Aberto: papel do bloco em uma frase e os ativos (código, descrição, valor, peso). Um bloco aberto por vez. |
| De onde vem o risco | Frase-resumo e três barras: Âncora e Inflação, Brasil, Mundo; volatilidade estimada |
| Posições | Data da última atualização; botão "Atualizar posições" (manual) ou "Sincronizar" (com Open Finance); com conexão, a linha "Caixa disponível: R$ X · sincronizado em DD/MM" (RN-26), com o aviso de saldo antigo depois de 7 dias; link "Finanças →" depois dos links de posições e mapeamento (SPEC-118) |
| Fora da estratégia | Só aparece se houver; lista com ação "Mapear" |

Com o sinal **fora**, o bloco Brasil mostra alvo 0% e a frase "Fora pela regra dos juros. O valor fica na Âncora."

No fim: "Por quê? A Carteira Âncora →" (`/aprender/06-a-carteira-ancora`).

O fechamento de um mês é expandido no próprio histórico (`/plano/historico`), em `<details>`; não há rota `/plano/[AAAA-MM]`.

## 3. Plano (`/plano`)

| Seção | Conteúdo |
|---|---|
| Abertura | "Quanto você vai aplicar?"; campo de valor (padrão das preferências); com conexão de Open Finance, a linha "Sugerido pelo saldo: R$ X" com a ação "Usar" e, abaixo, a conta (caixa − reserva − obrigações) e a data da sincronização (RN-27); seletor "Só aportar / Rebalancear tudo" com a opção da regra pré-selecionada; frase que explica o modo |
| Ordens | Uma linha por ordem: veículo, "Comprar · Bloco" ou "Vender · Bloco", valor. Nota de RN-12 abaixo. Em vendas, estimativa de imposto. |
| Antes de concluir | Três caixas: conferi as posições; enviei as ordens; as ordens foram executadas. Botão "Concluir o mês" habilita com as três marcadas. |

Regras de interação:
- Recalcular a cada tecla, sem botão "calcular".
- Escolher o modo diferente do indicado pela regra mostra o aviso de RN-10 no lugar da frase do modo.
- A linha da Âncora mostra "LCI/LCA ou Tesouro Selic" como destino.
- Depois de concluído: a tela mostra o fechamento, somente leitura, com link para o histórico.
- "Usar" copia o valor sugerido para o campo e recalcula as ordens na hora. O campo nunca é trocado sozinho: ao abrir a tela, ele tem o aporte padrão, e um valor digitado fica. Sem sugestão, a linha diz por quê ("nenhuma conta de depósito sincronizada" ou caixa com mais de 7 dias). Sem conexão, a linha não aparece. O fechamento grava o aporte que estiver no campo.

No fim, depois do link do histórico: "Por quê? Operando a carteira →" (`/aprender/07-operando-a-carteira`).

## 4. Sinais (`/sinais`)

| Seção | Conteúdo |
|---|---|
| Abertura | Conclusão ("Nada a fazer. O bloco Brasil fica."), justificativa, link "E se o Copom subir em [mês]?" que troca a abertura pela simulação (RN-22) |
| A regra | Três passos numerados |
| Selic recente | Últimas mudanças e manutenções, e a próxima reunião |
| O que o mercado espera | Dois números do Focus e a frase "É só um termômetro." |
| Câmbio e inflação | Dólar (PTAX de fim de mês) e IPCA em 12 meses, sempre com a frase de que não mudam a carteira |

No fim: "Por quê? Regras de gestão testadas →" (`/aprender/05-regras-de-gestao-testadas`).

## 5. Evolução (`/evolucao`)

| Seção | Conteúdo |
|---|---|
| Abertura | "Mês N de 36. Julgamento em nov 2029."; barra de progresso; gráfico de linhas em base 100 quando houver ao menos um ponto |
| O que os testes mostraram | Seletores de período e de imposto; três linhas: Carteira Âncora, LCI/LCA, CDI |
| Nos piores momentos do teste | Pior mês; pior janela de 12 meses |
| Combinado da v1 | Régua, janela e a regra de não mexer |

O gráfico usa só `--ink`, `--mute` e `--dim`, com rótulo direto no fim de cada linha, sem legenda separada.

No fim: "Por quê? Como testar sem se enganar →" (`/aprender/02-como-testar-sem-se-enganar`).

## 6. Aprender (`/aprender`)

Abertura com progresso; lista numerada de lições (título, uma linha, "lida"); links para Glossário e Quiz. Uma lição é uma página de texto corrido com no máximo uma figura.

Lições previstas: 1 O desafio do investidor brasileiro · 2 Como testar sem se enganar · 3 Diversificar só no Brasil não basta · 4 Cenários macro na prática · 5 Regras de gestão testadas · 6 A Carteira Âncora · 7 Operando a carteira · 8 Exercícios práticos.

## Perfil (`/perfil`)

Tema (sistema, claro, escuro); aporte padrão; reserva (valor que fica na conta e não entra no aporte sugerido pelo saldo, padrão R$ 0); ordem mínima e múltiplo de arredondamento; versão da metodologia em uso; seção "Chaves de API"; seção "Open Finance" com o link "Eventos do Open Finance →" para `/perfil/eventos` (SPEC-119); avisos legais; sair. A exportação dos fechamentos em CSV (RF-65) fica só na API (`GET /api/exportar`, usada pela CLI), não há ação de exportar no Perfil. A importação de posições por CSV (RF-14) segue pendente de decisão/story, sem rota nem tela.

## Eventos do Open Finance (`/perfil/eventos`)

SPEC-119. Os 50 eventos mais recentes do webhook, um por linha: tipo em português e instituição à esquerda, estado ("Processado", "Em processamento", "Falhou") à direita, e embaixo "Recebido em DD/MM/AAAA às HH:MM · N tentativas" (São Paulo). Evento que falhou mostra o motivo e o botão "Reprocessar"; sem eventos, "Nenhum evento recebido." e "Conectar uma instituição →".

## Finanças (`/financas`)

Épico 9, ADR 0011, SPEC-118. Aberta pelo link "Finanças →" em Hoje (seção "Patrimônio na estratégia", depois de "Evolução") e na Carteira (seção "Posições", no fim dos links); não entra na navegação principal e não tem link "Por quê?". Só lê: as ações (conectar, reautorizar, sincronizar) ficam na Carteira, na âncora `/carteira#open-finance`.

| Seção | Conteúdo |
|---|---|
| Abertura | Rótulo "Finanças" e o estado como conclusão ("Estável.", "Atenção." ou "Incompleto."). Em Estável e Atenção, a frase do alerta mais grave (ou "Nenhum alerta nas regras de saúde financeira.") e os demais alertas em lista, do mais grave ao informativo (RN-30). Em Incompleto, a frase do que falta e o link para a conexão (abaixo) |
| Caixa | Caixa disponível em número grande com "sincronizado em DD/MM"; "Saldo antigo (há mais de 7 dias)." depois de 7 dias; sem conta, "Nenhuma conta de depósito sincronizada." (RN-26) |
| A vencer | Obrigações vencidas e próximas por data: "{nome} · vencida em DD/MM" ou "· vence em DD/MM", com o valor, "valor não confirmado" (fatura vencida sem pagamento registrado) ou "valor não informado"; obrigação de recurso antigo ou com falha traz "Dados de DD/MM, não atualizados; fora do total."; linha "Total vencidas e próximas"; avisos de valor faltante, de dados antigos e de obrigações sem data. Vazios: "Nenhuma obrigação vencida ou nos próximos 30 dias." e "Cartões e empréstimos ainda não sincronizados nas conexões." (RN-28) |
| Cartões | Por cartão: a fatura a vencer como valor ("sem fatura fechada", "valor não confirmado" ou "fatura não informada" quando falta) e a nota "Fatura com vencimento em DD/MM · {vencida, próxima, futura, quitada} · limite usado R$ X de R$ Y · uso Z%" (uso = limite usado ÷ limite, arredondado para baixo). Abaixo, "sincronizado em DD/MM" e o aviso de dado antigo. Vazio: "Nenhum cartão nas conexões." ou "Cartões ainda não sincronizados nas conexões." (RF-71) |
| Empréstimos | Saldo devedor (ou "quitado", "saldo não informado"), "Parcela R$ X · próximo vencimento DD/MM" e "Dados incompletos: {campos} não informados pela instituição."; "Saldo devedor total"; o aviso do estado ("Nenhum empréstimo nas conexões." etc.); data e aviso de dado antigo (RF-72) |
| O mês | Para o mês corrente e o anterior: a competência ("dez 2026"), Entradas, Saídas e Resultado com sinal ("+R$ 500,00", "−R$ 1.000,00"), o aviso quando as transações vieram sem categoria e a data. Sem totais do mês corrente: "Entradas e saídas de {mês} ainda não sincronizadas." (RN-29) |

**Abertura no Incompleto** (sem conta de depósito no caixa), pelo estado das contas: sem conexão, "Nenhuma conexão de Open Finance." e "Conectar uma instituição →"; contas não autorizadas, "A conexão não autorizou a leitura das contas de depósito." e "Reautorizar na Carteira →"; nos demais casos, "Nenhuma conta de depósito sincronizada." e "Ver as conexões na Carteira →". Todos levam a `/carteira#open-finance`.

**Linha do recurso.** Abaixo de Caixa (contas), A vencer (cartões e empréstimos, em linhas separadas), Cartões, Empréstimos e O mês (transações), quando o recurso agregado das conexões não está `ok`: "A conexão não autorizou a leitura de {contas, cartões, empréstimos, transações}." com "Reautorizar na Carteira →"; "{Recurso} não atualizados na última tentativa. Os valores são os da última sincronização válida."; "{Recurso} ainda não sincronizados.". Sem conexão, nenhuma linha. A tela continua mostrando o último conjunto válido.

A gravidade é dita pela ordem e pelo estado escrito, nunca por cor, selo ou ícone (`DESIGN.md`).

O aporte sugerido pelo saldo (RN-27) aparece na tela Plano, não aqui: veja a seção [3. Plano](#3-plano-plano).

## Fluxo mensal de referência

1. Lembrete: "O plano de dezembro está disponível."
2. **Hoje**: lê a frase.
3. **Carteira**: atualiza posições se necessário.
4. **Plano**: confirma o aporte, executa na corretora, marca a conferência, conclui.
5. **Hoje**: "Mês concluído. Nada a fazer."
