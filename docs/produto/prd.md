# PRD: Ankyra

Versão 1.1 · 13/12/2026 · Estado: aprovado para início do desenvolvimento (1.1 acrescenta a fase Saúde financeira, ADR 0011)

## 1. Objetivo

Entregar um PWA que opere a Carteira Âncora v1 de ponta a ponta para um usuário: gerar o plano de cada mês, registrar o fechamento e acompanhar o resultado contra a régua, com a experiência do protótipo.

## 2. Escopo por fase

| Fase | Conteúdo | Épicos |
|---|---|---|
| **MVP** | Posições informadas à mão, sinal dos juros automático, plano do mês, fechamento, telas Hoje, Carteira, Plano e Sinais, tema claro e escuro | 1 a 4 |
| **Acompanhamento** | Tela Evolução com séries em base 100, termômetros informativos, tela Aprender | 5 e 6 |
| **Integrações** | Sincronização por Open Finance, notificações, publicação | 7 e 8 |
| **Saúde financeira** | Caixa, cartões, empréstimos, fluxo de caixa e obrigações pelo Open Finance; aporte sugerido pelo saldo; eventos do webhook | 9 |

## 3. Requisitos funcionais

Prioridade: **M** obrigatório no MVP, **S** fase seguinte, **C** desejável.

### Hoje
| ID | Requisito | Prior. | Regras |
|---|---|---|---|
| RF-01 | Mostrar a conclusão do mês em uma frase, com link para o plano | M | RN-25 |
| RF-02 | Mostrar patrimônio na estratégia e o mês da janela | M | RN-18 |
| RF-03 | Mostrar os quatro blocos com peso atual e alvo | M | RN-02, RN-11 |
| RF-04 | Mostrar o estado do sinal em uma frase | M | RN-04 |
| RF-05 | Mostrar a próxima reunião do Copom e o próximo rebalanceamento | M | RN-06 |
| RF-06 | Quando houver bloqueio, a frase principal explica e leva à solução | M | RN-23 |

### Carteira
| ID | Requisito | Prior. | Regras |
|---|---|---|---|
| RF-10 | Listar blocos com valor, peso, alvo e desvio; expandir para ver os ativos e o papel do bloco | M | RN-02, RN-11 |
| RF-11 | Cadastrar e editar posições à mão (ativo, classe, valor, preço médio opcional) | M | RN-13 |
| RF-12 | Listar posições fora da estratégia, com opção de mapear | M | RN-13 |
| RF-13 | Mostrar a divisão do risco | M | RN-19 |
| RF-14 | Importar posições de arquivo CSV | C | RN-13 |
| RF-15 | Sincronizar posições por Open Finance, com revisão de mapeamento | S | RN-13 |

### Plano do mês
| ID | Requisito | Prior. | Regras |
|---|---|---|---|
| RF-20 | Informar o aporte e ver as ordens recalculadas na hora | M | RN-07 a RN-09 |
| RF-21 | Indicar o tipo do plano definido pela regra e permitir escolher rebalanceamento fora do calendário, com aviso | M | RN-06, RN-10 |
| RF-22 | Explicar as ordens (o que ficou de fora e por quê) | M | RN-12 |
| RF-23 | Estimar imposto das vendas quando houver preço médio | S | RN-15 |
| RF-24 | Lista de conferência e botão para concluir o mês | M | RN-24 |
| RF-25 | Consultar meses concluídos | M | RN-24 |
| RF-26 | Guardar o valor padrão do aporte e os parâmetros de arredondamento | M | RN-09 |
| RF-27 | Sugerir o aporte a partir do saldo em conta, descontadas a reserva e as obrigações próximas; o usuário aceita ou ignora | S | RN-26, RN-27 |

### Sinais
| ID | Requisito | Prior. | Regras |
|---|---|---|---|
| RF-30 | Mostrar o estado e a justificativa (data e sentido da última mudança) | M | RN-04 |
| RF-31 | Explicar a regra em três passos | M | |
| RF-32 | Mostrar as últimas decisões da Selic e a próxima reunião | M | |
| RF-33 | Simular alta na próxima reunião | M | RN-22 |
| RF-34 | Mostrar expectativas do Focus para a próxima reunião e para 12 meses | S | RN-20 |
| RF-35 | Avisar mudança da Selic ocorrida depois do fechamento | M | RN-21 |
| RF-36 | Termômetro de câmbio e inflação | C | RN-20 |

### Evolução
| ID | Requisito | Prior. | Regras |
|---|---|---|---|
| RF-40 | Mostrar o mês da janela de 36 meses e a data de revisão | M | RN-18 |
| RF-41 | Gráfico em base 100: cota teórica, cota real, CDI e LCI 92% | S | RN-16, RN-17 |
| RF-42 | Mostrar os resultados de referência dos testes, por período e com ou sem imposto | S | |
| RF-43 | Mostrar o combinado da v1 (régua, janela, quando revisar) | S | |

### Aprender
| ID | Requisito | Prior. | Regras |
|---|---|---|---|
| RF-50 | Listar lições, abrir uma lição, marcar como lida, mostrar progresso | S | |
| RF-51 | Glossário pesquisável | S | |
| RF-52 | Quiz de revisão | C | |

### Geral
| ID | Requisito | Prior. | Regras |
|---|---|---|---|
| RF-60 | Entrar com e-mail e senha; sessão persistente | M | |
| RF-61 | Tema claro e escuro, seguindo o sistema ou escolha do usuário | M | |
| RF-62 | Instalar como aplicativo (PWA) | M | |
| RF-63 | Atualizar Selic e demais dados automaticamente, uma vez por dia | M | |
| RF-64 | Lembrete mensal quando o plano estiver disponível | S | |
| RF-65 | Exportar os fechamentos em CSV | C | |

### Saúde financeira
| ID | Requisito | Prior. | Regras |
|---|---|---|---|
| RF-70 | Sincronizar contas de depósito e mostrar o caixa disponível, com a data | S | RN-26 |
| RF-71 | Mostrar cartões: fatura a vencer, limite usado, limite, uso do limite e vencimento | S | RN-28 |
| RF-72 | Mostrar empréstimos: saldo devedor, parcela, próximo vencimento e dados incompletos | S | RN-28 |
| RF-73 | Mostrar o fluxo de caixa do mês: entradas, saídas e resultado | S | RN-29 |
| RF-74 | Mostrar as obrigações próximas e o estado da saúde financeira com os alertas | S | RN-28, RN-30 |
| RF-75 | Listar os eventos do webhook do Open Finance, com o erro de cada falha, e reprocessar um evento que falhou | C | |

## 4. Requisitos não funcionais

| ID | Requisito |
|---|---|
| RNF-01 | **Correção.** O núcleo reproduz todos os vetores de `vetores-de-teste.md`. Cobertura de 100% das regras RN-xx por teste nomeado. |
| RNF-02 | **Desempenho.** Tela Hoje utilizável em até 2 s em 4G; recálculo do plano em até 100 ms após digitar. |
| RNF-03 | **Disponibilidade dos dados.** Falha de fonte externa não derruba o app: usa o último dado válido e mostra a data. |
| RNF-04 | **Segurança.** Sessão por cookie seguro, senhas com hash forte, segredos só em variáveis de ambiente, cabeçalhos de segurança, nenhuma informação financeira em logs. |
| RNF-05 | **Privacidade.** Dados de um único usuário, sem analytics de terceiros. Exportação e exclusão completas. |
| RNF-06 | **Acessibilidade.** WCAG 2.1 AA: contraste, foco visível, navegação por teclado, textos alternativos. |
| RNF-07 | **Responsividade.** De 360 px a desktop, sem rolagem horizontal. |
| RNF-08 | **Rastreabilidade.** Todo fechamento guarda a versão da metodologia e as entradas do cálculo. |
| RNF-09 | **Manutenção.** `lint`, `typecheck` e testes verdes em toda story; domínio sem dependência de framework. |
| RNF-10 | **Idioma.** Português do Brasil; números, moeda e datas no padrão brasileiro. |

## 5. Fora de escopo

Execução de ordens; vários usuários ou perfis de risco; backtests dentro do app; aplicativo nativo; controle de gastos (categorias, orçamento, metas); edição dos pesos pelo usuário. Cartões e empréstimos entram só para leitura, na fase Saúde financeira (ADR 0011).

## 6. Premissas e riscos

| Item | Tratamento |
|---|---|
| A série 432 do BCB pode atrasar | Bloqueio "juros desatualizados" (RN-23) e nova tentativa automática |
| Fontes sem contrato de serviço (Anbima, Yahoo) | Só alimentam a Evolução; cache e tolerância a falha (RNF-03) |
| Calendário do Copom muda todo ano | Tabela mantida em `config/copom.json`, revisada a cada dezembro |
| Usuário esquece de atualizar posições | Aviso de posições antigas (RN-14); sincronização na fase de integrações |
| Tentação de mexer na regra | Metodologia imutável por versão (ADR 0004) |

## 7. Critérios de aceite do MVP

1. Com a carteira de exemplo e aporte de R$ 5.000 em nov/2026, a tela Plano mostra as ordens do vetor V2 (RN-09).
2. A tela Sinais mostra "dentro", com a última mudança em 17/09/2026 (corte).
3. Concluir o mês grava o fechamento e a tela Hoje passa a "Mês concluído".
4. Com uma alta hipotética cadastrada em ambiente de teste, o plano do mês seguinte é integral e leva o bloco Brasil para a Âncora (vetor V4).
5. Claro e escuro passam na verificação de contraste.
