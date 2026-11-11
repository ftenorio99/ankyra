# Vetores de teste

Entradas e saídas esperadas para os testes de `packages/core`. Foram calculados com a implementação de referência da metodologia v1. **Não altere um vetor para fazer um teste passar** (ver AGENTS.md).

Valores em reais. No código, usar centavos.

## Carteira de exemplo

Usada em demonstrações e testes. É fictícia.

| Classe | Ativo de exemplo | Valor |
|---|---|---|
| `CDI` | LCI/LCA 120.000 + Tesouro Selic 60.000 | 180.000 |
| `IMAB5` | B5P211 | 95.000 |
| `IBOV` | BOVA11 | 40.000 |
| `IMAB5P` | IB5M11 | 25.000 |
| `IRFM` | IRFM11 | 22.000 |
| `GLOBAL` | WRLD11 | 110.000 |
| **Total** | | **472.000** |

Pesos atuais: Âncora 38,1%, Inflação 20,1%, Brasil 18,4%, Mundo 23,3%.

## Ordens (RN-07, RN-08)

### V1. Carteira vazia, aporte de 5.000, sinal dentro, mês de aporte

| CDI | IMAB5 | IBOV | IMAB5P | IRFM | GLOBAL |
|---|---|---|---|---|---|
| 2.000,00 | 1.000,00 | 500,00 | 250,00 | 250,00 | 1.000,00 |

### V2. Carteira de exemplo, aporte de 5.000, sinal dentro, mês de aporte

Total 477.000. Faltas: CDI 10.800, IMAB5 400, IBOV 7.700, IRFM 1.850 (soma 20.750). IMAB5P e GLOBAL estão acima do alvo.

| | CDI | IMAB5 | IBOV | IMAB5P | IRFM | GLOBAL |
|---|---|---|---|---|---|---|
| RN-08 | 2.602,41 | 96,39 | 1.855,42 | 0,00 | 445,78 | 0,00 |
| RN-09 (mín. 100, múltiplo 10) | 2.690,00 | 0,00 | 1.860,00 | 0,00 | 450,00 | 0,00 |

Explicação esperada (RN-12): IB5M11 e WRLD11 acima do alvo; valores abaixo de R$ 100 somados à Âncora.

### V3. Carteira de exemplo, aporte de 5.000, sinal dentro, rebalanceamento integral

| CDI | IMAB5 | IBOV | IMAB5P | IRFM | GLOBAL |
|---|---|---|---|---|---|
| +10.800,00 | +400,00 | +7.700,00 | −1.150,00 | +1.850,00 | −14.600,00 |

Soma: 5.000. RN-09 não altera (já são múltiplos de 10; a ordem mínima não se aplica ao rebalanceamento integral).

### V4. Carteira de exemplo, aporte de 5.000, sinal **fora**, rebalanceamento integral

Pesos efetivos (RN-05): CDI 0,60, IMAB5 0,20, GLOBAL 0,20, classes do bloco Brasil 0.

| CDI | IMAB5 | IBOV | IMAB5P | IRFM | GLOBAL |
|---|---|---|---|---|---|
| +106.200,00 | +400,00 | −40.000,00 | −25.000,00 | −22.000,00 | −14.600,00 |

Soma: 5.000. O bloco Brasil inteiro (87.000) vai para a Âncora.

### V5. Carteira de exemplo, aporte de 5.000, sinal **fora**, mês de aporte

Faltas: CDI 106.200, IMAB5 400 (soma 106.600).

| | CDI | IMAB5 | IBOV | IMAB5P | IRFM | GLOBAL |
|---|---|---|---|---|---|---|
| RN-08 | 4.981,24 | 18,76 | 0,00 | 0,00 | 0,00 | 0,00 |
| RN-09 | 5.000,00 | 0,00 | 0,00 | 0,00 | 0,00 | 0,00 |

Este caso só ocorre se o usuário não executou o rebalanceamento da virada de estado; em operação normal a mudança de estado gera rebalanceamento integral (RN-06).

### V6. Aporte zero, mês de aporte

Todas as ordens são 0.

### Propriedades (testes por propriedade)

- A soma das ordens é sempre igual ao aporte (RN-07, RN-08 e RN-09).
- No mês de aporte nenhuma ordem é negativa.
- No rebalanceamento integral, `atual + ordem = w × total` para toda classe (antes de RN-09).
- Com o sinal fora, nenhuma classe do bloco Brasil recebe compra.

## Sinal dos juros (RN-04)

| # | Última mudança da Selic | Variação | Mês avaliado | n | Estado |
|---|---|---|---|---|---|
| S1 | nenhuma na série | | qualquer | | dentro |
| S2 | 19/06/2025 | +0,25 | 2025-06 | 0 | **fora** |
| S3 | 19/06/2025 | +0,25 | 2025-07 | 1 | **fora** |
| S4 | 19/06/2025 | +0,25 | 2025-08 | 2 | **fora** |
| S5 | 19/06/2025 | +0,25 | 2025-09 | 3 | dentro |
| S6 | 17/09/2026 | −0,25 | 2026-10 | 1 | dentro |
| S7 | 17/09/2026 (alta hipotética em 10/12/2026) | | 2026-11 | 2 | dentro (a mudança de dezembro é posterior ao mês avaliado) |
| S8 | 10/12/2026 (hipotética) | +0,25 | 2026-12 | 0 | **fora** |
| S9 | alta em 10/12/2026 seguida de corte em 28/01/2027 (hipotéticos) | −0,25 | 2027-01 | 0 | dentro |

S6 é o estado real usado no plano de nov/2026: bloco Brasil dentro.

## Tipo do plano (RN-06)

| # | `fim` | estado(fim − 1) | estado(fim) | Plano de `alvo` |
|---|---|---|---|---|
| T1 | 2026-10 | dentro | dentro | aporte (nov/2026) |
| T2 | 2026-11 | dentro | dentro | aporte (dez/2026) |
| T3 | 2026-12 | dentro | dentro | **integral** (jan/2027), por calendário |
| T4 | 2027-01 | dentro | fora | **integral** (fev/2027), por mudança de estado |
| T5 | 2027-02 | fora | fora | aporte |
| T6 | 2027-03 | fora | fora | **integral**, por calendário |

## Desvio (RN-11), carteira de exemplo, sinal dentro

| Bloco | Atual | Alvo | Texto |
|---|---|---|---|
| Âncora | 38,1% | 40% | −1,9 pp |
| Inflação | 20,1% | 20% | no alvo |
| Brasil | 18,4% | 20% | −1,6 pp |
| Mundo | 23,3% | 20% | +3,3 pp |

## Séries em base 100 (RN-16)

O vetor dourado é gerado pelo script de referência com dados reais e fica em `packages/core/test/fixtures/` (story 2.5): retornos mensais por classe desde 2012, série diária da Selic e a cota esperada mês a mês. Critério: diferença máxima de 1e-9 na cota. Números de conferência: TIR de 12,7% a.a. (jan/2012 a out/2026) e 13,5% a.a. (mai/2022 a out/2026), com R$ 100 mil iniciais e R$ 5 mil mensais.

## Janela (RN-18)

| Último mês fechado | Mês da janela |
|---|---|
| 2026-10 | 1 (nov/2026 em andamento) |
| 2026-11 | 2 |
| 2029-10 | 36 (limite) |
