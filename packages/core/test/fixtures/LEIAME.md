# Fixtures da implementação de referência

Arquivos usados por `packages/core/test/tracking.test.ts` para provar que a cota teórica do núcleo coincide com a da implementação de referência (ADR 0003, SPEC-18). Não altere estes arquivos para fazer um teste passar: o teste confere o SHA-256 de cada um contra a lista abaixo.

## Origem

| Arquivo                 | Origem                                                                                                                                                                                                                      |
| ----------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `dados_v1.csv`          | Repositório privado do autor `ftenorioinkluziva/kb-vault`, `paridade-risco/backtest/acompanhamento/`, commit `d9e3d5a` (2026-11-09). Retornos mensais por classe, em fração, de jan/2012 a out/2026.                        |
| `selic_meta_diaria.csv` | Mesmo repositório, pasta e commit. Meta Selic diária (BCB/SGS 432), em % a.a., desde 2010-01-01.                                                                                                                            |
| `cota_referencia.csv`   | Gerado em 2026-11-16 pelo `gerar_cota.py` publicado na issue #18, que usa o `simular` do script de referência (`acompanhamento.py`, mesmo commit) sobre os dois arquivos acima; o conteúdo saiu do comentário da issue #18. |

A cota cobre dois cenários, com R$ 100 mil iniciais e R$ 5 mil mensais até 2026-10: início em 2012-01 (178 meses) e em 2022-05 (54 meses). Colunas: `inicio,mes,patrimonio,cota,bloco_brasil_fora`.

Ambiente da geração da cota: Python 3.14.4, pandas 3.1.1, numpy 2.5.5. Conferência da referência: TIR de 12,6929% a.a. (2012-01) e 13,5389% a.a. (2022-05).

## SHA-256

```text
1b6669c895fa7e91b5a167ee295d87c416656890eaa5982b22efaee3683d6ed2  dados_v1.csv
e459508066f1e79961fd3fb6c65f4fa9a76a57e3b9d7f658845922eacee21588  selic_meta_diaria.csv
3917e1658eb6cb55e98e4edcfad0ee0cacfede0f344670fa1b5828e161d37a60  cota_referencia.csv
9d04558ca611a544785208f8ed5773552e15035768f661d4bcb0954d97d71b41  acompanhamento.py (script de referência, fora deste repositório)
```
