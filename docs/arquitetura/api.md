# API

Rotas do Next.js em `/api`. JSON, autenticadas por sessão (exceto `/api/auth/*` e `/api/jobs/*`). Dinheiro em centavos. Erros no formato `{ "erro": { "codigo": "...", "mensagem": "..." } }`, com mensagem em português pronta para exibir.

| Método e rota | Descrição | Regras |
|---|---|---|
| `GET /api/hoje` | Conclusão do mês, bloqueios, patrimônio, blocos, sinal, datas | RN-23, RN-25 |
| `GET /api/carteira` | Blocos, ativos, desvios, fora da estratégia, risco | RN-02, RN-11, RN-19 |
| `GET /api/posicoes` | Lista de posições | |
| `PUT /api/posicoes` | Substitui o conjunto de posições (entrada manual ou CSV já lido) | RN-13 |
| `PATCH /api/posicoes/:id` | Altera valor, classe ou preço médio | RN-13 |
| `DELETE /api/posicoes/:id` | Remove | |
| `POST /api/plano/simular` | Corpo: `{ contributionCents, modo? }`. Devolve tipo do plano, ordens calculadas, ordens executáveis, explicação, estimativa de imposto. Não grava. | RN-06 a RN-12, RN-15 |
| `POST /api/plano/concluir` | Corpo: `{ competencia, contributionCents, modo }`. Grava o fechamento. Idempotente por competência. | RN-24 |
| `GET /api/plano/fechamentos` | Meses concluídos | |
| `GET /api/plano/fechamentos/:competencia` | Um fechamento | |
| `POST /api/plano/fechamentos/:competencia/reabrir` | Reabre, com registro | RN-24 |
| `GET /api/sinais` | Estado, justificativa, histórico recente, próxima reunião, Focus, aviso de mudança no mês | RN-04, RN-20, RN-21 |
| `POST /api/sinais/simular` | Corpo: `{ changePp, data }`. Devolve estado e ordens hipotéticas. | RN-22 |
| `GET /api/evolucao` | Janela, séries em base 100, referências dos testes | RN-16 a RN-18 |
| `GET /api/aprender` | Lições e progresso | |
| `POST /api/aprender/:licao/lida` | Marca ou desmarca | |
| `GET /api/preferencias` · `PUT /api/preferencias` | Tema, aporte padrão, arredondamento | RN-09 |
| `GET /api/exportar` | CSV dos fechamentos | |
| `POST /api/jobs/selic` · `focus` · `series-mensais` · `lembrete` | Jobs; exigem `Authorization: Bearer $JOBS_SECRET` (401 sem ele ou com valor errado; 503 `jobs-nao-configurados` sem segredo de 32 caracteres ou mais). Idempotentes. | RN-21 (`selic`) |
| `GET /api/saude` | Estado do app e frescor por fonte (`source_freshness`), sem dados pessoais nem texto de erro; 503 `banco-indisponivel` sem banco | RN-23 |

## Contratos

Os esquemas Zod de entrada e saída ficam em `apps/web/src/server/contratos/` e são a fonte dos tipos usados nas telas. Exemplo da resposta de `POST /api/plano/simular`:

```json
{
  "competencia": "2026-11",
  "planType": "aporte",
  "ruleIndicatedType": "aporte",
  "outsideCalendar": false,
  "signalState": "dentro",
  "contributionCents": 500000,
  "ordens": [
    { "classe": "CDI", "bloco": "Âncora", "destino": "LCI/LCA ou Tesouro Selic", "computedCents": 260241, "executableCents": 269000 },
    { "classe": "IBOV", "bloco": "Brasil", "destino": "BOVA11", "computedCents": 185542, "executableCents": 186000 },
    { "classe": "IRFM", "bloco": "Brasil", "destino": "IRFM11", "computedCents": 44578, "executableCents": 45000 }
  ],
  "explicacao": {
    "aboveTarget": ["IB5M11", "WRLD11"],
    "addedToAnchorCents": 9639
  },
  "estimatedTaxCents": null
}
```

Resposta de `POST /api/jobs/selic` (200). `mudanca` (RN-21) é a primeira mudança depois do último ponto gravado antes da carga, ou `null`; na carga inicial é sempre `null`. Falha do SGS responde 502 `fonte-indisponivel`; falha inesperada, 500 `erro-interno`.

```json
{ "fonte": "selic", "pontos": 6247, "cobreAte": "2026-11-21", "cargaInicial": false,
  "mudanca": { "data": "2026-11-06", "valorAnterior": "15.00", "valorNovo": "14.75" } }
```

Resposta de `GET /api/saude` (200, `Cache-Control: no-store`). `fontes` lista sempre as seis fontes, nesta ordem; a fonte que nunca rodou vem com os campos `null`. Dado velho ou com erro não muda o status.

```json
{ "ok": true,
  "fontes": [
    { "fonte": "selic", "ultimoSucessoEm": "2026-11-21T23:00:04.120Z", "ultimaTentativaEm": "2026-11-22T23:00:03.900Z",
      "cobreAte": "2026-11-21", "comErro": true },
    { "fonte": "cdi", "ultimoSucessoEm": null, "ultimaTentativaEm": null, "cobreAte": null, "comErro": false }
  ] }
```

## Interfaces futuras

CLI, servidor MCP e bot usam estas mesmas rotas com chave de API de escopo limitado (Épico 8). Nenhuma delas calcula regra por conta própria.
