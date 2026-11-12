# ADR 0008: O app apoia a decisão e não executa ordens

**Estado:** aceito · 11/11/2026

## Decisão

O Âncora calcula e registra. A execução é feita pelo usuário na corretora, e o app pede confirmação manual. Não haverá integração de envio de ordens. Integrações de leitura (Open Finance) são permitidas.

## Consequências

- Menor risco operacional e regulatório.
- O fechamento registra o plano, não a execução real; a cota real (RN-17) vem do valor da carteira no fim do mês.
