# Fontes de dados

Todas públicas e sem chave. Implementadas em `packages/market-data`, com validação por esquema, tempo limite de 30 s, três tentativas com espera crescente e cabeçalho `User-Agent` de navegador.

## Banco Central: SGS

`GET https://api.bcb.gov.br/dados/serie/bcdata.sgs.{código}/dados?formato=json&dataInicial=dd/mm/aaaa&dataFinal=dd/mm/aaaa`

Resposta: lista de `{ "data": "dd/mm/aaaa", "valor": "13.75" }`. Consultas de série diária aceitam no máximo 10 anos por chamada: dividir o intervalo.

| Série | Código | Uso |
|---|---|---|
| Meta Selic (diária) | 432 | **Sinal dos juros (RN-04).** Única fonte crítica. |
| CDI acumulado no mês (%) | 4391 | Régua e classe `CDI` |
| Dólar PTAX, fim de mês | 3696 | Conversão da classe `GLOBAL`; termômetro |
| IPCA em 12 meses | 13522 | Termômetro |

O job `POST /api/jobs/series-mensais` grava o retorno mensal da PTAX (classe `USD`) em `monthly_returns` e o próprio nível dela (`USD_BRL`) em `market_indicators`; o IPCA em 12 meses (`IPCA_12M`) vai, como vem, só para `market_indicators`, pela fonte `ipca`. Os dois pontos vêm datados no dia 1º da competência. O IPCA é percentual e pode ser negativo: a validação aceita valores maiores que −100, como o CDI; a PTAX precisa ser maior que zero. O IPCA do mês anterior costuma sair depois do dia 6; até lá, o IPCA fica um mês atrás do câmbio, e a tela mostra o mês de cada número.

## Banco Central: Focus (Olinda)

`GET https://olinda.bcb.gov.br/olinda/servico/Expectativas/versao/v1/odata/ExpectativasMercadoSelic?$filter=baseCalculo eq 0&$orderby=Data desc&$top=40&$format=json&$select=Data,Reuniao,Mediana`

`Reuniao` tem a forma `R8/2026`. Usar a pesquisa mais recente: a primeira reunião futura ("próxima") e a oitava à frente ("cerca de 12 meses"). Só informativo (RN-20).

Os parâmetros vão codificados com `%20` no lugar do espaço: o Olinda responde 400 quando o espaço vem como `+`. `Data` vem como `AAAA-MM-DD` e `Mediana` como número JSON com até quatro casas decimais (`13.75`, `11.125`); o cliente a grava como texto com quatro casas (`13.7500`, `11.1250`). A resposta lista só reuniões futuras, cerca de 16 por pesquisa.

## Anbima: índices IMA

`POST https://www.anbima.com.br/informacoes/ima/ima-sh-down.asp`
Corpo (formulário): `Tipo=&DataRef=&Pai=ima&escolha=2&Idioma=PT&saida=csv&Dt_Ref_Ver=20261026&Dt_Ref=dd/mm/aaaa`

Resposta em CSV, codificação Latin-1, separador `;`, números no formato brasileiro. Linhas de interesse: `IRF-M`, `IMA-B 5`, `IMA-B 5+`; a terceira coluna é o número-índice. Para o fechamento do mês, tentar o último dia útil e recuar até 10 dias. Retorno mensal: variação do número-índice entre fechamentos.

## Yahoo Finance

`GET https://query1.finance.yahoo.com/v8/finance/chart/{código}?period1=…&period2=…&interval=1mo`

| Código | Campo | Uso |
|---|---|---|
| `^BVSP` | `close` | Classe `IBOV` |
| `VT` | `adjclose` (com dividendos) | Classe `GLOBAL`, em dólar |

Retorno de `GLOBAL` em reais: `(1 + retorno do VT) × (1 + variação da PTAX) − 1`.

## Calendário do Copom

Não há API estável. Mantido à mão em `config/copom.json` (lista de datas de reunião), revisado todo dezembro com o calendário publicado pelo Banco Central.

## Criticidade

| Fonte | Se falhar |
|---|---|
| Selic (432) | **Bloqueia** o plano se não cobrir o fechamento (RN-23) |
| CDI, Anbima, Yahoo, PTAX | Evolução mostra a série até o último mês disponível |
| Focus, IPCA | Seção informativa mostra a data do último dado |

## Cotações de ativos

No MVP o usuário informa o **valor** de cada posição, então o app não precisa de cotações. Com a sincronização por Open Finance os valores vêm da instituição. Cotação em tempo real não é requisito.

## Carga inicial

A história desde 2012 (retornos mensais e Selic diária) é carregada uma vez a partir dos arquivos da base de pesquisa do autor (`dados_v1.csv`, `selic_meta_diaria.csv`), versionados em `packages/core/test/fixtures/`. O comando `npm run dados:semente` lê os arquivos dali, sem cópia, e grava as séries em `monthly_returns` (`source = seed`) e `selic_target`, sem sobrescrever linhas que os jobs já gravaram. Depois disso, só incrementos.
