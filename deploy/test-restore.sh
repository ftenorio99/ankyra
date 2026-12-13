#!/usr/bin/env bash
# Teste do Compose de produção e da restauração das cópias (SPEC-92 CA2, CA4, CA6 a CA9; SPEC-93 CA2, CA7).
# Uso: deploy/test-restore.sh <imagem-do-app>   (ex.: ghcr.io/ftenorio99/ankyra:teste, já construída)
# Sobe db, web, backup e scheduler com um repositório restic em pasta local, grava dados de exemplo,
# faz a cópia, apaga o banco, restaura e confere que tudo voltou igual. Não usa rede externa além do BCB.
set -euo pipefail

image="${1:?uso: deploy/test-restore.sh <imagem-do-app>}"
here="$(cd "$(dirname "$0")" && pwd)"
work="$(mktemp -d)"
project="ankyra-teste-restauracao"
proxy_net="ankyra_teste_proxy"
restic_password="senha-restic-de-teste-$(date +%s%N)"
db_password="senhadb$(date +%s%N)"
jobs_secret="segredo-jobs-de-teste-0123456789abcdef-$(date +%s)"

cp "$here/compose.prod.yml" "$here/compose.primeiro-acesso.yml" "$work/"
cp -r "$here/backup" "$work/backup"
mkdir -p "$work/restic-local"
chmod 777 "$work/restic-local"
cat > "$work/.env" <<ENV
POSTGRES_USER=ankyra
POSTGRES_PASSWORD=$db_password
POSTGRES_DB=ankyra
ANKYRA_DOMAIN=ankyra.teste.invalid
ANKYRA_IMAGE_TAG=teste
NPM_NETWORK=$proxy_net
BETTER_AUTH_SECRET=segredo-auth-de-teste-0123456789abcdef
JOBS_SECRET=$jobs_secret
RESTIC_REPOSITORY=/restic-local
RESTIC_PASSWORD=$restic_password
RESTIC_LOCAL_DIR=$work/restic-local
ENV
docker tag "$image" ghcr.io/ftenorio99/ankyra:teste

compose() { docker compose -p "$project" --project-directory "$work" -f "$work/compose.prod.yml" "$@"; }
psql_db() { compose exec -T db psql -X -v ON_ERROR_STOP=1 -U ankyra -At "$@"; }
log_file="$work/saida.log"
fail() { echo "FALHOU: $*" >&2; tail -n 5 "$log_file" >&2 2> /dev/null || true; exit 1; }
cleanup() {
  compose down -v --remove-orphans > /dev/null 2>&1 || true
  docker network rm "$proxy_net" > /dev/null 2>&1 || true
  rm -rf "$work" 2> /dev/null || sudo rm -rf "$work" 2> /dev/null || true
}
trap cleanup EXIT
docker network create "$proxy_net" > /dev/null

echo "== CA4: nenhuma porta publicada; redes e limites de memória"
config="$(compose config --format json)"
echo "$config" | jq -e '[.services[] | select(.ports != null and (.ports | length) > 0)] | length == 0' > /dev/null \
  || fail "há porta publicada no compose.prod.yml"
echo "$config" | jq -e '.services.db.networks | keys == ["internal"]' > /dev/null || fail "db fora da rede interna"
echo "$config" | jq -e '.services.backup.networks | keys == ["internal"]' > /dev/null || fail "backup fora da rede interna"
echo "$config" | jq -e '.services.scheduler.networks | keys == ["internal"]' > /dev/null || fail "scheduler fora da rede interna"
echo "$config" | jq -e '.services.web.networks | keys == ["internal", "proxy"]' > /dev/null || fail "web sem as redes interna e do proxy"
echo "$config" | jq -e '[.services[] | select(.mem_limit == null)] | length == 0' > /dev/null || fail "serviço sem limite de memória"
echo "$config" | jq -e '[.services[] | select(.memswap_limit != .mem_limit or .oom_score_adj != 500)] | length == 0' > /dev/null \
  || fail "serviço sem memswap_limit igual ao mem_limit ou sem oom_score_adj 500"
echo "$config" | jq -e '([.services[].mem_limit | tonumber] | add) <= 850000000' > /dev/null || fail "soma dos limites de memória acima de 850 MB"
echo "$config" | jq -e '.services.scheduler.environment.TZ == "America/Sao_Paulo"' > /dev/null || fail "scheduler sem TZ"
first="$(docker compose -p "$project" --project-directory "$work" -f "$work/compose.prod.yml" -f "$work/compose.primeiro-acesso.yml" config --format json)"
echo "$first" | jq -e '[.services[] | (.ports // [])[] | "\(.host_ip):\(.published)"] | sort == ["127.0.0.1:3020", "127.0.0.1:5433"]' > /dev/null \
  || fail "primeiro acesso deveria publicar só 127.0.0.1:3020 (app) e 127.0.0.1:5433 (banco)"
first_custom="$(ANKYRA_FIRST_ACCESS_PORT=3030 ANKYRA_FIRST_ACCESS_DB_PORT=5434 docker compose -p "$project" --project-directory "$work" \
  -f "$work/compose.prod.yml" -f "$work/compose.primeiro-acesso.yml" config --format json)"
echo "$first_custom" | jq -e '[.services[] | (.ports // [])[] | "\(.host_ip):\(.published)"] | sort == ["127.0.0.1:3030", "127.0.0.1:5434"]' > /dev/null \
  || fail "as variáveis ANKYRA_FIRST_ACCESS_PORT e ANKYRA_FIRST_ACCESS_DB_PORT não foram respeitadas"

echo "== CA2: sobe o Compose e o app responde /api/saude"
compose -f "$work/compose.primeiro-acesso.yml" up -d --build --wait db web backup > /dev/null 2>&1
code="$(curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:3020/api/saude)"
[ "$code" = "200" ] || fail "/api/saude respondeu $code"

echo "== dados de exemplo: usuário pela API, posição e fechamento por SQL"
code="$(curl -s -o /dev/null -w '%{http_code}' -H 'content-type: application/json' -H 'origin: http://localhost:3000' \
  -d '{"email":"teste@example.com","password":"senha-de-teste-123","name":"Teste"}' \
  http://127.0.0.1:3020/api/auth/sign-up/email)"
[ "$code" = "200" ] || fail "cadastro respondeu $code"
psql_db -d ankyra > /dev/null <<'SQL'
INSERT INTO positions (user_id, code, mapping, asset_class, value_cents)
  SELECT id, 'TESOURO-SELIC', 'manual', 'anchor', 123456 FROM "user";
INSERT INTO month_closes (user_id, competence, methodology_version, signal_state, plan_type, outside_calendar,
  contribution_cents, value_before_cents, positions, computed_orders, executable_orders, min_order_cents,
  round_lot_cents, concluded_at)
  SELECT id, '2026-11', 'v1', 'inside', 'contribution', false, 100000, 123456,
    '[{"code":"TESOURO-SELIC"}]', '[]', '[]', 10000, 100, '2026-12-01T12:00:00Z' FROM "user";
SQL
before_close="$(psql_db -d ankyra -c "SELECT md5(row_to_json(m)::text) FROM month_closes m")"

echo "== CA6: cópia com restic"
compose exec -T backup backup.sh 2>&1 | tee -a "$log_file"
compose exec -T backup sh -c '. /run/backup.env && restic snapshots --tag ankyra-db --json' | jq -e 'length == 1' > /dev/null \
  || fail "esperava 1 snapshot"

echo "== CA8: restore sem a opção explícita não escreve no banco do app"
if compose exec -T backup restore.sh latest ankyra >> "$log_file" 2>&1; then
  fail "restore no banco do app sem a opção deveria falhar"
fi
if echo "errado" | compose exec -T backup restore.sh latest --sobre-o-banco-do-app >> "$log_file" 2>&1; then
  fail "confirmação errada deveria falhar"
fi
[ "$(psql_db -d ankyra -c 'SELECT count(*) FROM positions')" = "1" ] || fail "banco do app foi alterado"

echo "== CA7: perde o banco do app e restaura a última cópia"
compose stop web > /dev/null
psql_db -d postgres -c 'DROP DATABASE ankyra WITH (FORCE)' -c 'CREATE DATABASE ankyra' > /dev/null
echo "ankyra" | compose exec -T backup restore.sh latest --sobre-o-banco-do-app 2>&1 | tee -a "$log_file"
after_close="$(psql_db -d ankyra -c "SELECT md5(row_to_json(m)::text) FROM month_closes m")"
[ "$before_close" = "$after_close" ] || fail "o fechamento restaurado difere do original"
[ "$(psql_db -d ankyra -c 'SELECT count(*) FROM positions')" = "1" ] || fail "posição não voltou"
[ "$(psql_db -d ankyra -c 'SELECT count(*) FROM "user"')" = "1" ] || fail "usuário não voltou"

echo "== CA7: restauração de verificação num banco separado confere as contagens"
compose exec -T backup restore.sh latest 2>&1 | tee -a "$log_file" | tail -n 1
grep -q "contagens iguais" "$log_file" || fail "contagens diferentes na restauração de verificação"

echo "== SPEC-93 CA7: o agendador dispara um job pela rede interna"
compose -f "$work/compose.primeiro-acesso.yml" up -d --wait web scheduler > /dev/null 2>&1
compose exec -T scheduler node apps/web/scripts/scheduler.mjs run selic >> "$log_file" 2>&1 || true
grep -Eq "job=selic status=(200|502) " "$log_file" || fail "o agendador não registrou o disparo da Selic"
compose logs scheduler 2>&1 | grep -q "Agendador iniciado" || fail "o agendador não subiu"

echo "== CA9: nenhum segredo na saída"
for secret in "$restic_password" "$db_password" "$jobs_secret"; do
  if grep -qF "$secret" "$log_file" || compose logs 2>&1 | grep -qF "$secret"; then
    fail "segredo apareceu na saída"
  fi
done

echo "OK: Compose de produção, cópia e restauração verificados."
