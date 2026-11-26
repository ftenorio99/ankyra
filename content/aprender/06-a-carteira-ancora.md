---
ordem: 6
titulo: "A Carteira Âncora"
resumo: "Os quatro blocos, pesos-alvo, veículos aceitos, divisão de risco e resultados históricos da v1."
---

O CDI ancora a carteira, o risco fica dividido entre **Brasil** e **Mundo**, e o bloco **Brasil** sai para a **Âncora** durante ciclos de alta da Selic.

## Os quatro blocos e seis classes

Os parâmetros oficiais da metodologia v1 (congelada em 04/11/2026) definem os pesos-alvo abaixo:

| Bloco | Classe | Peso | Referência | Veículos aceitos |
|---|---|---|---|---|
| **Âncora** | `CDI` | 40% | CDI | LCI/LCA isentas (parte estável) + Tesouro Selic ou LFTS11 (parte tática) |
| **Inflação** | `IMAB5` | 20% | IMA-B 5 | B5P211 ou Tesouro IPCA+ curto |
| **Brasil** | `IBOV` | 10% | Ibovespa | BOVA11 ou IBOB11 |
| **Brasil** | `IMAB5P` | 5% | IMA-B 5+ | B5MB11 ou IB5M11 |
| **Brasil** | `IRFM` | 5% | IRF-M | IRFM11 |
| **Mundo** | `GLOBAL` | 20% | FTSE Global All Cap (VT) em reais | WRLD11 |

O bloco **Brasil** soma 20% no alvo. Ficaram fora da estrutura: fundos imobiliários (que respondem ao mesmo fator doméstico do bloco **Brasil**), dólar parado em caixa (substituído por ações globais) e peso alto em prefixados.

## Regras de funcionamento

1. **Sinal dos juros:** no fechamento de cada mês, se a última mudança da Selic meta foi uma alta há no máximo 2 meses, os 20% do bloco **Brasil** vão para o `CDI` no mês seguinte. Voltam após 3 meses sem alta ou num corte.
2. **Rebalanceamento integral:** ocorre no fechamento de março, junho, setembro e dezembro, e sempre que o sinal mudar de estado.
3. **Meses de aporte:** nos demais meses, o dinheiro novo vai apenas para as classes abaixo do alvo, sem vender nada.

## Equilíbrio de risco entre Brasil e Mundo

Embora os pesos em reais somem 60% em renda fixa curta (**Âncora** e **Inflação**) e 40% em risco (**Brasil** e **Mundo**), a volatilidade vem quase toda dos blocos de risco. Pela covariância mensal desde jan/2012:

- **Âncora + Inflação:** cerca de 6% do risco total.
- **Brasil:** cerca de 43% do risco total.
- **Mundo:** cerca de 52% do risco total.

A volatilidade estimada da carteira é de 3,7% ao ano. Se **Brasil** ou **Mundo** passar de cerca de 70% do risco total, é sinal de revisão da estrutura.

## Por que 20% no bloco Mundo

Testes variando o peso global de 0% a 40% mostraram que:

- Com 0% ou 10%, a carteira ficou abaixo do CDI bruto entre mai/2022 e out/2026.
- Com 20%, a carteira superou o CDI nos dois períodos testados, mantendo a pior janela de 12 meses positiva (+3,4% bruto no teste com índice global) e a pior queda mensal contida.
- Com 30% ou 40%, surgiram janelas de 12 meses negativas e quedas mensais bem maiores.

## Impostos e resultados históricos de referência

Nos ETFs da B3, o imposto de renda sobre ganho realizado na venda é de 15%. Já LCI e LCA permanecem isentas para pessoa física. Por isso, controlar vendas via aportes nos meses comuns preserva retorno.

Nos testes históricos com R$ 100.000 iniciais e R$ 5.000 por mês (retorno anual pela TIR):

| Período | Carteira bruta | Carteira após IR e taxas | CDI bruto | CDI após IR | LCI/LCA a 92% do CDI |
|---|---|---|---|---|---|
| jan/2012 a out/2026 | 12,7% | 11,3% | 10,0% | 8,8% | 9,2% |
| mai/2022 a out/2026 | 13,5% | 11,8% | 13,2% | 11,3% | 12,1% |

Pior janela de 12 meses: +3,3%. Pior mês: −4,9%. De mai/2022 a out/2026, após impostos, a LCI/LCA ficou ligeiramente à frente (12,1% contra 11,8%). O acompanhamento real a partir de nov/2026 testa se a carteira supera essa régua na janela de 36 meses.

## Pontos principais

- Quatro blocos com funções claras: base, inflação curta, risco Brasil e risco Mundo.
- Risco equilibrado quase meio a meio entre **Brasil** e **Mundo**.
- Em jan/2012–out/2026 a carteira bateu a LCI/LCA; desde 2022 empatou no líquido, o que justifica a janela de prova de 36 meses.
