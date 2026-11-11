# Carteira Âncora v1

**Congelada em 04/11/2026. Acompanhamento a partir de nov/2026.**
Parâmetros oficiais: [`config/metodologia-v1.json`](../../config/metodologia-v1.json). Este documento explica; o JSON manda.

## Ideia

O CDI é a âncora: é a maior parte do dinheiro e é a régua contra a qual tudo é medido. O risco que sobra é dividido entre dois fatores que costumam andar em direções opostas: **Brasil** (juros caindo, bolsa subindo) e **Mundo** (ações globais em reais, que sobem quando o dólar sobe).

## Blocos e pesos-alvo

| Bloco (app) | Classe (config) | Peso | Índice de referência | Veículos aceitos |
|---|---|---|---|---|
| **Âncora** | `CDI` | 40% | CDI | LCI/LCA (parte estável); Tesouro Selic ou LFTS11 (parte que entra e sai com a regra) |
| **Inflação** | `IMAB5` | 20% | IMA-B 5 | B5P211 ou Tesouro IPCA+ curto |
| **Brasil** | `IBOV` | 10% | Ibovespa | BOVA11 ou IBOB11 |
| **Brasil** | `IMAB5P` | 5% | IMA-B 5+ | IB5M11 ou B5MB11 |
| **Brasil** | `IRFM` | 5% | IRF-M | IRFM11 |
| **Mundo** | `GLOBAL` | 20% | FTSE Global All Cap (VT) em reais | WRLD11 |

O bloco Brasil soma 20%.

## Regras

1. **Sinal dos juros (ciclo da Selic).** No fechamento de cada mês: se a última mudança da meta Selic foi uma **alta** e aconteceu há no máximo 2 meses, o bloco Brasil inteiro vai para a Âncora no mês seguinte. Ele volta quando a Selic completa 3 meses sem alta ou quando há um corte.
2. **Rebalanceamento integral** no fechamento de março, junho, setembro e dezembro, e sempre que o sinal muda de estado.
3. **Nos outros meses**, o aporte vai para as classes abaixo do alvo. Nada é vendido.

A definição exata de cada regra está em [`regras-de-negocio.md`](../dominio/regras-de-negocio.md) (RN-04 a RN-08).

## O que não faz parte da regra

- Não se reage no dia da decisão do Copom. A regra olha o fechamento do mês.
- Expectativas do mercado (Focus), câmbio e inflação são **termômetros**: ajudam a entender o mês, não mudam a carteira.

## Resultados de referência (testes históricos)

R$ 100 mil iniciais mais R$ 5 mil por mês. Retorno anual pela TIR, que considera a data de cada aporte.

| Período | Carteira, bruto | Carteira, após IR e taxas | CDI bruto | CDI após IR | LCI/LCA a 92% do CDI |
|---|---|---|---|---|---|
| jan/2012 a out/2026 | 12,7% | 11,3% | 10,0% | 8,8% | 9,2% |
| mai/2022 a out/2026 | 13,5% | 11,8% | 13,2% | 11,3% | 12,1% |

Pior janela de 12 meses: +3,3%. Pior mês: −4,9%.

No período curto, depois de impostos, a LCI/LCA ficou à frente (12,1% contra 11,8%). Testes históricos têm o viés de quem desenhou a regra conhecendo os dados. O que vale é o acompanhamento real.

## Divisão do risco

Com os pesos-alvo e a covariância mensal desde 2012: Âncora e Inflação respondem por cerca de 6% do risco, Brasil por cerca de 43% e Mundo por cerca de 52%. Volatilidade estimada: 3,7% ao ano. Se Brasil ou Mundo passar de cerca de 70% do risco, é sinal de revisão.

## Como a v1 é julgada

- **Régua:** LCI/LCA líquida (92% do CDI) e CDI.
- **Janela:** 36 meses, de nov/2026 a out/2029. Até lá o acompanhamento é informativo.
- **Disciplina:** resultado de poucos meses não muda a v1.

Sinais de que a hipótese falhou, para abrir uma v2:

- A carteira fica abaixo da LCI/LCA líquida na janela de 36 meses.
- Em estresse local, o bloco Mundo deixa de compensar o bloco Brasil.

## Versionamento

Qualquer mudança de peso, de classe ou de regra cria `config/metodologia-v2.json` com nova data de congelamento. O histórico da v1 continua sendo calculado com a v1 (ADR 0004).

## Origem dos números

Os testes e o script de referência vivem fora deste repositório, na base de pesquisa do autor (`backtest/acompanhamento/acompanhamento.py`). Esse script é a implementação de referência: o núcleo do app deve reproduzir as mesmas saídas (ver [`vetores-de-teste.md`](../dominio/vetores-de-teste.md)).
