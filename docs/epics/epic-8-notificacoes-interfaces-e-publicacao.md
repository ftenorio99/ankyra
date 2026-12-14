# EPIC-8: Notificações, interfaces e publicação

**Estado:** em andamento (8.1, 8.2 e 8.3 concluídas; app em produção desde 13/12/2026; 8.4, 8.5 e 8.6 prontas, a confirmar no CI) · **Fase:** Integrações

## Objetivo
Colocar o app em produção e avisar o usuário na hora certa, sem que ele precise lembrar.

## Stories
| ID | Story | Issue | Estado |
|---|---|---|---|
| 8.1 | Publicação: imagem, Compose de produção, cópias de segurança do banco, runbook | #92 | concluída |
| 8.2 | Agendamento dos jobs no servidor | #93 | concluída |
| 8.3 | Lembrete mensal "plano disponível" e aviso "a Selic mudou" | #94 | concluída (bot do Telegram a ligar em produção) |
| 8.4 | Chave de API com escopo e CLI de leitura | #95 | concluída (a confirmar no CI) |
| 8.5 | Servidor MCP com as operações de leitura e de simulação | #96 | concluída (a confirmar no CI) |
| 8.6 | Exportação dos fechamentos em CSV | #97 | aberta, sem spec |

Ordem sugerida para o que falta: 8.6 (CSV, a menor e independente) → 8.4 (chave de API e CLI) → 8.5 (MCP, que reaproveita a chave e as leituras da 8.4).

## Critérios de sucesso
- Restauração de cópia de segurança testada.
- O lembrete chega no dia em que o plano fica disponível.
- Nenhuma interface além da web grava fechamento sem confirmação explícita.
