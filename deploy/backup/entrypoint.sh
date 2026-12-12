#!/bin/sh
# O crond não repassa o ambiente do contêiner aos jobs: grava as variáveis necessárias
# num arquivo só do root, lido por backup.sh. Nada é impresso.
set -eu
umask 077
: > /run/backup.env
for name in PGHOST PGPORT PGUSER PGPASSWORD PGDATABASE \
  RESTIC_REPOSITORY RESTIC_PASSWORD AWS_ACCESS_KEY_ID AWS_SECRET_ACCESS_KEY \
  AWS_DEFAULT_REGION RESTIC_KEEP_DAILY RESTIC_KEEP_WEEKLY RESTIC_KEEP_MONTHLY TZ; do
  eval "value=\${$name-}"
  if [ -n "$value" ]; then
    printf "export %s='%s'\n" "$name" "$(printf '%s' "$value" | sed "s/'/'\\\\''/g")" >> /run/backup.env
  fi
done
exec "$@"
