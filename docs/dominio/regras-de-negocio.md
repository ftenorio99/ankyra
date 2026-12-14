# Regras de negócio

Cada regra tem um identificador `RN-xx`. Código e testes citam o identificador. A implementação fica em `packages/core`, sem efeitos colaterais.

Notação: `fim` é o último mês fechado (competência `AAAA-MM`); `alvo` é `fim + 1`, o mês para o qual o plano é gerado.

## Metodologia

### RN-01 Pesos-alvo
Os pesos por classe vêm de `target_weights` na metodologia ativa. A soma é 1. Para a v1: `CDI 0,40 · IMAB5 0,20 · IBOV 0,10 · IMAB5P 0,05 · IRFM 0,05 · GLOBAL 0,20`.

### RN-02 Blocos
A interface agrupa classes em blocos:

| Bloco | Classes |
|---|---|
| Âncora | `CDI` |
| Inflação | `IMAB5` |
| Brasil | as classes de `brazil_block`: `IBOV`, `IMAB5P`, `IRFM` |
| Mundo | `GLOBAL` |

Valor e peso de um bloco são a soma das suas classes.

### RN-03 Competência
O plano do mês `alvo` é calculado com os dados fechados de `fim`. Ele fica disponível nos primeiros dias úteis de `alvo`, quando a série da Selic cobre todo o mês `fim`.

### RN-04 Sinal dos juros (estado do ciclo)
Entrada: série diária da meta Selic (BCB/SGS 432) e o mês `m`.

1. `mudanças` = dias em que o valor difere do dia anterior, com data até o último dia de `m`.
2. Sem mudanças: estado **dentro**.
3. `ult` = a mudança mais recente; `n` = número de meses entre o mês de `ult` e `m` (mesmo mês = 0).
4. Estado **fora** se a variação de `ult` é positiva **e** `n ≤ 2`. Caso contrário, **dentro**.

`estado(fim)` vale para o mês `alvo`. Consequências: uma alta tira o bloco Brasil por até três fechamentos (n = 0, 1, 2); um corte devolve o bloco no fechamento do próprio mês; mudanças depois do último dia de `fim` são ignoradas até o fechamento seguinte.

A data da mudança é a da série (o dia em que a nova meta passa a valer), não a do anúncio.

### RN-05 Pesos efetivos
Se o estado é **fora**: o peso de `CDI` recebe a soma dos pesos do bloco Brasil e as classes do bloco Brasil ficam com peso 0. Se **dentro**: pesos de RN-01.

### RN-06 Mês de rebalanceamento integral
O plano de `alvo` é de rebalanceamento integral quando:

- `fim` é março, junho, setembro ou dezembro; **ou**
- `estado(fim) ≠ estado(fim − 1)`.

Nos demais meses o plano é de **aporte**. Na interface: "rebalanceamento no fechamento de dezembro" significa o plano gerado no início de janeiro.

## Plano do mês

Entradas: valor atual por classe (`atual`), `aporte ≥ 0`, pesos efetivos `w` (RN-05), tipo do plano (RN-06).
`total = soma(atual) + aporte` e `meta[c] = w[c] × total`.

### RN-07 Ordens no rebalanceamento integral
`ordem[c] = meta[c] − atual[c]`. Positivo é compra, negativo é venda. A soma das ordens é igual ao aporte.

### RN-08 Ordens no mês de aporte
`falta[c] = max(0, meta[c] − atual[c])`.
Se `soma(falta) > 0`: `ordem[c] = falta[c] / soma(falta) × aporte`. Senão: `ordem[c] = w[c] × aporte`.
Nunca há venda. A soma das ordens é igual ao aporte.

### RN-09 Ordens executáveis (arredondamento)
Aplica-se depois de RN-07 ou RN-08, para chegar a valores práticos. Parâmetros nas preferências do usuário, com os padrões abaixo.

1. No mês de aporte, ordem de classe que não seja `CDI` menor que a **ordem mínima** (padrão R$ 100) é zerada.
2. Ordens das classes que não sejam `CDI` são arredondadas ao **múltiplo** mais próximo (padrão R$ 10).
3. A ordem de `CDI` é o resíduo: `aporte − soma(demais ordens)`. Assim a soma continua igual ao aporte.
4. A interface informa quando valores pequenos foram somados à Âncora.

RN-07 e RN-08 são a definição da metodologia; RN-09 é conveniência do app e pode ser desligada (múltiplo 0,01 e mínimo 0).

### RN-10 Rebalanceamento fora do calendário
O usuário pode pedir rebalanceamento integral em mês de aporte. O app calcula por RN-07, avisa que está fora do calendário e mostra a estimativa de imposto (RN-15). O registro do mês guarda que foi uma escolha manual.

### RN-11 Desvio
`desvio[c] = atual[c]/soma(atual) − w[c]`, em pontos percentuais. A interface mostra "no alvo" quando `|desvio| < 0,5 pp`.

### RN-12 Explicação das ordens
Para cada plano o app deve conseguir dizer, em texto: quais classes estão acima do alvo (não recebem aporte e não são vendidas no mês de aporte) e o que foi somado à Âncora por RN-09.

## Posições

### RN-13 Mapeamento de ativos
Cada posição do usuário pertence a uma classe ou fica **fora da estratégia**. Mapeamento padrão por código:

| Classe | Códigos e tipos aceitos |
|---|---|
| `CDI` | LCI, LCA, Tesouro Selic, LFTS11, CDB com liquidez diária |
| `IMAB5` | B5P211, Tesouro IPCA+ com vencimento em até 5 anos |
| `IBOV` | BOVA11, IBOB11 |
| `IMAB5P` | IB5M11, B5MB11 |
| `IRFM` | IRFM11 |
| `GLOBAL` | WRLD11 |

Posições fora da estratégia aparecem à parte e não entram em `atual`. O usuário pode mapear manualmente qualquer posição.

### RN-14 Validade das posições
O plano usa as posições mais recentes. Se a última atualização tem mais de 7 dias, o app pede confirmação antes de gerar ordens.

### RN-15 Estimativa de imposto
Só informativa. Venda de ETF: 15% sobre `valor vendido × (1 − preço médio / preço atual)`, quando positivo. LCI e LCA: isentas. Demais títulos: sem estimativa; o app diz que não calcula.

## Acompanhamento

### RN-16 Séries em base 100
Base 100 no fechamento do mês anterior a `tracking_start` (para a v1, out/2026).

- **Metodologia:** cota teórica mensal: a carteira rende com os pesos em vigor, recebe o aporte nos pesos efetivos, e é rebalanceada conforme RN-06.
- **CDI:** produto acumulado de `1 + CDI do mês`.
- **LCI 92%:** produto acumulado de `1 + 0,92 × CDI do mês`.

### RN-17 Resultado real do usuário
Com o valor da carteira no fechamento de cada mês e os aportes líquidos do mês (considerados no fim do mês):
`retorno do mês = (valor final − aporte líquido) / valor inicial − 1`. A cota real acumula esses retornos em base 100. A tela mostra a cota real ao lado da teórica.

### RN-18 Janela de avaliação
36 meses a partir de `tracking_start`: nov/2026 a out/2029. `mês atual da janela = meses fechados desde o início + 1`, limitado a 36. Antes do fim da janela o app trata o resultado como informativo.

### RN-19 Divisão do risco
Contribuição de risco da classe `i`: `w[i] × (Σw)[i] / (wᵀ Σ w)`, com `Σ` a covariância dos retornos mensais desde jan/2012. Agrupa-se por bloco (Âncora e Inflação juntas). Aviso quando Brasil ou Mundo passa de 70%.
Primeira versão: valores de referência da v1 (6%, 43%, 52%; volatilidade 3,7% a.a.), marcados como "com os pesos-alvo". O cálculo com os pesos atuais do usuário é story posterior.

## Sinais informativos

### RN-20 Termômetros nunca operam
Expectativas do Focus, câmbio e inflação são exibidos como contexto. Nenhum deles altera pesos, estado ou ordens.

### RN-21 Mudança da Selic dentro do mês
Se a série da Selic muda depois do último dia de `fim`, a tela Sinais avisa que houve mudança e que a regra será reavaliada no próximo fechamento. O plano do mês corrente não muda.

### RN-22 Simulação
A tela Sinais pode simular "e se houver alta na próxima reunião": aplica RN-04 a RN-07 com uma mudança hipotética e mostra quanto iria do bloco Brasil para a Âncora. Simulação nunca é gravada.

## Operação

### RN-23 Bloqueios do plano
O plano não é gerado, e a tela Hoje diz o porquê, quando:

| Bloqueio | Condição |
|---|---|
| Sem posições | Nenhuma posição informada |
| Juros desatualizados | A série da Selic não cobre o último dia de `fim` |
| Mês já concluído | Existe fechamento para `alvo` |

Posições antigas (RN-14) e posições não mapeadas geram aviso, não bloqueio.

### RN-24 Fechamento do mês
Ao marcar o mês como concluído, o app grava um registro imutável com: competência, versão da metodologia, estado do sinal e sua justificativa (data e variação da última mudança), tipo do plano, posições usadas, aporte, ordens calculadas e ordens executáveis. Um mês concluído só é reaberto por ação explícita, que fica registrada.

### RN-25 Frase da tela Hoje
A conclusão é montada a partir do plano:

| Situação | Frase |
|---|---|
| Aporte, sem vendas | "Aplicar R$ X. Nenhuma venda." |
| Rebalanceamento integral | "Rebalancear a carteira. N ordens." |
| Sinal mudou para fora | "Levar o bloco Brasil para a Âncora." |
| Sinal mudou para dentro | "Recompor o bloco Brasil." |
| Mês concluído | "Mês concluído. Nada a fazer." |
| Bloqueado | A frase do bloqueio (RN-23) |

## Saúde financeira

Regras do épico 9 (ADR 0011). Os números abaixo são os valores iniciais, trazidos do sistema anterior; mudar um deles é decisão do autor, registrada aqui. Nenhuma destas regras altera o plano (RN-07 a RN-10) nem a metodologia: elas só informam (ADR 0008).

### RN-26 Caixa disponível
O caixa disponível é a soma dos saldos das contas de depósito (conta corrente e conta de pagamento) vindas do Open Finance, usando o saldo disponível quando a instituição o informa e o saldo contábil quando não. Conta com saldo negativo entra com o valor negativo; o total nunca fica abaixo de zero. Contas de cartão de crédito não entram. Saldo sincronizado há mais de 7 dias (o mesmo limite de RN-14) é mostrado com a data e não alimenta o aporte sugerido (RN-27).

### RN-27 Aporte sugerido
`aporte sugerido = max(0, caixa disponível (RN-26) − reserva − obrigações próximas (RN-28))`, em centavos, arredondado para baixo ao real inteiro. A reserva é um valor fixo das preferências (padrão R$ 0). Enquanto não houver dados de obrigações, o termo vale zero e a tela diz que obrigações não foram consideradas. A sugestão só preenche o campo do aporte quando o usuário a aceita; nunca substitui um valor digitado e não muda o cálculo das ordens.

### RN-28 Obrigações próximas
Uma obrigação é a fatura a vencer de um cartão (a última fatura fechada, com o valor ainda devido; não o limite usado, que inclui parcelas futuras) ou a próxima parcela de um empréstimo. Fatura zerada ou já paga não é obrigação. O estado depende do vencimento, contado em dias corridos no fuso `America/Sao_Paulo`:

| Estado | Condição |
|---|---|
| Vencida | Vencimento antes de hoje e valor maior que zero |
| Próxima | Vencimento entre hoje e hoje + 30 dias |
| Futura | Vencimento depois de hoje + 30 dias |
| Sem data | A instituição não informou o vencimento |

As obrigações próximas de RN-27 são a soma das vencidas e das próximas com valor conhecido. Uma fatura vencida sem pagamento registrado tem valor desconhecido, porque a instituição pode só registrar o pagamento no fechamento seguinte: continua vencida, fica fora da soma e deixa as obrigações incompletas. Com pagamento parcial registrado, o restante continua devido. Obrigação vinda de cartões ou empréstimos sincronizados há mais de 7 dias (o limite de RN-26), ou de conexão cuja última coleta desse recurso não foi autorizada, é mostrada com a data, fica fora da soma e deixa as obrigações incompletas, como o caixa antigo fica fora do aporte (decisão da SPEC-118). Uma coleta com falha não tira a obrigação da soma: os dados anteriores valem até completarem 7 dias, porque a coleta diária e o webhook tentam de novo.

### RN-29 Fluxo de caixa do mês
Entradas e saídas da competência corrente (`AAAA-MM`) somam só as transações lançadas nas contas de depósito; pendentes, canceladas e recusadas ficam de fora. Compras no cartão não entram (o pagamento da fatura já é a saída), e transferências entre contas do próprio usuário, quando a instituição as identifica pela categoria de mesma titularidade, também não. Transferência para terceiros conta normalmente. Resultado do mês = entradas − saídas. Quando todas ou a maioria das transações lançadas do mês vêm sem categoria, as transferências próprias não são reconhecidas, e o mês informa isso junto com os totais.

### RN-30 Estado da saúde financeira e alertas
Os alertas são fatos, nunca recomendações (`linguagem-e-avisos.md`):

| Alerta | Condição | Gravidade |
|---|---|---|
| Caixa não cobre as obrigações | Caixa disponível < obrigações próximas | Alta |
| Liquidez não calculada | Falta saldo, ou valor de alguma obrigação vencida ou próxima, ou alguma delas vem de dados antigos ou não atualizados (RN-28) | Média |
| Saídas maiores que entradas | Resultado do mês (RN-29) < 0 | Média |
| Cartão com uso alto | Limite usado ≥ 80% do limite em algum cartão | Média |
| Parcelas pesam nas entradas | Soma das parcelas mensais ≥ 30% das entradas do mês | Média |
| Empréstimo com dados incompletos | Empréstimo sem saldo devedor, parcela ou vencimento | Média |
| Fatura a vencer | Alguma obrigação de cartão no estado "próxima" | Informativa |
| Mês sem categorias | A maioria das transações lançadas do mês corrente veio sem categoria (RN-29): transferências entre contas próprias podem estar somadas | Informativa |

O estado é **Incompleto** quando não há conta de depósito sincronizada; senão **Atenção** com algum alerta alto ou médio, e **Estável** nos demais casos (alertas informativos não mudam o estado). Incompleto vem antes de Atenção porque, sem conta de depósito, "Liquidez não calculada" sempre aparece. Os alertas do mês usam o mês corrente; "Caixa não cobre" vale também com obrigações incompletas, porque o total conhecido já é um piso. Os alertas aparecem do mais grave ao informativo e, na mesma gravidade, na ordem da tabela. O "Mês sem categorias" e a regra de frescor das obrigações entraram na SPEC-118.
