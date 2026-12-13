# Telas e navegação

Referência visual: protótipo em <https://claude.ai/artifact/BSj4ArUxhqYf6y1PqDx2oY>. Sistema visual: [`DESIGN.md`](../../DESIGN.md). Textos: [`linguagem-e-avisos.md`](../produto/linguagem-e-avisos.md).

## Mapa

```
/entrar
/                    Hoje
/carteira            Carteira
/carteira/posicoes   Editar posições (manual, CSV)
/plano               Plano do mês corrente
/plano/historico     Meses concluídos
/plano/[AAAA-MM]     Fechamento de um mês
/sinais              Sinal dos juros
/evolucao            Evolução (aberta a partir de Hoje)
/aprender            Lições
/aprender/[licao]    Uma lição
/aprender/glossario
/aprender/quiz
/perfil              Tema, aporte padrão, arredondamento, avisos legais, exportar, sair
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
| Patrimônio na estratégia | Valor total; "Mês N de 36"; link Evolução | Posições, RN-18 |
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
| Posições | Data da última atualização; botão "Atualizar posições" (manual) ou "Sincronizar" (com Open Finance); com conexão, a linha "Caixa disponível: R$ X · sincronizado em DD/MM" (RN-26), com o aviso de saldo antigo depois de 7 dias |
| Fora da estratégia | Só aparece se houver; lista com ação "Mapear" |

Com o sinal **fora**, o bloco Brasil mostra alvo 0% e a frase "Fora pela regra dos juros. O valor fica na Âncora."

No fim: "Por quê? A Carteira Âncora →" (`/aprender/06-a-carteira-ancora`).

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
| Termômetro de câmbio e inflação | Fase posterior; mesma estrutura, sempre com a frase de que não muda a carteira |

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

Tema (sistema, claro, escuro); aporte padrão; reserva (valor que fica na conta e não entra no aporte sugerido pelo saldo, padrão R$ 0); ordem mínima e múltiplo de arredondamento; versão da metodologia em uso; seção "Open Finance" com o link "Eventos do Open Finance →" para `/perfil/eventos` (SPEC-119); avisos legais; exportar dados; sair.

## Eventos do Open Finance (`/perfil/eventos`)

SPEC-119. Os 50 eventos mais recentes do webhook, um por linha: tipo em português e instituição à esquerda, estado ("Processado", "Em processamento", "Falhou") à direita, e embaixo "Recebido em DD/MM/AAAA às HH:MM · N tentativas" (São Paulo). Evento que falhou mostra o motivo e o botão "Reprocessar"; sem eventos, "Nenhum evento recebido." e "Conectar uma instituição →".

## Finanças (`/financas`)

Épico 9, ADR 0011. Aberta pelo link "Finanças →" em Hoje e na Carteira; não entra na navegação principal.

| Seção | Conteúdo |
|---|---|
| Abertura | Estado (Estável, Atenção, Incompleto) e a frase do alerta mais grave (RN-30) |
| Caixa | Caixa disponível e a data da sincronização (RN-26) |
| A vencer | Obrigações vencidas e próximas, por data (RN-28) |
| Cartões | Por cartão: fatura a vencer, vencimento, limite usado, limite e uso do limite |
| Empréstimos | Saldo devedor, parcela, próximo vencimento; aviso de dados incompletos |
| O mês | Entradas, saídas e resultado da competência (RN-29) |

O aporte sugerido pelo saldo (RN-27) aparece na tela Plano, não aqui: veja a seção [3. Plano](#3-plano-plano).

## Fluxo mensal de referência

1. Lembrete: "O plano de dezembro está disponível."
2. **Hoje**: lê a frase.
3. **Carteira**: atualiza posições se necessário.
4. **Plano**: confirma o aporte, executa na corretora, marca a conferência, conclui.
5. **Hoje**: "Mês concluído. Nada a fazer."
