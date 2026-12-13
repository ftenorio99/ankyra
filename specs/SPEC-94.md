# SPEC-94: feat: adiciona o lembrete mensal e o aviso de mudança da Selic

**Issue:** #94 · **PRD:** F12 (RF-64 lembrete mensal; RF-35/RN-21 aviso de mudança da Selic) · **Fonte do escopo:** `docs/stories/8.3.lembrete-mensal-e-aviso-da-selic.story.md` · **Classe:** implementacao-complexa · **Tamanho:** M
**Status:** aprovada · **Atualizada em:** 2026-12-13 · **Depende de:** #93 (agendador)

## Contexto

O app está em produção desde 13/12/2026, com o agendador (SPEC-93) disparando os jobs de dados. O plano do mês `alvo` fica disponível quando a Selic cobre todo o mês `fim` (RN-03) e o mês ainda não foi concluído (RN-23). Hoje o Fernando só descobre isso abrindo o app. A tela Sinais já avisa quando a Selic muda depois do fechamento (RN-21, story 4.6), mas só quem abre a tela vê. O critério do épico 8 é: "o lembrete chega no dia em que o plano fica disponível". O canal escolhido pelo Fernando é o **Telegram**. O `.env.example` já prevê `TELEGRAM_BOT_TOKEN` e `TELEGRAM_CHAT_ID`.

## Objetivo

Mandar pelo Telegram, uma única vez por evento:

1. **Lembrete do plano**, no dia em que o plano de `alvo` fica disponível.
2. **Aviso da Selic**, quando a meta Selic muda depois do último dia de `fim` (RN-21).

Nenhuma mensagem leva dado pessoal ou financeiro do usuário.

## Comportamento esperado

1. **Job `POST /api/jobs/lembretes`.** Mesma autenticação das outras rotas de job: 503 sem `JOBS_SECRET` válido e 401 sem o Bearer certo (`rejectJobRequest`). O relógio, o banco e o envio entram por parâmetro, para os testes.
2. **Lembrete do plano.** Com `hoje` em `America/Sao_Paulo`, temos `alvo` igual ao mês de `hoje` e `fim` igual a `alvo − 1`. O lembrete é enviado quando:
   - a série da Selic cobre o último dia de `fim` (a mesma condição do bloqueio "juros desatualizados" da RN-23, pelo mesmo código de `packages/core`);
   - não existe fechamento ativo para `alvo` (RN-24);
   - ainda não houve envio do tipo `plan-available` com chave `alvo`.

   Sem posições cadastradas o lembrete também é enviado, porque a tela Hoje explica o bloqueio.

   Texto, seguindo `docs/produto/linguagem-e-avisos.md`: "O plano de {mês por extenso} está disponível. Tipo: {aporte | rebalanceamento integral}. Abra o Ankyra para conferir: https://{ANKYRA_DOMAIN}/". O tipo vem de RN-06, que depende só da Selic e do calendário.
3. **Aviso da Selic.** O aviso é enviado quando a série tem uma mudança (RN-04, passo 1) com data depois do último dia de `fim`, até 10 dias antes de `hoje`, e ainda não houve envio do tipo `selic-change` com chave igual à data da mudança. O limite de 10 dias evita avisar mudanças antigas na primeira execução.

   Texto: "A meta Selic mudou em {DD/MM}: de {x,xx}% para {y,yy}%. O plano deste mês não muda; a regra é reavaliada no fechamento de {mês de alvo}. Detalhes na tela Sinais: https://{ANKYRA_DOMAIN}/sinais". Os valores são públicos (Banco Central).
4. **Registro dos envios.** Uma tabela nova, `notification_log` (`id`, `kind` com `CHECK IN ('plan-available', 'selic-change')`, `key` texto, `sent_at`), com índice único em `(kind, key)`. A linha só é gravada depois de o Telegram responder `ok`. Cada evento é verificado e gravado sob `pg_advisory_xact_lock`, para que duas execuções simultâneas não mandem a mesma mensagem duas vezes.
5. **Cliente do Telegram** em `apps/web/src/server/notifications/telegram.ts`: `POST https://api.telegram.org/bot{token}/sendMessage` com `chat_id` e `text`, sem formatação HTML e com tempo limite de 10 s. A resposta é validada com Zod (`{ ok: true }`). Token e chat nunca aparecem em log, erro ou resposta.
6. **Canal desligado.** Sem `TELEGRAM_BOT_TOKEN` ou sem `TELEGRAM_CHAT_ID`, o job responde 200 com `{ canal: "desligado", pendentes: [...] }`, não grava nada e não chama a rede. Assim, quando o canal for ligado, o evento do mês ainda sai.
7. **Respostas do job.**
   - 200 `{ canal: "telegram", enviados: [{ tipo, chave }], pendentes: [] }` quando não houver nada a enviar ou quando tudo for enviado.
   - 502 `{ erro: { codigo: "telegram-indisponivel", ... } }` se algum envio falhar. Os envios que deram certo ficam gravados, e o que falhou fica para a próxima execução. O agendador já repete em 502.
8. **Agenda.** A `SCHEDULE` de `apps/web/scripts/scheduler.mjs` ganha `lembretes` às **08:00** e às **20:10** (logo depois da Selic das 20:00), todo dia. Com o registro de envios, a mensagem sai uma vez só. O caso comum é: a Selic cobre `fim` no job das 20:00 do primeiro dia útil, e o lembrete chega às 20:10 do mesmo dia.
9. **Configuração e documentação.**
   - `deploy/.env.production.example` e o runbook ganham `TELEGRAM_BOT_TOKEN` e `TELEGRAM_CHAT_ID`, com o passo a passo do @BotFather e de como descobrir o `chat_id`.
   - Os nomes novos vão para o glossário: `reminders`, `notification_log`, `plan-available` e `selic-change`.
   - `docs/operations/rotina-mensal.md` passa a dizer o horário do lembrete.
   - A story 8.3 recebe a atualização de sempre.

## Telas

Nenhuma tela nova ou alterada.

## Critérios de aceite

| ID | Critério | Verificação |
|---|---|---|
| CA1 | `POST /api/jobs/lembretes` responde 503 sem `JOBS_SECRET` e 401 sem o Bearer certo, sem tocar no banco nem na rede | unitário (`route.test.ts`) |
| CA2 | RN-03 / RF-64: com a Selic cobrindo `fim` e sem fechamento de `alvo`, envia o lembrete uma vez, com o mês e o tipo de plano (RN-06) certos | integração (banco de teste, Telegram falso) |
| CA3 | Não envia o lembrete com a Selic sem cobrir `fim`, com `alvo` já concluído ou com o lembrete de `alvo` já registrado | integração |
| CA4 | RN-21 / RF-35: uma mudança da Selic depois de `fim`, dentro de 10 dias, gera um aviso com data e valores; uma mudança antiga ou já avisada não gera | integração |
| CA5 | Duas execuções simultâneas mandam a mesma mensagem uma vez só | integração (duas chamadas concorrentes) |
| CA6 | Falha do Telegram: responde 502, não grava o envio que falhou e manda de novo na execução seguinte | integração |
| CA7 | Canal desligado: 200 `canal: "desligado"`, sem rede e sem gravar | unitário |
| CA8 | Nenhuma mensagem, log ou resposta contém o token, o `chat_id`, valores da carteira, posições ou ordens | unitário (busca nos textos e logs gerados) |
| CA9 | O agendador dispara `lembretes` às 08:00 e às 20:10 de São Paulo | unitário (`scheduler.test.ts`) |
| CA10 | Migração nova com `notification_log` e índice único em `(kind, key)` | integração (`schema.test.ts`) |
| CA11 | `make lint` e `make test` verdes; o job `producao` do CI continua verde | comando |

**Casos adversariais:** chamada sem segredo (CA1), corrida entre execuções (CA5), Telegram fora do ar (CA6), vazamento de segredo ou de dado financeiro (CA8).

## Fora de escopo

- Outros canais (Web Push, e-mail).
- Lembrete de posições antigas (RN-14) ou de sincronização do Open Finance atrasada.
- Comandos ou respostas do bot (o bot só envia).
- Configurar o canal pela tela Perfil: por enquanto, só por variável de ambiente.

## Desenho técnico

**Arquivos:**
- `apps/web/src/app/api/jobs/lembretes/route.ts`, `handler.ts` e `route.test.ts`
- `apps/web/src/server/notifications/telegram.ts`, `reminders.ts` (decide o que enviar, usando `packages/core` para RN-03, RN-04, RN-06 e RN-23) e os testes
- `apps/web/src/db/schema.ts` e a migração `apps/web/drizzle/0016_notification_log.sql`
- `apps/web/scripts/scheduler.mjs` e o teste
- `deploy/.env.production.example`, `docs/operations/runbook-producao.md`, `docs/operations/rotina-mensal.md`, `docs/dominio/glossario.md`, `docs/arquitetura/modelo-de-dados.md`, `docs/arquitetura/api.md` e a story 8.3

**Decisões:**
- **Telegram** (escolha do Fernando, 13/12/2026): é simples, chega no celular e não depende do PWA instalado. As alternativas descartadas foram Web Push e e-mail.
- **Job próprio**, em vez de enviar de dentro do job da Selic: o lembrete depende também dos fechamentos e do registro de envios, e um job separado pode ser repetido sem mexer na coleta.
- **Registro só depois do `ok`**, sob trava: garante o envio pelo menos uma vez, e a trava evita duplicidade na prática.
- **Mensagens sem dado do usuário:** cumprem a regra de que dados pessoais e financeiros nunca vão para serviços externos (`CLAUDE.md`). Para os detalhes, a mensagem aponta para o app.
