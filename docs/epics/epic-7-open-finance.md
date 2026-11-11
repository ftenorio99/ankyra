# EPIC-7: Sincronização por Open Finance

**Estado:** planejado · **Fase:** Integrações · **Depende de:** Épico 4

## Objetivo
Atualizar posições automaticamente a partir das instituições do usuário, mantendo a revisão humana do mapeamento.

## Stories
| ID | Story |
|---|---|
| 7.1 | Portar cliente, conexão e persistência do agregador, só para investimentos |
| 7.2 | Mapeamento automático para as seis classes, com estados mapeado, sugerido, pendente e fora da estratégia |
| 7.3 | Tela de revisão de mapeamento |
| 7.4 | Sincronização periódica, webhook e frescor |
| 7.5 | Preço médio e quantidade vindos da instituição, para a estimativa de imposto |

## Critérios de sucesso
- Posições sincronizadas produzem o mesmo plano que as mesmas posições digitadas.
- Nenhuma posição entra no cálculo sem classe confirmada.

Origem do código: ver `docs/arquitetura/reaproveitamento.md`.
