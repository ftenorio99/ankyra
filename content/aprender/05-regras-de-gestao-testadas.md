---
ordem: 5
titulo: "Regras de gestão testadas"
resumo: "Quais regras táticas foram testadas e por que apenas o sinal dos juros entrou na metodologia."
---

Uma carteira com pesos fixos pode ganhar proteção extra com uma regra simples de entrada e saída? Testamos quatro ideias comuns usando apenas dados disponíveis na data de cada decisão. Apenas uma sobreviveu aos testes.

## 1. Prêmio de risco como gatilho

A ideia é sair para o CDI quando a taxa paga por títulos públicos prefixados e IPCA+ (descontada a inflação esperada do Focus) oferece pouco prêmio acima da Selic, e voltar quando o prêmio reabre.

Nos testes de 2012 a 2026, sair com prêmio abaixo de 1 ponto percentual e voltar acima de 3 pontos deixou a carteira parada no CDI em 88% do tempo, sem retorno desde 2022. Já sair apenas quando o prêmio ficava negativo entregou 10,4% ao ano desde 2012 e 12,3% desde 2022, abaixo do CDI (13,2%). Além disso, pequenas mudanças nos limites alteravam bastante o resultado.

**Veredito:** útil como leitura de contexto, mas não como gatilho automático.

## 2. Sinal dos juros (ciclo da Selic): a regra adotada

A regra olha o fechamento de cada mês na série da meta Selic:

- Se a última mudança da Selic foi uma **alta** e aconteceu há no máximo 2 meses, o bloco **Brasil** inteiro vai para a **Âncora** (CDI) no mês seguinte.
- O bloco **Brasil** volta quando a Selic completa 3 meses sem alta (primeira pausa) ou quando há um corte na taxa.

O motivo econômico é direto: o início de um ciclo de alta representa aperto monetário e costuma reprecificar os ativos domésticos para baixo. Evitar os primeiros meses de alta protege o bloco **Brasil**. Na Carteira Âncora, onde apenas o bloco **Brasil** (20%) sai de cena, a regra acrescentou cerca de +0,5 ponto percentual ao ano sobre os pesos fixos.

## 3. Reagir no dia da decisão do Copom

Testamos executar as trocas no dia seguinte à reunião do Copom em vez de esperar o fechamento do mês. O resultado foi −0,6 ponto acumulado em 15 anos (cerca de −0,04 ponto ao ano), dentro do ruído estatístico.

Na semana da primeira alta, o mercado muitas vezes repica porque o movimento já estava nos preços. O ganho da regra vem de evitar os meses seguintes do ciclo, não de acertar o dia exato — e reagir no fechamento evita giro desnecessário e imposto.

## 4. Antecipar a alta pelo boletim Focus

Testamos sair antes do Copom quando a mediana do Focus já projetava alta na reunião seguinte ou Selic 1 ponto maior em 12 meses.

| Variante (jan/2012–out/2026) | Retorno bruto | Retorno líquido |
|---|---|---|
| Sinal dos juros no fechamento do mês | 12,67% | 11,30% |
| Sinal dos juros + Focus (próxima reunião) | 12,67% | 11,26% |
| Sinal dos juros + Focus (12 meses) | 12,65% | 11,21% |
| Apenas Focus | 12,51% | 11,12% |

O Focus costuma se mover quando o Banco Central já sinalizou a alta, e a curva de juros já embute essa expectativa nos preços. Por isso, antecipar pelo Focus não melhorou o retorno líquido e fica apenas como **termômetro** informativo na tela Sinais.

## Pontos principais

- Regras devem reagir a fatos (decisão efetiva da Selic no fechamento do mês), não a previsões.
- O **sinal dos juros** protege o bloco **Brasil** nos ciclos de alta sem gerar giro excessivo.
- Focus, câmbio e inflação são termômetros de contexto e nunca alteram os pesos da carteira.
