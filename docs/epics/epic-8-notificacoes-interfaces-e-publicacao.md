# EPIC-8: Notificações, interfaces e publicação

**Estado:** em andamento (8.1 e 8.2 concluídas; app em produção desde 13/12/2026) · **Fase:** Integrações

## Objetivo
Colocar o app em produção e avisar o usuário na hora certa, sem que ele precise lembrar.

## Stories
| ID | Story |
|---|---|
| 8.1 | Publicação: imagem, Compose de produção, cópias de segurança do banco, runbook |
| 8.2 | Agendamento dos jobs no servidor |
| 8.3 | Lembrete mensal "plano disponível" e aviso "a Selic mudou" |
| 8.4 | Chave de API com escopo e CLI de leitura |
| 8.5 | Servidor MCP com as operações de leitura e de simulação |
| 8.6 | Exportação dos fechamentos em CSV |

## Critérios de sucesso
- Restauração de cópia de segurança testada.
- O lembrete chega no dia em que o plano fica disponível.
- Nenhuma interface além da web grava fechamento sem confirmação explícita.
