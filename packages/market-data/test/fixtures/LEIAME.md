# Fixtures das fontes de mercado (SPEC-24)

Respostas reais das fontes, gravadas uma vez, em 2026-11-22. Os testes rodam
sem rede e leem estes arquivos; nenhum teste chama a fonte de verdade.

## SGS mensal

- `sgs-4391-2025-10-2026-11-22.json` (CDI acumulado no mês, %) e
  `sgs-3696-2025-10-2026-11-22.json` (PTAX de fim de mês, no dia 1º):
  ```
  curl -s -A "<User-Agent de navegador>" "https://api.bcb.gov.br/dados/serie/bcdata.sgs.4391/dados?formato=json&dataInicial=01/10/2025&dataFinal=22/11/2026"
  ```
  (o mesmo para `3696`).
- `sgs-13522-2025-10-2026-11-22.json` (IPCA acumulado em 12 meses, %, no dia
  1º; SPEC-58), gravado em 2026-11-25 com o mesmo comando para `13522` e a mesma
  janela.

## Yahoo (candles mensais)

- `yahoo-bvsp-2025-10-2026-11-22.json` (`^BVSP`) e `yahoo-vt-2025-10-2026-11-22.json` (`VT`):
  ```
  curl -s -A "<User-Agent de navegador>" "https://query1.finance.yahoo.com/v8/finance/chart/%5EBVSP?interval=1mo&period1=<2025-10-01 00:00 SP em s>&period2=<2026-11-23 00:00 SP em s>"
  ```
  Inclui o candle parcial de 2026-11, que o cliente deve descartar.

## Anbima (IMA)

- `anbima-AAAA-MM-DD.csv`: uma resposta por data candidata a fechamento de cada
  competência de 2025-10 a 2026-10 (último dia do mês, recuando até 10 dias,
  só dias úteis). Respostas sem dado (feriados) têm 46 bytes.
  ```
  curl -s -A "<User-Agent de navegador>" -X POST "https://www.anbima.com.br/informacoes/ima/ima-sh-down.asp" \
    --data-urlencode "Tipo=" --data-urlencode "DataRef=" --data-urlencode "Pai=ima" \
    --data-urlencode "escolha=2" --data-urlencode "Idioma=PT" --data-urlencode "saida=csv" \
    --data-urlencode "Dt_Ref_Ver=AAAAMMDD" --data-urlencode "Dt_Ref=dd/mm/aaaa" -o anbima-AAAA-MM-DD.csv
  ```
  O CSV é gravado como veio (Latin-1).

## Conferência de `dados_v1.csv`

- Os testes de paridade (CA2) comparam os valores calculados com
  `packages/core/test/fixtures/dados_v1.csv`, sem alterá-lo.
