# ADR 0010: Agregador de Open Finance: Pluggy

**Status:** aceito, substituído em parte pelo ADR 0011 (escopo da conexão) · **Data:** 2026-12-04 · **Origem:** issue #82

## Contexto

O épico 7 (F11/RF-15) sincroniza posições por Open Finance com revisão humana do mapeamento (RN-13). O ADR 0005 adiou essa sincronização para depois do MVP, atrás da mesma interface de posições. O `docs/arquitetura/reaproveitamento.md` aponta a integração Pluggy do sistema anterior como a origem do "adaptador de posições". É preciso fixar o agregador, o modelo de credenciais e o modo de integração, que valem para todas as stories do épico 7 (7.1 a 7.5).

## Decisão

Usar a Pluggy como agregador de Open Finance, com credenciais em variáveis de ambiente (usuário único, ADR 0009) e o fluxo de conexão pelo Connect Widget nativo. O código é portado por cópia seletiva do sistema anterior, limitado a investimentos. Cada Item é vinculado ao usuário por `options.clientUserId` no Connect Token e validado server-side; a origem dos dados é determinada por `connector.isSandbox` (não pela configuração local), e `connections.environment` é derivado dela e validado contra `PLUGGY_ENVIRONMENT`.

## Alternativas consideradas

| Alternativa                                                 | Por que não                                                                                                                                      |
| ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| Belvo, Celcoin ou outro agregador                           | Sem referência no projeto; o código a reaproveitar e o mapa de port são da Pluggy.                                                               |
| Tabela de credenciais por usuário (`userPluggyCredentials`) | O app é de usuário único (ADR 0009); variáveis de ambiente são mais simples e não expõem o dado em tabela.                                       |
| SDK de servidor (`pluggy-sdk`)                              | O sistema anterior usa cliente HTTP próprio com validação Zod, alinhado a "fontes externas não são confiáveis" (RNF-03); evita dependência nova. |

## Consequências

- Posições sincronizadas entram com `origin = open_finance` e passam pelo mapeamento (RN-13) antes de valer no cálculo.
- As credenciais do agregador são segredo de ambiente, nunca no repositório nem no frontend.
- A conexão fica limitada a investimentos; contas, cartões e empréstimos seguem fora de escopo.
- O webhook (7.4) é o mecanismo confiável de notificação; até lá, o `onSuccess` do widget cobre o fluxo mínimo.
- A propriedade do Item é conferida pelo `clientUserId`; um `itemId` avulso não é aceito sem esse vínculo.
- A persistência da conexão e dos investimentos é atômica na aquisição concluída, sem estado parcial sem sinal.
- Sandbox e produção não se misturam: a segregação é pelo `connector.isSandbox`, refletido em `connections.environment` e respeitado no mapeamento (7.2).
