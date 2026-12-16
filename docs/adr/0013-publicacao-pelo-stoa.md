# ADR 0013: Publicação pelo stoa e backup pelo servidor

**Status:** aceito · **Data:** 2026-12-15 · **Origem:** issue #134 (SPEC-134) · **Substitui:** a publicação e o backup da SPEC-92, e o modo de subir o agendador da SPEC-93

## Contexto

Pela SPEC-92 e pela SPEC-93, o Ankyra era publicado assim:
- o workflow "Imagem" publicava as imagens no GHCR depois do CI verde;
- o servidor baixava a versão escrita no `.env` (`ANKYRA_IMAGE_TAG`), com `pull` e `up` feitos à mão;
- as migrações rodavam no início do contêiner `web`;
- um contêiner `backup` (restic) enviava cópias cifradas a um bucket do R2 só do Ankyra.

O servidor passou a ter um padrão único de publicação, o `stoa` (`ftenorio99/stoa`, ADRs 0001 a 0003), que o skopia, o opsonia, o kairo e o kineo já seguem. Nele, o `app-publish` gera as imagens na máquina do usuário e as envia por SSH. No servidor, o `app-deploy` faz o dump do banco, roda o migrador, testa um candidato ao lado da versão no ar e troca os serviços, com volta automática pelo healthcheck. O backup dos bancos também é do servidor: o `backup-bancos.sh` faz o dump diário, e o `offsite-backup` leva a cópia cifrada para o R2.

## Decisão

- **Publicação pelo `stoa`.** A pilha fica em `deploy/prod/` (`compose.yaml`, `app.conf`, `env.example`). A imagem `ankyra:<tag>`, com os 12 primeiros caracteres do SHA, sai de `make release-images`, para `linux/arm64`. Saem o workflow "Imagem", o GHCR e o `ANKYRA_IMAGE_TAG`.
- **Pilha.**
  - `db` em `postgres:19.0-alpine` (`ankyra-prod-db`), `web` (`ankyra-prod-web`, destino do NPM) e `scheduler`.
  - No perfil `deploy`, o `migrate` e o `web-candidate`.
  - O `app.conf` troca `web` e `scheduler` juntos (`SERVICES=web scheduler`).
- **Migrações só no `migrate`.** Nem o `CMD` da imagem nem o `web` migram. Com a migração no início do contêiner, o candidato e o `rollback` migrariam fora da ordem do `app-deploy`.
- **Candidato isolado pela rede.** O `web-candidate` fica só na rede `internal`, recebe `APP_CANDIDATE=1` e não recebe as variáveis do Telegram. Ele não recebe jobs, porque o `scheduler` chama `http://web:3000`, nem webhooks, que só chegam pelo NPM ao `ankyra-prod-web`. O app não lê `APP_CANDIDATE`.
- **Redes.** A `internal` tem `internal: true`, sem saída para a internet. Só o `web` sai, pela rede `egress`, para o BCB, o Pluggy e o Telegram, e só ele está na rede do proxy.
- **Variáveis por serviço.** Cada serviço recebe só as variáveis que usa, por `environment` explícito, e nenhum lê o `.env` inteiro (RNF-04).
- **Healthchecks.**
  - O do `web` e do `web-candidate` testa o `/api/saude`, que responde 503 sem banco, com 12 tentativas de 5 s, o que bate com `HEALTH_TIMEOUT=60`.
  - O do `scheduler` confere a idade do batimento que o laço grava a cada minuto (`/tmp/ankyra-scheduler-heartbeat`, caminho fixo no código e no compose).
- **Backup pelo servidor.** O banco entra no `/etc/backup-bancos.conf` (`"ankyra-prod-db|<usuário>|<banco>"`, com as aspas) e, por ele, no `offsite-backup`. O `app-deploy` faz ainda um dump antes de cada deploy. Saem o contêiner `backup` e o restic.
- **Teste no CI.** O job `producao` gera a imagem pelo mesmo `make release-images` (em `linux/amd64`) e roda `tests/deploy/prod-stack.sh`. O script confere as regras do `stoa` de forma estática e sobe a pilha na ordem do `app-deploy`.
- **A troca** de `/opt/ankyra` (Postgres 18) para `/opt/ankyra-prod` (Postgres 19) é do usuário, pelo runbook (`docs/operations/runbook-producao.md`). Ela é feita por dump e restauração, com contagens comparadas, e o volume antigo fica 30 dias.

## Alternativas consideradas

| Alternativa | Por que não |
|---|---|
| Manter o GHCR e só adotar o `app-deploy` | Duas publicações para manter, e um token de leitura de pacotes guardado no servidor. |
| Manter o restic ao lado do `backup-bancos.sh` | Dois backups do mesmo banco, com retenções e restaurações diferentes; o padrão do servidor já leva a cópia para o R2. |
| Migrar no início do `web` | O candidato e o `rollback` migrariam fora da ordem do `app-deploy`, sem o dump antes. |
| Desvio no app quando `APP_CANDIDATE=1` | Mais código para um caso que a rede já impede. |
| `env_file: .env` em todos os serviços | Todo segredo chegaria a todo contêiner, inclusive os que não o usam. |

## Consequências

- Publicar exige o `stoa` na máquina do usuário. O CI testa a pilha, mas não publica.
- O primeiro acesso por túnel (`compose.primeiro-acesso.yml`) sai. Num servidor novo, a conta volta com o dump restaurado.
- A versão `872e381`, a última pelo GHCR, não grava o batimento. Na troca, ela roda só com o `web`, e o `rollback` para ela não serve.
- O bucket do restic e os pacotes do GHCR ficam até 2027-01-14 e depois saem, com a aprovação do usuário.
