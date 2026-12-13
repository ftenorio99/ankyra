# ADR 0011: Saúde financeira pelo Open Finance

**Status:** proposto · **Data:** 2026-12-13 · **Substitui em parte:** ADR 0010 (limite da conexão a investimentos)

## Contexto

O PRD 1.0 deixou fora de escopo "controle de gastos, cartões e empréstimos", e o ADR 0010 limitou a conexão com a Pluggy a investimentos. Em 13/12/2026, ao comparar o Ankyra com o sistema anterior (`docs/arquitetura/reaproveitamento.md`), o autor pediu para trazer três funções que só o sistema anterior tinha: a saúde financeira (cartões, empréstimos, fluxo de caixa e obrigações), o aporte sugerido a partir do saldo em conta e a tela de eventos do webhook com reprocessamento.

## Decisão

1. A conexão com a Pluggy passa a ler também contas de depósito, cartões de crédito, transações das contas de depósito e empréstimos, só para leitura.
2. A saúde financeira é informativa: mostra fatos e alertas (RN-26 a RN-30) e nunca recomenda, como as demais telas (ADR 0008). O único ponto de contato com o plano é o aporte sugerido (RN-27), que o usuário aceita ou ignora.
3. Os cálculos ficam em `packages/core`, puros e testados por regra, como o resto do domínio.
4. Dados mínimos: de transações, o banco guarda os totais de entradas e saídas por conta e competência, não cada transação. Contas, cartões e empréstimos guardam só os campos que as regras usam. Nada disso vai para logs, mensagens de erro ou serviços externos.
5. "Controle de gastos" no sentido de categorias, orçamento e metas continua fora de escopo.

## Alternativas consideradas

| Alternativa | Por que não |
|---|---|
| Manter o escopo do PRD 1.0 | O autor decidiu ampliar; a conexão com a Pluggy já existe e já traz esses dados com o mesmo consentimento. |
| Guardar cada transação, como o sistema anterior | Mais dado pessoal sem uso: as regras só precisam dos totais do mês. |
| Calcular os alertas no servidor da web | Cálculo financeiro mora em `packages/core` (CLAUDE.md). |

## Consequências

- O consentimento das conexões existentes pode não cobrir os produtos novos. A story 9.1 confere isso e, quando faltar, a conexão pede nova autorização pelo fluxo que já existe (7.4).
- O PRD sobe para 1.1, com a fase "Saúde financeira" (épico 9) e os requisitos RF-27 e RF-70 a RF-75.
- Os números das regras (30 dias, 80%, 30%) são valores iniciais vindos do sistema anterior e podem mudar por decisão do autor, sem nova versão da metodologia, porque não entram no plano.
