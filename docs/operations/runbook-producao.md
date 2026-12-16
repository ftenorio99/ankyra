# Runbook de produção

Como publicar, operar, copiar e restaurar o Ankyra em produção pelo padrão do `stoa` (ADR 0013, SPEC-134). Todas as ações deste documento rodam na sua máquina, no servidor ou nos painéis, e são **ação do Fernando**: o agente não as executa.

## Visão geral

| Peça | Onde |
|---|---|
| Servidor | Máquina `n8n` (acesso por Tailscale: `ssh root@n8n`), Ubuntu ARM64 com Docker e Compose |
| Endereço | `https://ankyra.blackboxinovacao.com.br`, pelo Nginx Proxy Manager, com destino `ankyra-prod-web:3000` |
| Publicação | `app-publish ankyra-prod deploy\|rollback\|version`, do `stoa`, na sua máquina. Ele gera a imagem `ankyra:<tag>` com `make release-images` (linux/arm64), envia por SSH e chama o `app-deploy` no servidor |
| Pilha | `/opt/ankyra-prod`: `compose.yaml` e `app.conf` (de `deploy/prod/`) e `.env` (600). Serviços `db` (`ankyra-prod-db`, Postgres 19), `web` (`ankyra-prod-web`) e `scheduler`. Durante o deploy, também `migrate` e `web-candidate` |
| Banco | Volume `ankyra-prod_db-data` |
| Cópias | `backup-bancos.sh` do servidor (todo dia às 6h10 UTC, 03h10 em São Paulo; 14 dias em `/var/backups/bancos`) e cópia cifrada para o R2 pelo `offsite-backup` do `stoa` (7h00 UTC). O `app-deploy` também faz um dump antes de cada deploy (`/var/backups/deploy/ankyra-prod`, os 5 últimos) |
| Jobs | Serviço `scheduler` (seção [Jobs](#jobs)) |

**Memória.** O servidor é compartilhado e tem pouca RAM livre. Uso medido: `web` ~140 MB, `db` ~70 MB e `scheduler` ~15 MB. Os tetos (`db` 256 MB, `web` 320 MB, `scheduler` 64 MB) não são reservados, só limitam. Cada serviço roda sem swap extra e com `oom_score_adj: 500`: se a máquina inteira ficar sem memória, o kernel escolhe um contêiner do Ankyra antes dos vizinhos. O deploy só começa com 416 MiB disponíveis (`MIN_DEPLOY_MIB`), espaço para o `web-candidate`.

## Publicar

Na sua máquina, com o `stoa` instalado:

```bash
app-publish ankyra-prod deploy     # publica a main
app-publish ankyra-prod version    # versão no ar
app-publish ankyra-prod rollback   # volta para a versão anterior
```

O `deploy` faz, nesta ordem: confere a memória; sobe o `db` sem recriá-lo; faz o dump; roda o `migrate`; testa o `web-candidate` ao lado da versão no ar, que precisa ficar saudável em até 60 s; e troca `web` e `scheduler`. Se a migração falhar ou o candidato não ficar saudável, a versão no ar continua. O `rollback` troca a imagem, mas não desfaz migrações: se a versão nova migrou, restaure o dump feito antes dela ([Restaurar](#restaurar)).

## Operar no servidor

O `compose.yaml` exige a versão, então o `docker compose` direto não funciona. Use a ação `compose` do `app-deploy`, que põe a versão registrada:

```bash
app-deploy ankyra-prod compose ps
app-deploy ankyra-prod compose logs --tail 50 web
app-deploy ankyra-prod compose up -d --wait web scheduler   # depois de mudar o .env
app-deploy ankyra-prod compose up -d --wait db              # depois de mudar a definição do banco
```

## Troca da pilha antiga para a nova (uma vez só)

Leva a produção de `/opt/ankyra` (GHCR, Postgres 18, cópias pelo container `backup`) para `/opt/ankyra-prod` (`stoa`, Postgres 19, `backup-bancos.sh`). Rode **uma caixa por vez** e só passe para a próxima com a conferência da anterior certa. O banco 18 (volume `ankyra_db-data`) não é tocado em nenhum passo e fica 30 dias como volta.

A versão no ar é a `872e381`. Ela **não grava o batimento** que o healthcheck do `scheduler` confere (SPEC-134). Por isso, nesta troca, ela roda só com o `web`. O `scheduler` sobe no primeiro deploy (passo 8), e o `rollback` para ela não serve (passo 9).

### Passo 0: antes de começar

- A `main` com a SPEC-134 está mergeada, e o CI está verde.
- Escolha um horário fora da agenda dos jobs (seção [Jobs](#jobs)): entre o passo 5 e o passo 8, o agendador fica parado.
- No servidor: `free -m` (coluna "available" acima de ~700 MiB, já que as duas pilhas ficam de pé juntas) e `df -h /` (~2 GB livres).

### Passo 1: instalar a pilha nova

Na sua máquina:

```bash
app-publish ankyra-prod install
```

No servidor, grave o `.env` novo direto do `.env` de hoje, só com as variáveis que a pilha nova usa. A lista diz o que entra, e não o que sai: assim, nenhum valor aparece na tela e as linhas comentadas do `.env` antigo (como as do restic) não passam. `ANKYRA_IMAGE_TAG`, `RESTIC_*`, `AWS_*` e `ANKYRA_FIRST_ACCESS_*` deixam de existir e ficam de fora:

```bash
grep -E '^(ANKYRA_DOMAIN|NPM_NETWORK|POSTGRES_|BETTER_AUTH_|JOBS_|PLUGGY_|TELEGRAM_)' /opt/ankyra/.env > /opt/ankyra-prod/.env
chmod 600 /opt/ankyra-prod/.env
cut -d= -f1 /opt/ankyra-prod/.env   # só os nomes
```

Confira pelos nomes: as variáveis do `env.example` estão todas no `.env` novo. Se faltar alguma (por exemplo, `ANKYRA_DOMAIN`, que o `.env` de hoje pode não ter), acrescente-a com `nano /opt/ankyra-prod/.env`.

### Passo 2: registrar a versão no ar

```bash
docker tag ghcr.io/ftenorio99/ankyra:872e381 ankyra:872e381
app-deploy ankyra-prod adopt 872e381
app-deploy ankyra-prod version   # 872e381
```

### Ensaio opcional: restauração 18 → 19 num banco de teste

Sem parada e antes do passo 3, se quiser ver a restauração funcionar antes do dia da troca. O app continua no ar. O banco de teste é um container descartável, sem rede e sem senha, que não toca a pilha antiga nem a nova:

```bash
free -m   # o banco de teste usa até 256 MB
cat > /root/ankyra-contagens.sql << 'SQL'
SELECT table_schema || '.' || table_name,
       (xpath('/row/c/text()', query_to_xml(format('SELECT count(*) AS c FROM %I.%I', table_schema, table_name), false, true, '')))[1]::text
FROM information_schema.tables
WHERE table_schema IN ('public', 'drizzle') AND table_type = 'BASE TABLE'
ORDER BY 1;
SQL
cd /opt/ankyra
docker compose -f compose.prod.yml exec -T db sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -At -F " " -f -' < /root/ankyra-contagens.sql > /root/ankyra-contagens-ensaio-18.txt
(umask 077 && docker compose -f compose.prod.yml exec -T db sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc' > /root/ankyra-ensaio.dump)
docker run -d --name ankyra-ensaio-19 --network none --memory 256m -e POSTGRES_HOST_AUTH_METHOD=trust -e POSTGRES_USER=ensaio -e POSTGRES_DB=ensaio postgres:19.0-alpine
# Pelo TCP (-h): o servidor temporário da inicialização só ouve no socket, então "pronto" aqui é o servidor final.
for i in $(seq 60); do docker exec ankyra-ensaio-19 pg_isready -h 127.0.0.1 -U ensaio -d ensaio > /dev/null && break; sleep 1; done
docker exec ankyra-ensaio-19 pg_isready -h 127.0.0.1 -U ensaio -d ensaio   # accepting connections; se não, pare e apague o banco de teste
docker exec -i ankyra-ensaio-19 pg_restore -U ensaio -d ensaio --no-owner --no-privileges < /root/ankyra-ensaio.dump; echo "saída: $?"   # 0
docker exec ankyra-ensaio-19 psql -U ensaio -d ensaio -Atc "SHOW server_version"   # 19.0
docker exec -i ankyra-ensaio-19 psql -U ensaio -d ensaio -At -F " " -f - < /root/ankyra-contagens.sql > /root/ankyra-contagens-ensaio-19.txt
diff /root/ankyra-contagens-ensaio-18.txt /root/ankyra-contagens-ensaio-19.txt && echo "contagens iguais"
```

Com o app no ar, uma tabela que recebeu escrita entre a contagem e o dump pode diferir em poucas linhas. O que o ensaio confere é o `pg_restore` sair com 0, a versão 19.0 e as mesmas tabelas, com a mesma contagem em `drizzle.__drizzle_migrations`. Ao terminar, apague o banco de teste, o volume anônimo dele (onde ficou a cópia restaurada, com dados reais) e os arquivos do ensaio:

```bash
docker rm -fv ankyra-ensaio-19   # o -v apaga também o volume anônimo do container
rm /root/ankyra-ensaio.dump /root/ankyra-contagens-ensaio-18.txt /root/ankyra-contagens-ensaio-19.txt
```

### Passo 3: início da parada, dump e contagens do banco 18

```bash
cd /opt/ankyra
docker compose -f compose.prod.yml stop web scheduler backup
(umask 077 && docker compose -f compose.prod.yml exec -T db sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc' > /root/ankyra-18.dump)
docker compose -f compose.prod.yml exec -T db pg_restore --list < /root/ankyra-18.dump | head -5   # lista sem erro
```

Contagens por tabela e das migrações aplicadas, com o banco 18 ainda no ar:

```bash
cat > /root/ankyra-contagens.sql << 'SQL'
SELECT table_schema || '.' || table_name,
       (xpath('/row/c/text()', query_to_xml(format('SELECT count(*) AS c FROM %I.%I', table_schema, table_name), false, true, '')))[1]::text
FROM information_schema.tables
WHERE table_schema IN ('public', 'drizzle') AND table_type = 'BASE TABLE'
ORDER BY 1;
SQL
docker compose -f compose.prod.yml exec -T db sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -At -F " " -f -' < /root/ankyra-contagens.sql > /root/ankyra-contagens-18.txt
cat /root/ankyra-contagens-18.txt   # uma linha por tabela, inclusive drizzle.__drizzle_migrations
```

### Passo 4: banco novo, restauração e comparação

```bash
free -m
app-deploy ankyra-prod compose up -d --wait db
docker exec -i ankyra-prod-db sh -c 'pg_restore -U "$POSTGRES_USER" -d "$POSTGRES_DB" --no-owner --no-privileges' < /root/ankyra-18.dump; echo "saída: $?"   # 0
docker exec ankyra-prod-db sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Atc "SHOW server_version"'   # 19.0
docker exec -i ankyra-prod-db sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -At -F " " -f -' < /root/ankyra-contagens.sql > /root/ankyra-contagens-19.txt
diff /root/ankyra-contagens-18.txt /root/ankyra-contagens-19.txt && echo "contagens iguais"
```

Se o `pg_restore` sair com código diferente de 0 ou o `diff` mostrar alguma linha, pare e vá para a [volta](#volta-antes-do-passo-8).

### Passo 5: só o `web` na `872e381`, sobre o banco novo

```bash
app-deploy ankyra-prod compose up -d --wait web
docker exec ankyra-prod-web wget -qO- http://127.0.0.1:3000/api/saude   # JSON com o banco no ar
```

O `scheduler` não sobe aqui: o da `872e381` nunca ficaria saudável e o `--wait` falharia.

### Passo 6: fim da parada, destino no Nginx Proxy Manager

No painel do NPM (porta 81), no host `ankyra.blackboxinovacao.com.br`:

- *Forward Hostname:* troque `ankyra-web` por `ankyra-prod-web` (porta `3000`);
- *Custom locations:* na `/api/jobs/`, troque o destino também para `ankyra-prod-web` e mantenha o `deny all;`.

**Se o painel responder "Internal Error" ao salvar:** a custom location grava o nome do container direto no `proxy_pass`, e o NPM roda `nginx -t` antes de salvar. Com o `ankyra-web` parado, o nome não resolve, o teste falha (`host not found in upstream "ankyra-web"`) e o NPM recusa a alteração, mesmo a que corrige o destino. Não reinicie o NPM enquanto o `nginx -t` falhar: ele pode não subir, e com ele caem todos os sites do servidor. Ligue o `ankyra-web` só durante o salvamento (ele não recebe tráfego, e o migrador dele não tem nada a aplicar no banco 18):

```bash
docker start ankyra-web
docker exec npm-app-1 nginx -t 2>&1 | tail -1    # test is successful
# salve no painel, depois:
grep -n -E 'set \$server|proxy_pass' /root/npm/data/nginx/proxy_host/*.conf | grep ankyra   # ankyra-prod-web nas duas
docker stop ankyra-web
docker exec npm-app-1 nginx -t 2>&1 | tail -1    # test is successful
```

Antes de salvar, o site pode continuar respondendo por coincidência: o `ankyra-prod-web` pode herdar o endereço que o `ankyra-web` tinha na rede do NPM, e o nginx guarda esse endereço por um tempo. Confira sempre o destino no arquivo do host, não só a resposta do site.

Teste no navegador (entrar, Hoje, Posições) e:

```bash
curl -s https://ankyra.blackboxinovacao.com.br/api/saude
curl -s -o /dev/null -w '%{http_code}\n' -X POST https://ankyra.blackboxinovacao.com.br/api/jobs/selic   # 403
```

### Passo 7: backup do banco novo

Entra antes do deploy para o banco novo estar na rotina mesmo que o deploy fique para outro dia.

```bash
nano /etc/backup-bancos.conf
```

Acrescente a linha **com as aspas**, com o usuário e o banco do `.env` (`POSTGRES_USER` e `POSTGRES_DB`):

```text
"ankyra-prod-db|<usuário>|<banco>"
```

Sem as aspas, a rotina não faz o backup e ainda diz que concluiu. Teste a rotina na hora:

```bash
/usr/local/sbin/backup-bancos.sh
ls -l /var/backups/bancos | grep ankyra-prod   # dump de hoje, com tamanho maior que zero
```

No dia seguinte, confira o dump da madrugada em `/var/backups/bancos` e a cópia no R2 (`offsite-backup check` e o log do timer, como em `docs/backup.md` do `stoa`).

### Passo 8: primeiro deploy pelo `stoa`

Na sua máquina:

```bash
app-publish ankyra-prod deploy
```

Ele aplica a migração `0023` e sobe o `scheduler` pela primeira vez na pilha nova. Depois, dispare à mão os jobs cujo horário passou desde o passo 3:

```bash
app-deploy ankyra-prod compose exec scheduler node apps/web/scripts/scheduler.mjs run <job>   # status=200
```

**Se a troca falhar:** o `app-deploy` tenta voltar `web` e `scheduler` para a `872e381`. O `web` volta, mas o `scheduler` dela não fica saudável, e o `app-deploy` termina com "ATENÇÃO". Nesse caso:

```bash
app-deploy ankyra-prod compose ps                # ankyra-prod-web healthy, na 872e381
app-deploy ankyra-prod compose stop scheduler    # fica parado até o deploy da correção
```

Os jobs perdidos nesse intervalo são disparados à mão depois do deploy da correção.

### Passo 9: testes depois do primeiro deploy

```bash
docker inspect -f '{{.Config.Healthcheck.Test}}' ankyra-prod-web          # wget ... /api/saude
docker inspect -f '{{.Config.Image}}' ankyra-prod-web                     # ankyra:<tag da main>
app-deploy ankyra-prod compose ps                                         # web e scheduler healthy
app-deploy ankyra-prod version                                            # a tag da main
cat /opt/ankyra-prod/previous                                             # 872e381
```

**Não rode `rollback` agora.** O `previous` é a `872e381`, que não grava o batimento: a volta para ela deixaria o `scheduler` unhealthy. O `rollback` passa a valer a partir do segundo deploy.

### Passo 10: ensaio do `rollback` (no segundo deploy)

Quando houver uma versão nova da `main`, faça o deploy dela. O `previous` passa a ser a do passo 8, que grava o batimento. Então, na sua máquina:

```bash
app-publish ankyra-prod rollback   # ida: volta para a versão do passo 8
app-publish ankyra-prod version    # a do passo 8
app-publish ankyra-prod rollback   # volta: de novo a versão nova
app-publish ankyra-prod version    # a versão nova
```

A cada passo, no servidor, confira `docker inspect -f '{{.Config.Image}}' ankyra-prod-web` e `app-deploy ankyra-prod compose ps`.

### Volta antes do passo 8

Se algo der errado entre o passo 3 e o passo 8, a pilha antiga volta como estava. **O que foi escrito no banco novo depois do passo 5 se perde.**

1. No NPM, o destino do host e da `/api/jobs/` de volta para `ankyra-web`.
2. Tire a linha `"ankyra-prod-db|..."` do `/etc/backup-bancos.conf`, se ela já entrou.
3. No servidor:

```bash
app-deploy ankyra-prod compose stop web db
cd /opt/ankyra && docker compose -f compose.prod.yml up -d --wait
curl -s https://ankyra.blackboxinovacao.com.br/api/saude
```

**Antes de tentar a troca de novo:** o volume novo ainda tem os dados restaurados no passo 4, e uma nova restauração por cima dele daria conflito. Com o `db` novo parado, remova os containers da pilha nova e apague o volume dela. O volume `ankyra_db-data`, da pilha antiga, não é tocado:

```bash
# Primeiro, guarde o que foi escrito no banco novo depois do passo 5 (dados reais: fica só no servidor, com 600).
app-deploy ankyra-prod compose up -d --wait db
(umask 077 && docker exec ankyra-prod-db sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc' > /root/ankyra-banco-novo-antes-da-volta.dump); echo "dump: $?"   # 0
app-deploy ankyra-prod compose down   # remove os containers da pilha nova; o volume fica
docker volume rm ankyra-prod_db-data
```

Com esse dump, você decide depois se alguma escrita feita no banco novo precisa ser refeita no banco 18. Apague-o quando não precisar mais dele.

A nova tentativa recomeça no passo 3, com dump e contagens novos, porque o banco 18 recebeu escritas depois da volta.

### Passo 11: limpeza

- Logo depois da troca:
  - `docker logout ghcr.io` no servidor;
  - revogue o token clássico só com `read:packages` da conta `ftenorio99` (em <https://github.com/settings/tokens>, o que tem só esse escopo e foi usado por último na data da última subida da pilha antiga);
  - apague `/opt/ankyra/.env.bak-*`, o `.bak-manual`, `/root/ankyra-18.dump` e os arquivos de contagem em `/root` (o banco 18 continua no volume);
  - pare o banco 18 (`cd /opt/ankyra && docker compose -f compose.prod.yml stop db`). O volume fica, e a volta continua possível.
- **A partir de 2027-01-14, com a sua aprovação:** remova a pilha antiga (`cd /opt/ankyra && docker compose -f compose.prod.yml down`), a pasta `/opt/ankyra`, o volume `ankyra_db-data` e as imagens `ghcr.io/ftenorio99/*` do servidor. Apague os pacotes do GHCR no GitHub e decida o que fazer com o bucket das cópias antigas no R2: guardar até as mensais vencerem ou apagar.

## Cópias

- **Diárias:** o `backup-bancos.sh` do servidor faz o dump de `ankyra-prod-db` às 6h10 UTC e guarda 14 dias em `/var/backups/bancos`. O `offsite-backup` do `stoa` envia a cópia cifrada para o R2 às 7h00 UTC.
- **Antes de cada deploy:** o `app-deploy` faz um dump em `/var/backups/deploy/ankyra-prod` (`<data>-antes-de-<tag>.dump`), confere com `pg_restore --list` e guarda os 5 últimos.
- A linha do Ankyra no `/etc/backup-bancos.conf` é `"ankyra-prod-db|<usuário>|<banco>"`, **com as aspas**.

## Restaurar

Apaga o banco do app e o substitui por um dump (o de antes de um deploy ou um de `/var/backups/bancos`):

```bash
app-deploy ankyra-prod compose stop web scheduler
docker exec ankyra-prod-db sh -c 'psql -U "$POSTGRES_USER" -d postgres -c "DROP DATABASE \"$POSTGRES_DB\" WITH (FORCE)" -c "CREATE DATABASE \"$POSTGRES_DB\""'
docker exec -i ankyra-prod-db sh -c 'pg_restore -U "$POSTGRES_USER" -d "$POSTGRES_DB" --no-owner --no-privileges' < <dump>
app-deploy ankyra-prod compose up -d --wait web scheduler
```

Antes de restaurar de verdade, faça um dump do estado atual. Para comparar sem apagar nada, restaure num banco temporário e compare as contagens com o `/root/ankyra-contagens.sql` do passo 3.

## Jobs

O serviço `scheduler` usa a imagem do app e chama as rotas `/api/jobs/*` pela rede interna (`http://web:3000`), no fuso `America/Sao_Paulo`. A agenda fica em `apps/web/scripts/scheduler.mjs`:

| Job | Quando |
|---|---|
| `selic` | todo dia, 20:00 |
| `focus` | segunda, 10:00 |
| `series-mensais` | dias 3 e 6, 09:00 |
| `open-finance` | todo dia, 07:00 |
| `lembretes` | todo dia, 08:00 e 20:10 |

O laço grava um batimento em `/tmp/ankyra-scheduler-heartbeat` a cada minuto. O healthcheck dá `unhealthy` se ele tiver mais de 2 minutos.

Erro de rede, 502 e 503 são repetidos até 3 vezes (esperas de 30 s e 2 min); 401 não. Cada execução vira uma linha no log, sem segredo nem corpo da resposta:

```bash
app-deploy ankyra-prod compose logs --tail 50 scheduler
app-deploy ankyra-prod compose exec scheduler node apps/web/scripts/scheduler.mjs run selic   # disparo manual
```

| Status | Significa |
|---|---|
| 200 | Job concluído |
| 401 | `JOBS_SECRET` do `scheduler` diferente do `web` |
| 502 | A fonte externa falhou; o último dado continua valendo e o erro fica no frescor |
| 503 | `JOBS_SECRET` ausente ou curto no `web` |
| erro-de-rede | O `web` não respondeu |

O lugar de conferir se os jobs estão em dia é `GET /api/saude` (frescor de cada fonte). Um job perdido (servidor desligado no horário) roda na próxima janela.

## Lembretes pelo Telegram

O job `lembretes` manda, uma vez por evento, o lembrete "o plano de {mês} está disponível" e o aviso "a meta Selic mudou" (SPEC-94). As mensagens não levam valores da carteira. Sem as duas variáveis abaixo, o job roda sem enviar nada. Só o `web` as recebe; o `web-candidate` não, para não enviar mensagens durante o deploy.

1. No Telegram, abra uma conversa com **@BotFather**, envie `/newbot`, escolha um nome e um usuário terminado em `bot`. Ele responde com o **token**: guarde no gerenciador de senhas.
2. Abra a conversa com o seu bot novo e mande qualquer mensagem (por exemplo, `/start`). Sem isso o bot não consegue escrever para você.
3. Descubra o seu **chat_id**: no seu computador, abra `https://api.telegram.org/bot<TOKEN>/getUpdates` e procure `"chat":{"id": ...}` (um número).
4. No `/opt/ankyra-prod/.env`, preencha `TELEGRAM_BOT_TOKEN` e `TELEGRAM_CHAT_ID` e recrie o `web`: `app-deploy ankyra-prod compose up -d --wait web`.
5. Teste: `app-deploy ankyra-prod compose exec scheduler node apps/web/scripts/scheduler.mjs run lembretes`. Responde `status=200`; só chega mensagem se houver evento pendente (plano do mês ainda não concluído ou mudança recente da Selic).

O registro dos envios fica na tabela `notification_log`. Para mandar de novo um aviso, apague a linha dele.

**Pluggy:** no painel da Pluggy, a URL do webhook é `https://ankyra.blackboxinovacao.com.br/api/open-finance/webhook`. Troque `PLUGGY_ENVIRONMENT` para `production` só quando decidir ligar as instituições reais.

## Se o servidor for perdido

Siga a recuperação do `stoa` (`docs/backup.md`, seção do servidor perdido), que traz de volta os dumps, os `.env` e a configuração do NPM a partir da cópia no R2. Para o Ankyra:

1. `app-publish ankyra-prod install` e o `.env` da cópia em `/opt/ankyra-prod/`.
2. `app-deploy ankyra-prod compose up -d --wait db` e a restauração do último dump, como em [Restaurar](#restaurar).
3. `app-publish ankyra-prod deploy`, o host no NPM com destino `ankyra-prod-web` e a linha no `/etc/backup-bancos.conf`.
