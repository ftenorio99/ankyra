# Rotina mensal

O que acontece a cada mês, do ponto de vista do sistema e do usuário.

Os horários dos jobs ficam em `apps/web/scripts/scheduler.mjs`, disparados pelo serviço `scheduler` em produção ([runbook](runbook-producao.md#jobs)).

| Quando | Quem | O quê |
|---|---|---|
| Todo dia, 20h | Job `selic` | Atualiza a meta Selic. Se mudou, registra para o aviso de RN-21. |
| Segunda, 10h | Job `focus` | Atualiza as expectativas. |
| Dia 3 e dia 6, 9h | Job `series-mensais` | Grava CDI, índices e câmbio do mês fechado. |
| Todo dia, 7h | Job `open-finance` | Reconcilia as conexões do Open Finance. |
| Todo dia, 3h | Serviço `backup` | Copia o banco, cifrado, para o Cloudflare R2. |
| Uma vez por mês | Autor | Teste de restauração (`restore.sh latest`, [runbook](runbook-producao.md#cópias)). |
| Primeiro dia em que a Selic cobre o mês fechado | Sistema | O plano do mês fica disponível; o job `lembretes` (08:00 e 20:10) manda o lembrete pelo Telegram, uma vez (SPEC-94). |
| Depois de uma mudança da Selic | Sistema | O job `lembretes` avisa pelo Telegram que a Selic mudou (RN-21). |
| Primeiros dias úteis | Usuário | Abre Hoje, confere posições, define o aporte, executa na corretora, conclui o mês. |
| Fechamento de mar, jun, set e dez | Sistema | O plano seguinte é de rebalanceamento integral. |
| Depois de reunião do Copom com mudança | Sistema | A tela Sinais avisa; a carteira só muda no plano do mês seguinte. |
| Todo dezembro | Autor | Atualiza `config/copom.json` com o calendário do ano seguinte. |
| Nov/2029 | Autor | Revisão da v1 contra a régua (janela de 36 meses). |

## Enquanto o app não cobre a rotina
Até o fim do Épico 4, a rotina continua sendo feita com o script de referência. Depois, os dois rodam em paralelo por dois meses; as ordens devem coincidir. Divergência é defeito de prioridade máxima.
