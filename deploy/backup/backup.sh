#!/bin/sh
# Cópia do banco do Ankyra (SPEC-92): pg_dump em formato custom, cifrado e guardado pelo restic,
# com retenção e verificação. Imprime só ids, tamanhos e contagens; nunca senhas nem dados.
set -eu
if [ -f /run/backup.env ]; then . /run/backup.env; fi

: "${PGDATABASE:?PGDATABASE não definida}"
: "${RESTIC_REPOSITORY:?RESTIC_REPOSITORY não definida}"
: "${RESTIC_PASSWORD:?RESTIC_PASSWORD não definida}"
KEEP_DAILY="${RESTIC_KEEP_DAILY:-7}"
KEEP_WEEKLY="${RESTIC_KEEP_WEEKLY:-4}"
KEEP_MONTHLY="${RESTIC_KEEP_MONTHLY:-12}"
export RESTIC_REPOSITORY RESTIC_PASSWORD

log() { echo "$(date '+%Y-%m-%d %H:%M:%S') backup: $*"; }

# Repositório novo: inicializa uma vez.
if ! restic cat config > /dev/null 2>&1; then
  log "inicializando o repositório"
  restic init --quiet > /dev/null
fi

tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
dump="$tmp/ankyra.dump"

log "iniciando pg_dump"
if ! pg_dump --format=custom --no-owner --file="$dump" 2> "$tmp/pg_dump.err"; then
  log "falha no pg_dump"
  exit 1
fi
# Confere que o arquivo é um dump legível antes de enviar.
if ! pg_restore --list "$dump" > /dev/null 2>&1; then
  log "dump ilegível"
  exit 1
fi
log "dump com $(wc -c < "$dump" | tr -d ' ') bytes"

if ! restic backup --quiet --host ankyra --tag ankyra-db \
  --stdin --stdin-filename ankyra.dump < "$dump"; then
  log "falha ao enviar a cópia"
  exit 1
fi
snapshot="$(restic snapshots --latest 1 --tag ankyra-db --json | sed -n 's/.*"short_id":"\([0-9a-f]*\)".*/\1/p' | tail -n 1)"
log "snapshot $snapshot gravado"

restic forget --quiet --tag ankyra-db --prune \
  --keep-daily "$KEEP_DAILY" --keep-weekly "$KEEP_WEEKLY" --keep-monthly "$KEEP_MONTHLY" > /dev/null
log "retenção aplicada ($KEEP_DAILY diárias, $KEEP_WEEKLY semanais, $KEEP_MONTHLY mensais)"

if ! restic check --quiet > /dev/null 2>&1; then
  log "falha na verificação do repositório"
  exit 1
fi
log "repositório verificado; cópia concluída"
