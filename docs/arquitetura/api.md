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
| `POST /api/plano/simular` | Corpo: `{ aporteCentavos, modo? }`. Devolve tipo do plano, ordens calculadas, ordens executáveis, explicação, estimativa de imposto. Não grava. | RN-06 a RN-12, RN-15 |
| `POST /api/plano/concluir` | Corpo: `{ competencia, aporteCentavos, modo }`. Grava o fechamento. Idempotente por competência. | RN-24 |
| `GET /api/plano/fechamentos` | Meses concluídos | |
| `GET /api/plano/fechamentos/:competencia` | Um fechamento | |
| `POST /api/plano/fechamentos/:competencia/reabrir` | Reabre, com registro | RN-24 |
| `GET /api/sinais` | Estado, justificativa, histórico recente, próxima reunião, Focus, aviso de mudança no mês | RN-04, RN-20, RN-21 |
| `POST /api/sinais/simular` | Corpo: `{ variacaoPp, data }`. Devolve estado e ordens hipotéticas. | RN-22 |
| `GET /api/evolucao` | Janela, séries em base 100, referências dos testes | RN-16 a RN-18 |
| `GET /api/aprender` | Lições e progresso | |
| `POST /api/aprender/:licao/lida` | Marca ou desmarca | |
| `GET /api/preferencias` · `PUT /api/preferencias` | Tema, aporte padrão, arredondamento | RN-09 |
| `GET /api/exportar` | CSV dos fechamentos | |
| `POST /api/jobs/selic` · `focus` · `series-mensais` · `lembrete` | Jobs; exigem `Authorization: Bearer $JOBS_SECRET` | |
| `GET /api/saude` | Estado do app e frescor por fonte, sem dados pessoais | |

## Contratos

Os esquemas Zod de entrada e saída ficam em `apps/web/src/server/contratos/` e são a fonte dos tipos usados nas telas. Exemplo da resposta de `POST /api/plano/simular`:

```json
{
  "competencia": "2026-11",
  "tipoPlano": "aporte",
  "tipoIndicadoPelaRegra": "aporte",
  "foraDoCalendario": false,
  "estadoSinal": "dentro",
  "aporteCentavos": 500000,
  "ordens": [
    { "classe": "CDI", "bloco": "Âncora", "destino": "LCI/LCA ou Tesouro Selic", "calculadaCentavos": 260241, "executavelCentavos": 269000 },
    { "classe": "IBOV", "bloco": "Brasil", "destino": "BOVA11", "calculadaCentavos": 185542, "executavelCentavos": 186000 },
    { "classe": "IRFM", "bloco": "Brasil", "destino": "IRFM11", "calculadaCentavos": 44578, "executavelCentavos": 45000 }
  ],
  "explicacao": {
    "acimaDoAlvo": ["IB5M11", "WRLD11"],
    "somadoNaAncoraCentavos": 9639
  },
  "impostoEstimadoCentavos": null
}
```

## Interfaces futuras

CLI, servidor MCP e bot usam estas mesmas rotas com chave de API de escopo limitado (Épico 8). Nenhuma delas calcula regra por conta própria.
