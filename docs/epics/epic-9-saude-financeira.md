# EPIC-9: Saúde financeira

**Estado:** concluído (em produção desde 14/12/2026; falta conferir a tela Finanças após uma sincronização real com a Pluggy) · **Fase:** Saúde financeira · **Depende de:** Épico 7

## Objetivo
Mostrar, a partir das mesmas conexões de Open Finance, quanto há em caixa, o que vence nos próximos dias e como foi o mês, e usar o saldo para sugerir o aporte do plano. Tornar visível, e reprocessável, o evento do webhook que falhar.

Decisão de escopo: ADR 0011. Regras: RN-26 a RN-30. Requisitos: RF-27 e RF-70 a RF-75.

## Stories
| ID | Story | Issue | Depende de |
|---|---|---|---|
| 9.1 | Contas de depósito e caixa disponível | #113 | 7.4 |
| 9.2 | Aporte sugerido a partir do saldo em conta | #114 | 9.1 |
| 9.3 | Cartões de crédito e faturas | #115 | 9.1 |
| 9.4 | Empréstimos | #116 | 9.1 |
| 9.5 | Fluxo de caixa do mês | #117 | 9.1 |
| 9.6 | Tela Finanças: obrigações, estado e alertas | #118 | 9.3, 9.4, 9.5 |
| 9.7 | Eventos do webhook com reprocessamento | #119 | 7.4 |

Entrega: PRs #121 (9.1) e #127 (9.2 a 9.7), mesclados em 14/12/2026, e o ajuste #128 (PR #129): falha de sincronização só tira as obrigações do total depois de 7 dias sem atualizar. Todas as issues do épico estão fechadas.

Pendente: conferir a tela Finanças contra o que a instituição mostra, após uma sincronização real com a Pluggy (ainda não testado contra a Pluggy real: `dateFrom` com cursor, unidades e fatura paga).

Ordem seguida: 9.1 → 9.2 (entrega o aporte sugerido cedo) → 9.3, 9.4 e 9.5 em qualquer ordem → 9.6. A 9.7 é independente e pode correr em paralelo.

## Critérios de sucesso
- O caixa disponível e as faturas batem com o que a instituição mostra na data da sincronização.
- O aporte sugerido nunca passa do caixa disponível e nunca muda um valor digitado.
- Nenhuma tela do épico recomenda ação; os alertas descrevem fatos.
- Um evento do webhook que falhou aparece com o motivo e pode ser reprocessado sem duplicar dados.
- Nenhum dado de conta, cartão, transação ou empréstimo aparece em log.

Origem do código: `docs/arquitetura/reaproveitamento.md`.
