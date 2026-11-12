# Glossário

Termos na forma em que aparecem na interface e no código.

| Termo | Significado |
|---|---|
| **Carteira Âncora** | A metodologia: CDI como base e régua, risco dividido entre Brasil e Mundo. |
| **Âncora** (bloco) | Parte em CDI: LCI, LCA, Tesouro Selic. 40% no alvo. |
| **Inflação** (bloco) | Títulos atrelados ao IPCA de até 5 anos (IMA-B 5). |
| **Brasil** (bloco) | Ibovespa, IPCA longo (IMA-B 5+) e prefixado (IRF-M). É o bloco que entra e sai pelo sinal dos juros. |
| **Mundo** (bloco) | Ações globais em reais. |
| **Classe** | Unidade da metodologia com peso próprio: `CDI`, `IMAB5`, `IBOV`, `IMAB5P`, `IRFM`, `GLOBAL`. |
| **Veículo** | O ativo comprado para representar uma classe (por exemplo, BOVA11 para `IBOV`). |
| **Alvo** | Peso que a classe ou o bloco deveria ter. |
| **Desvio** | Diferença entre o peso atual e o alvo, em pontos percentuais (pp). |
| **Sinal dos juros** | Regra do ciclo da Selic: diz se o bloco Brasil está **dentro** ou **fora**. |
| **Dentro / fora** | Estado do bloco Brasil. Fora: o valor dele fica na Âncora. |
| **Fechamento** | Último dia de um mês. As regras olham sempre o fechamento. |
| **Competência** | O mês a que um plano se refere, no formato `AAAA-MM`. |
| **Plano do mês** | Lista de ordens calculadas para a competência. |
| **Mês de aporte** | Mês em que só se compra, com o dinheiro novo, o que está abaixo do alvo. |
| **Rebalanceamento integral** | Mês em que se compra e vende para voltar exatamente aos pesos-alvo. |
| **Ordem** | Valor em reais a comprar (positivo) ou vender (negativo) de um veículo. |
| **Ordem executável** | Ordem depois do arredondamento e da ordem mínima. |
| **Régua** | O que a carteira precisa superar: LCI/LCA a 92% do CDI (isenta) e o CDI. |
| **Janela de avaliação** | Os 36 meses em que a v1 é julgada: nov/2026 a out/2029. |
| **Base 100** | Série que começa em 100 para comparar evoluções. |
| **Cota teórica** | Evolução da metodologia aplicada à risca. |
| **Cota real** | Evolução da carteira do usuário, descontados os aportes. |
| **TIR** | Taxa interna de retorno: retorno anual que considera a data de cada aporte. |
| **Termômetro** | Indicador só informativo (Focus, câmbio, inflação). Não muda a carteira. |
| **Focus** | Pesquisa semanal do Banco Central com as expectativas do mercado. |
| **Copom** | Comitê do Banco Central que define a meta da Selic. |
| **Divisão do risco** | Quanto cada bloco contribui para a oscilação da carteira. |
| **Fora da estratégia** | Posição do usuário que não pertence a nenhuma classe. |
| **Bloqueio** | Condição que impede gerar o plano, com explicação ao usuário. |
| **v1, v2** | Versões congeladas da metodologia. |
| **Saúde** (`/api/saude`) | Rota de verificação que responde `{ "ok": true }`. O caminho da URL é fixado em português pela story 1.1; o restante do código segue em inglês. |
