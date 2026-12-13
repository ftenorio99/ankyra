# Runbook de produção

Como publicar, atualizar, copiar e restaurar o Ankyra em produção (SPEC-92 e SPEC-93). Todas as ações deste documento rodam no servidor ou nos painéis do Fernando e são **ação do Fernando** (`acao-externa`): o agente não as executa.

## Visão geral

| Peça | Onde |
|---|---|
| Servidor | Máquina `n8n` (acesso por Tailscale: `ssh root@n8n`), Ubuntu ARM64 com Docker e Compose |
| Endereço | `https://ankyra.blackboxinovacao.com.br`, pelo Nginx Proxy Manager que já atende o servidor |
| Imagens | `ghcr.io/ftenorio99/ankyra` (app e agendador) e `ghcr.io/ftenorio99/ankyra-backup` (cópias), publicadas pelo workflow "Imagem" depois do CI verde na `main` |
| Compose | `deploy/compose.prod.yml`: `db`, `web`, `backup` e `scheduler`, projeto `ankyra`, nenhuma porta publicada |
| Cópias | `restic`, cifradas, num bucket do Cloudflare R2 só do Ankyra; todo dia às 03:00 |
| Jobs | Serviço `scheduler` (seção [Jobs](#jobs)) |

**Memória.** O servidor é compartilhado e tem pouca RAM livre. Uso medido: `web` ~140 MB, `db` ~70 MB, `scheduler` ~15 MB e `backup` quase nada parado (sobe por alguns segundos às 03:00), cerca de 230 MB no total. Os tetos (`db` 256 MB, `web` 320 MB, `backup` 160 MB, `scheduler` 64 MB, ~800 MB somados) não são reservados: só limitam. Cada serviço roda sem swap extra (`memswap_limit` igual ao teto) e com `oom_score_adj: 500`: se um passar do teto, só ele reinicia; se a máquina inteira ficar sem memória, o kernel escolhe um contêiner do Ankyra antes dos vizinhos. Disco: a imagem do app tem cerca de 340 MB e a das cópias reaproveita as camadas do Postgres.

## O que preparar antes

1. **DNS:** registro `A` de `ankyra.blackboxinovacao.com.br` para o IP público do servidor (o mesmo dos outros subdomínios). Ainda não crie o host no proxy.
2. **Cloudflare R2:** um bucket privado só do Ankyra (ex.: `ankyra-backups`) e um token de API do R2 com permissão de leitura e escrita **só nesse bucket**. Anote o ID da conta, o Access Key ID e o Secret Access Key. Não cole as chaves em conversa nenhuma.
3. **GitHub:** um token clássico com só `read:packages`, para o servidor baixar as imagens privadas do GHCR.
4. **Gerenciador de senhas:** um item "Ankyra produção" para guardar a senha do restic e as demais.

## Primeira ida para produção

No servidor (`ssh root@n8n`):

```bash
# 1. Folga de recursos: ~400 MB de RAM na coluna "available" e ~3 GB de disco livres
free -h && df -h /
docker image prune   # opcional: libera disco (não RAM) de imagens sem uso; confirme antes

# 2. Pasta do Compose
mkdir -p /opt/ankyra && cd /opt/ankyra
# Copie para cá, do repositório: deploy/compose.prod.yml, deploy/compose.primeiro-acesso.yml
# e deploy/.env.production.example (como .env). Por exemplo, do seu computador:
#   scp deploy/compose.prod.yml deploy/compose.primeiro-acesso.yml root@n8n:/opt/ankyra/
#   scp deploy/.env.production.example root@n8n:/opt/ankyra/.env

# 3. Segredos
openssl rand -hex 24      # POSTGRES_PASSWORD (só letras e números)
openssl rand -base64 32   # BETTER_AUTH_SECRET
openssl rand -base64 32   # JOBS_SECRET
openssl rand -base64 32   # RESTIC_PASSWORD (guarde também no gerenciador de senhas)
nano .env && chmod 600 .env
# ANKYRA_IMAGE_TAG: o sha curto da última execução verde do workflow "Imagem" (ou "main")
# RESTIC_LOCAL_DIR: não use em produção (só no teste de restauração)

# 4. Acesso ao GHCR
echo '<token read:packages>' | docker login ghcr.io -u ftenorio99 --password-stdin

# 5. Primeira subida, sem site público: app em 127.0.0.1:3020 e banco em 127.0.0.1:5433.
#    As portas vêm de ANKYRA_FIRST_ACCESS_PORT e ANKYRA_FIRST_ACCESS_DB_PORT (padrão 3020 e 5433).
#    Se alguma estiver ocupada no servidor (ss -tlnp | grep :3020), defina outra no .env.
#    Em etapas, olhando a memória entre elas.
docker compose -f compose.prod.yml -f compose.primeiro-acesso.yml pull
docker compose -f compose.prod.yml -f compose.primeiro-acesso.yml up -d --wait db web
docker compose -f compose.prod.yml logs web | head   # deve mostrar "Migrações aplicadas."
docker stats --no-stream ankyra-web ankyra-db-1 && free -h
docker compose -f compose.prod.yml -f compose.primeiro-acesso.yml up -d --wait backup scheduler
docker stats --no-stream && free -h   # o "available" deve continuar acima de ~800 MB
```

**Criar a conta** (o primeiro cadastro é o único usuário; ninguém mais consegue se cadastrar depois). No seu computador:

```bash
ssh -N -L 3000:127.0.0.1:3020 -L 5433:127.0.0.1:5433 root@n8n
```

O túnel local fica sempre em `localhost:3000`: o arquivo de primeiro acesso define `BETTER_AUTH_URL: http://localhost:3000` para que o Better Auth aceite o cadastro vindo do túnel (com o endereço público, o cadastro responde `403 INVALID_ORIGIN`). Se você trocou `ANKYRA_FIRST_ACCESS_PORT`, ajuste só o lado direito do `-L` (`3000:127.0.0.1:<porta>`).

Com o túnel aberto, entre em `http://localhost:3000/entrar` e use "Criar acesso". Ainda com o túnel, rode a carga histórica a partir do seu clone do repositório (uma vez só; repetir é seguro):

```bash
DATABASE_URL='postgres://ankyra:<POSTGRES_PASSWORD>@localhost:5433/ankyra' npm run dados:semente
```

Se você trocou `ANKYRA_FIRST_ACCESS_DB_PORT`, ajuste a porta na `DATABASE_URL` e no `-L` do túnel.

Feche o túnel e, no servidor, suba **sem** o arquivo de primeiro acesso (nenhuma porta fica publicada):

```bash
cd /opt/ankyra && docker compose -f compose.prod.yml up -d --wait
```

**Host no Nginx Proxy Manager** (painel na porta 81 do servidor):

- *Domain Names:* `ankyra.blackboxinovacao.com.br`
- *Scheme/Forward:* `http`, `ankyra-web`, porta `3000`
- *Block Common Exploits* e *Websockets Support* ligados
- *SSL:* novo certificado Let's Encrypt, *Force SSL*, *HTTP/2*, *HSTS*
- *Custom locations:* `/api/jobs/` com o bloco avançado abaixo, para os jobs nunca serem chamados de fora:

```nginx
deny all;
```

**Verificação:**

```bash
curl -sI https://ankyra.blackboxinovacao.com.br/entrar | grep -i -E 'HTTP/|strict-transport|x-frame'
curl -s https://ankyra.blackboxinovacao.com.br/api/saude
curl -s -o /dev/null -w '%{http_code}\n' -X POST https://ankyra.blackboxinovacao.com.br/api/jobs/selic   # 403
docker compose -f compose.prod.yml exec scheduler node apps/web/scripts/scheduler.mjs run selic           # status=200
docker compose -f compose.prod.yml exec backup backup.sh                                                  # primeira cópia
docker compose -f compose.prod.yml exec backup restore.sh latest                                          # "contagens iguais"
```

**Pluggy:** no painel da Pluggy, a URL do webhook é `https://ankyra.blackboxinovacao.com.br/api/open-finance/webhook`. Troque `PLUGGY_ENVIRONMENT` para `production` só quando decidir ligar as instituições reais.

## Atualização

```bash
cd /opt/ankyra
nano .env   # ANKYRA_IMAGE_TAG=<novo sha>
docker compose -f compose.prod.yml pull && docker compose -f compose.prod.yml up -d --wait
docker image prune -f
```

As migrações rodam sozinhas na subida do `web`; se falharem, o contêiner não sobe e a versão anterior continua no ar até você voltar a tag.

**Voltar de versão:** ponha a tag anterior em `ANKYRA_IMAGE_TAG` e repita o `pull`/`up`. Se a versão nova aplicou uma migração, restaure antes a cópia feita antes da atualização (seção abaixo).

## Cópias

- Rodam todo dia às 03:00 (`America/Sao_Paulo`) no serviço `backup`: `pg_dump`, conferência do arquivo, envio cifrado para o R2, retenção de 7 diárias, 4 semanais e 12 mensais e `restic check`.
- Ver o resultado: `docker compose -f compose.prod.yml logs backup | tail`.
- Listar: `docker compose -f compose.prod.yml exec backup sh -c '. /run/backup.env && restic snapshots'`.
- Cópia manual (antes de uma atualização, por exemplo): `docker compose -f compose.prod.yml exec backup backup.sh`.

**Teste de restauração mensal**, junto da rotina mensal: restaura a última cópia num banco separado e compara as contagens com o banco do app.

```bash
docker compose -f compose.prod.yml exec backup restore.sh latest
```

**Restaurar de verdade** (apaga o banco do app e o substitui pela cópia; pede o nome do banco como confirmação):

```bash
docker compose -f compose.prod.yml stop web scheduler
docker compose -f compose.prod.yml exec backup restore.sh <snapshot|latest> --sobre-o-banco-do-app
docker compose -f compose.prod.yml up -d --wait
```

## Jobs

O serviço `scheduler` usa a imagem do app e chama as rotas `/api/jobs/*` pela rede interna (`http://web:3000`), no fuso `America/Sao_Paulo`. A agenda fica em `apps/web/scripts/scheduler.mjs`:

| Job | Quando |
|---|---|
| `selic` | todo dia, 20:00 |
| `focus` | segunda, 10:00 |
| `series-mensais` | dias 3 e 6, 09:00 |
| `open-finance` | todo dia, 07:00 |
| `lembretes` | todo dia, 08:00 e 20:10 |

Erro de rede, 502 e 503 são repetidos até 3 vezes (esperas de 30 s e 2 min); 401 não. Cada execução vira uma linha no log, sem segredo nem corpo da resposta:

```bash
docker compose -f compose.prod.yml logs scheduler | tail
docker compose -f compose.prod.yml exec scheduler node apps/web/scripts/scheduler.mjs run selic   # disparo manual
```

| Status | Significa |
|---|---|
| 200 | Job concluído |
| 401 | `JOBS_SECRET` do `scheduler` diferente do `web` |
| 502 | A fonte externa falhou; o último dado continua valendo e o erro fica no frescor |
| 503 | `JOBS_SECRET` ausente ou curto no `web` |
| erro-de-rede | O `web` não respondeu |

## Lembretes pelo Telegram

O job `lembretes` manda, uma vez por evento, o lembrete "o plano de {mês} está disponível" e o aviso "a meta Selic mudou" (SPEC-94). As mensagens não levam valores da carteira. Sem as duas variáveis abaixo, o job roda sem enviar nada.

1. No Telegram, abra uma conversa com **@BotFather**, envie `/newbot`, escolha um nome e um usuário terminado em `bot`. Ele responde com o **token**: guarde no gerenciador de senhas.
2. Abra a conversa com o seu bot novo e mande qualquer mensagem (por exemplo, `/start`). Sem isso o bot não consegue escrever para você.
3. Descubra o seu **chat_id**: no seu computador, abra `https://api.telegram.org/bot<TOKEN>/getUpdates` e procure `"chat":{"id": ...}` (um número).
4. No `.env` do servidor, preencha `TELEGRAM_BOT_TOKEN` e `TELEGRAM_CHAT_ID` e recrie o `web` e o `scheduler`: `docker compose -f compose.prod.yml up -d --wait web scheduler`.
5. Teste: `docker compose -f compose.prod.yml exec scheduler node apps/web/scripts/scheduler.mjs run lembretes`. Responde `status=200`; só chega mensagem se houver evento pendente (plano do mês ainda não concluído ou mudança recente da Selic).

O registro dos envios fica na tabela `notification_log`. Para mandar de novo um aviso, apague a linha dele.

O lugar de conferir se os jobs estão em dia é `GET /api/saude` (frescor de cada fonte). Um job perdido (servidor desligado no horário) roda na próxima janela.

## Se o servidor for perdido

1. Prepare outra máquina com Docker (ARM64 ou AMD64) e refaça [Primeira ida para produção](#primeira-ida-para-produção) com o mesmo `.env` (guardado no gerenciador de senhas) e com o DNS apontando para ela, **sem** criar conta.
2. Antes do host no proxy, restaure a última cópia: `docker compose -f compose.prod.yml exec backup restore.sh latest --sobre-o-banco-do-app`.
3. Crie o host no proxy e verifique.

Sem a `RESTIC_PASSWORD`, as cópias não abrem: ela precisa existir fora do servidor.
