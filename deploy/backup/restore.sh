#!/bin/sh
# Restauração de uma cópia do Ankyra (SPEC-92).
#   restore.sh <snapshot|latest> [banco-destino]                     restaura num banco separado
#   restore.sh <snapshot|latest> --sobre-o-banco-do-app              restaura no banco do app (pede confirmação)
# Ao final compara a contagem de linhas de cada tabela com a do banco do app.
# Imprime só ids, nomes de tabela e contagens; nunca senhas nem dados.
set -eu
if [ -f /run/backup.env ]; then . /run/backup.env; fi

: "${PGDATABASE:?PGDATABASE não definida}"
: "${RESTIC_REPOSITORY:?RESTIC_REPOSITORY não definida}"
: "${RESTIC_PASSWORD:?RESTIC_PASSWORD não definida}"
export RESTIC_REPOSITORY RESTIC_PASSWORD

snapshot="${1:-}"
if [ -z "$snapshot" ]; then
  echo "uso: restore.sh <snapshot|latest> [banco-destino | --sobre-o-banco-do-app]" >&2
  exit 2
fi
app_db="$PGDATABASE"
target="${2:-ankyra_restore_check}"

if [ "$target" = "--sobre-o-banco-do-app" ]; then
  target="$app_db"
  echo "Isto apaga o banco \"$app_db\" e o substitui pela cópia $snapshot."
  printf 'Digite o nome do banco para confirmar: '
  read -r answer || answer=""
  if [ "$answer" != "$app_db" ]; then
    echo "Confirmação não confere; nada foi alterado." >&2
    exit 1
  fi
elif [ "$target" = "$app_db" ]; then
  echo "Para restaurar no banco do app use --sobre-o-banco-do-app." >&2
  exit 1
fi

log() { echo "$(date '+%Y-%m-%d %H:%M:%S') restore: $*"; }

tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
dump="$tmp/ankyra.dump"

if [ "$snapshot" = "latest" ]; then
  restic dump --tag ankyra-db latest /ankyra.dump > "$dump"
else
  restic dump "$snapshot" /ankyra.dump > "$dump"
fi
log "cópia $snapshot baixada ($(wc -c < "$dump" | tr -d ' ') bytes)"

# Base de manutenção para recriar o banco de destino.
psql -X -q -v ON_ERROR_STOP=1 -d postgres \
  -c "DROP DATABASE IF EXISTS \"$target\" WITH (FORCE)" \
  -c "CREATE DATABASE \"$target\"" > /dev/null
pg_restore --no-owner --exit-on-error -d "$target" "$dump"
log "restaurada no banco \"$target\""

# Comparação das contagens com o banco do app.
count_rows() {
  psql -X -At -d "$1" -c "
    SELECT format('SELECT %L || ''|'' || count(*) FROM %I.%I;', table_schema || '.' || table_name, table_schema, table_name)
    FROM information_schema.tables
    WHERE table_type = 'BASE TABLE' AND table_schema NOT IN ('pg_catalog', 'information_schema')
    ORDER BY 1" | psql -X -At -d "$1" | sort
}

if [ "$target" = "$app_db" ]; then
  count_rows "$target" | sed 's/|/: /'
  log "restauração sobre o banco do app concluída"
  exit 0
fi

count_rows "$app_db" > "$tmp/app.txt"
count_rows "$target" > "$tmp/restored.txt"
echo "tabela | app | cópia"
awk -F '|' 'NR == FNR { app[$1] = $2; next } { print $1 " | " (($1 in app) ? app[$1] : "-") " | " $2; delete app[$1] }
  END { for (t in app) print t " | " app[t] " | -" }' "$tmp/app.txt" "$tmp/restored.txt"
if cmp -s "$tmp/app.txt" "$tmp/restored.txt"; then
  log "contagens iguais às do banco do app"
else
  log "contagens diferentes das do banco do app (esperado se o app gravou depois da cópia)"
fi
