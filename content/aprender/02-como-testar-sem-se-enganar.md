---
ordem: 2
titulo: "Como testar sem se enganar"
resumo: "Os cuidados para validar uma metodologia sem viés de retrospectiva, medindo janela móvel e TIR."
---

Quase toda estratégia parece convincente quando avaliada apenas no período usado para desenhá-la. Para evitar autoengano, a Carteira Âncora segue regras rígidas de teste e acompanhamento.

## Separe o desenho da prova

Uma regra criada olhando um intervalo histórico só é validada de verdade em um período posterior, fora da amostra de desenho.

Os parâmetros da Carteira Âncora v1 foram definidos com base nos dados de 2012 a 2026. Por isso, a metodologia foi congelada em 04/11/2026. A prova real começa no acompanhamento a partir de nov/2026, sem ajustes oportunistas pelo caminho.

## Evite informação do futuro

O viés de retrospectiva acontece quando uma simulação usa um dado que o investidor ainda não conhecia na data da decisão. Exemplos comuns incluem classificar recessões usando datações publicadas anos depois ou identificar picos de inflação que só ficam claros após a virada.

Na Carteira Âncora, o **sinal dos juros** olha apenas a série da Selic disponível até o fechamento do mês e só altera os pesos a partir do mês seguinte.

## Olhe janelas móveis, não só o acumulado

Um gráfico acumulado desde o primeiro dia depende muito da data de entrada. A **janela móvel de 36 meses** simula quem começou em cada mês da série e permaneceu três anos investido.

Se uma carteira ganha no acumulado total, mas perde do CDI na metade das janelas de 36 meses, o resultado foi concentrado em poucos episódios e não oferece consistência.

## Meça pela TIR quando há aportes

Existem duas métricas complementares na tela Evolução:

- **Cota teórica:** mede o retorno puro da metodologia, sem considerar quando o dinheiro entrou.
- **TIR (taxa interna de retorno):** mede quanto o seu dinheiro realmente rendeu, levando em conta a data e o valor de cada aporte.

Para quem aporta todo mês, a TIR reflete a experiência real. Se a maior parte dos aportes ocorrer antes de um período ruim, a TIR fica abaixo da cota.

## Use fontes oficiais e compare com o simples

Todos os parâmetros e séries da metodologia vêm de fontes públicas oficiais:

- **CDI, Selic meta, IPCA e câmbio PTAX:** séries do Banco Central.
- **IMA-B 5, IMA-B 5+ e IRF-M:** índices da Anbima no último dia útil do mês.
- **Ibovespa e ações globais:** fechamentos de mercado correspondentes aos índices de referência.

Além disso, qualquer estratégia precisa provar valor contra alternativas simples: 100% CDI, LCI/LCA a 92% do CDI, pesos iguais entre os mesmos ativos e um único índice de referência como o IMA-B 5.

## Desconfie de parâmetros sensíveis

Se mudar um número de 2 para 3 meses ou de 10% para 12% derruba o resultado, a regra provavelmente está ajustada ao ruído passado. Regras robustas sobrevivem a pequenas variações com comportamento parecido.

## Pontos principais

- O teste honesto da v1 começa após o congelamento em nov/2026, em janelas de 36 meses.
- Sinais devem usar apenas dados disponíveis no fechamento do mês.
- Janelas móveis, TIR com aportes e comparação com LCI/LCA evitam ilusões de backtest.
