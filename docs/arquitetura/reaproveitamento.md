# Reaproveitamento do sistema anterior

O autor mantém um sistema anterior de alocação por cestas no repositório `paridade-risco-mobile`. Este documento diz o que trazer de lá, o que adaptar e o que deixar. É o único lugar da documentação que cita aquele repositório.

Regra geral: **portar por cópia seletiva, story a story**, sem dependência entre os repositórios (ADR 0001). Código portado passa pelos portões de qualidade daqui e adota os nomes do domínio novo.

## O que muda de conceito

| Sistema anterior | Ankyra |
|---|---|
| Cestas com percentual-alvo digitado pelo usuário | Pesos vêm da metodologia versionada; o usuário não edita |
| Alvo fixo | Alvo depende do sinal dos juros (RN-05) |
| Rebalancear quando houver desvio | Calendário trimestral e mudança de estado (RN-06); demais meses só aporte |
| Nove ETFs com cotação a cada 8 minutos | Seis classes; valor informado ou sincronizado; sem cotação em tempo real |
| Painel escuro com destaque verde | Sistema visual novo, claro e escuro (`DESIGN.md`) |
| Saúde financeira, cartões, empréstimos | Só leitura, no épico 9 (ADR 0011); sem controle de gastos |

## Trazer e adaptar

| Origem (caminho no repositório anterior) | Destino aqui | Adaptação | Épico |
|---|---|---|---|
| `packages/shared/src/operations/rebalance.ts` (prévia de rebalanceamento, ações de aporte e redução, desvio) | `packages/core/src/plano.ts` | Reescrever sobre RN-07 a RN-09; aproveitar a estrutura de resultado e os casos de teste de borda | 2 |
| `apps/api/src/lib/pluggy/rebalance-rules.ts` (caixa para ordens, liquidez, avisos) | `packages/core/src/plano.ts` e `bloqueios.ts` | Manter a ideia de "aporte planejado" e de avisos; remover regras de cartão e empréstimo | 2 e 7 |
| `apps/api/src/lib/investment-plan-guidance.ts` (bloqueios de perfil, frescor, mapeamento, cesta) | `packages/core/src/bloqueios.ts` | Trocar os bloqueios pelos de RN-23 | 2 |
| Autenticação com Better Auth (`auth.ts`, `auth-config.ts`, `session.ts`) | `apps/web/src/server/auth/` | Portar quase sem mudança | 1 |
| Validação de respostas externas (`external-financial-response.ts`) | `packages/market-data` | Mesmo padrão de esquema e saneamento | 3 |
| Idempotência de escrita (`idempotency-core.ts`) | `apps/web/src/server/` | Usar em `concluir` | 4 |
| Observabilidade operacional (`operational-observability.ts`) | `apps/web/src/server/` e `/api/saude` | Frescor por fonte; sem dado pessoal | 3 |
| Integração Pluggy (`apps/api/src/lib/pluggy/*`, tabelas, webhook, revisão de mapeamento com estados mapeado, sugerido, pendente e fora da estratégia) | Adaptador de posições | Manter só investimentos; mapear para as seis classes (RN-13) | 7 |
| Infraestrutura de testes ponta a ponta (`tests/e2e/run.mjs`, Compose isolado) | `tests/e2e/` | Mesmos modos: `smoke`, `critical`, `responsive` | 1 |
| CLI, MCP local e remoto, chave de API com escopo | Clientes da API | Trocar as operações pelas rotas de `api.md` | 8 |
| Bot de mensagens | Lembrete mensal e aviso de mudança da Selic | Só notificação, sem comandos de escrita | 8 |
| Compose, deploy e runbook de release | `deploy/`, `docs/operations/` | Ajustar nomes e portas | 8 |
| `apps/api/src/lib/pluggy/financial-overview-rules.ts` (caixa, cartões, obrigações, fluxo de caixa) | `packages/core` | Reescrever sobre RN-26, RN-28 e RN-29, em centavos; guardar totais por competência em vez de transações | 9 |
| `apps/api/src/lib/pluggy/financial-health-rules.ts` e `loan-normalizer.ts` (estado, alertas, empréstimos) | `packages/core` | Reescrever sobre RN-30; textos dos alertas segundo `linguagem-e-avisos.md` | 9 |
| `apps/api/src/lib/pluggy/rebalance-rules.ts` (caixa para ordens, reserva) | `packages/core` | Só a ideia do caixa limitado ao observado; a regra é RN-27 | 9 |
| Eventos do webhook com tentativas, último erro e reprocessamento (`pluggy_webhook_events`, rota `retry`, tela `pluggy-eventos`) | `apps/web/src/server/open-finance/` e `/perfil/eventos` | Erro sem dado pessoal | 9 |

## Não trazer

- Cestas e alocações editáveis, telas de cestas, transações manuais, perfil de investidor.
- Coletor de cotações a cada 8 minutos e a lista fixa de nove ETFs.
- Temas, componentes e textos de interface.
- O framework de agentes instalado naquele repositório: aqui valem `AGENTS.md` e o formato de stories deste repositório. Se o autor decidir instalá-lo, ele se adapta a estas regras.

## Cuidados ao portar

1. Renomear para o vocabulário do glossário antes de abrir o PR.
2. Remover qualquer texto que cite materiais de terceiros (ver `linguagem-e-avisos.md`).
3. Trazer junto os testes do trecho portado.
4. Registrar na story a origem de cada arquivo portado.
