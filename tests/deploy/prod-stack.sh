#!/usr/bin/env bash
# Teste da pilha de produção do stoa (SPEC-134 CA1 a CA12).
# Uso: tests/deploy/prod-stack.sh <imagem-do-app>   (já construída, ex.: ankyra:0123456789ab)
#      tests/deploy/prod-stack.sh --static          (só as regras estáticas; não precisa do daemon do Docker)
#
# 1. Regras estáticas sobre deploy/prod/compose.yaml, app.conf e env.example (docker compose config + jq).
# 2. A pilha de pé num projeto de teste (ankyra-test), na ordem do app-deploy do stoa: banco, migrador,
#    candidato, troca de web e scheduler; e os healthchecks com o banco parado e de volta.
# Os segredos de teste são gerados na hora e nunca impressos. Não usa rede externa.
set -euo pipefail

image="${1:?uso: tests/deploy/prod-stack.sh <imagem-do-app> | --static}"
static_only=false
[ "$image" = "--static" ] && static_only=true && image="ankyra:000000000000"
root="$(cd "$(dirname "$0")/../.." && pwd)"
prod="$root/deploy/prod"
work="$(mktemp -d)"
project="ankyra-test"
proxy_net="ankyra_test_proxy"
wait_s=90

# Tag de 12 hex, como a do app-deploy: a da imagem, se já for uma, ou uma fixa de teste.
tag="${image##*:}"
[[ "$tag" =~ ^[0-9a-f]{12}$ ]] || tag="000000000000"

db_password="senhadb$(od -An -N12 -tx1 /dev/urandom | tr -d ' \n')"
auth_secret="segredo-auth-$(od -An -N24 -tx1 /dev/urandom | tr -d ' \n')"
jobs_secret="segredo-jobs-$(od -An -N24 -tx1 /dev/urandom | tr -d ' \n')"
cat > "$work/.env" << ENV
ANKYRA_DOMAIN=ankyra.teste.invalid
NPM_NETWORK=$proxy_net
POSTGRES_USER=ankyra
POSTGRES_PASSWORD=$db_password
POSTGRES_DB=ankyra
BETTER_AUTH_SECRET=$auth_secret
JOBS_SECRET=$jobs_secret
ENV

export COMPOSE_PROJECT_NAME="$project" APP_TAG="$tag"
compose() { docker compose --project-directory "$work" -f "$prod/compose.yaml" "$@"; }
psql_db() { compose exec -T db psql -X -v ON_ERROR_STOP=1 -U ankyra -d ankyra -At -c "$1"; }
log_file="$work/saida.log"
fail() {
  echo "FALHOU: $*" >&2
  exit 1
}
cleanup() {
  compose --profile deploy down -v --remove-orphans > /dev/null 2>&1 || true
  docker network rm "$proxy_net" > /dev/null 2>&1 || true
  rm -rf "$work"
}
trap cleanup EXIT

# Espera o estado de saúde de um contêiner, com prazo.
wait_health() {
  local container="$1" expected="$2" deadline=$((SECONDS + wait_s)) status=""
  while [ "$SECONDS" -lt "$deadline" ]; do
    status="$(docker inspect -f '{{if .State.Health}}{{.State.Health.Status}}{{end}}' "$container" 2> /dev/null || true)"
    [ "$status" = "$expected" ] && return 0
    sleep 2
  done
  fail "$container ficou '$status', e não '$expected', em ${wait_s} s"
}

echo "== CA1: o compose exige COMPOSE_PROJECT_NAME e APP_TAG"
if COMPOSE_PROJECT_NAME= compose config > /dev/null 2>&1; then fail "config passou sem COMPOSE_PROJECT_NAME"; fi
if APP_TAG= compose config > /dev/null 2>&1; then fail "config passou sem APP_TAG"; fi
config="$(compose --profile deploy config --format json)"
q() { echo "$config" | jq -e "$1" > /dev/null || fail "$2"; }
echo "$config" | jq -e --arg p "$project" '.name == $p' > /dev/null || fail "o projeto não tem o nome de COMPOSE_PROJECT_NAME"
echo "$config" | jq -e --arg i "ankyra:$tag" \
  '[.services[] | select(.image | startswith("ankyra:")) | .image] | length == 4 and all(. == $i)' > /dev/null \
  || fail "as imagens próprias não são ankyra:<APP_TAG> em web, scheduler, migrate e web-candidate"

echo "== CA2: versões exatas, sem portas, limites, logs e healthchecks"
q '[.services[] | select(.image | startswith("ankyra:") | not) | .image | test(":[0-9]+\\.[0-9]+")] | all' \
  "imagem de terceiros sem versão exata"
q '.services.db.image == "postgres:19.0-alpine"' "o banco não está em postgres:19.0-alpine"
q '[.services[] | select((.ports // []) | length > 0)] | length == 0' "há porta publicada"
q '[.services[] | select(.mem_limit == null or .memswap_limit != .mem_limit or .oom_score_adj != 500)] | length == 0' \
  "serviço sem mem_limit igual ao memswap_limit ou sem oom_score_adj 500"
q '[.services[] | (.security_opt // []) | index("no-new-privileges:true")] | all(. != null)' \
  "serviço sem no-new-privileges"
q '[.services[] | .logging.driver == "json-file" and .logging.options["max-size"] != null and .logging.options["max-file"] != null] | all' \
  "serviço sem log json-file limitado"
q '[.services | to_entries[] | select(.key != "migrate") | .value.healthcheck | . != null and (.disable // false) == false and (.test | length) > 0] | all' \
  "serviço de longa duração sem healthcheck"

echo "== CA3: redes"
q '.services.db.networks | keys == ["internal"]' "db fora da rede interna"
q '.services.scheduler.networks | keys == ["internal"]' "scheduler fora da rede interna"
q '.services.migrate.networks | keys == ["internal"]' "migrate fora da rede interna"
q '.services["web-candidate"].networks | keys == ["internal"]' "web-candidate fora da rede interna"
q '.services.web.networks | keys == ["egress", "internal", "proxy"]' "web sem as redes internal, egress e proxy"
q '[.services | to_entries[] | select(.value.networks | has("proxy")) | .key] == ["web"]' "outro serviço além do web na rede do proxy"
q '.networks.internal.internal == true' "a rede internal tem saída para a internet"
q '.networks.proxy.external == true' "a rede do proxy não é externa"
echo "$config" | jq -e --arg n "$proxy_net" '.networks.proxy.name == $n' > /dev/null || fail "a rede do proxy não segue NPM_NETWORK"
default_net="$(NPM_NETWORK= compose config --format json | jq -r '.networks.proxy.name')"
[ "$default_net" = "npm_default" ] || fail "sem NPM_NETWORK, a rede do proxy não é npm_default"

echo "== CA4: perfis, nomes e memória"
q '.services.migrate.profiles == ["deploy"] and .services["web-candidate"].profiles == ["deploy"]' \
  "migrate e web-candidate fora do perfil deploy"
q '[.services | to_entries[] | select(.key != "migrate" and .key != "web-candidate") | .value.profiles] | all(. == null)' \
  "serviço permanente com perfil"
echo "$config" | jq -e --arg p "$project" '.services.db.container_name == "\($p)-db" and .services.web.container_name == "\($p)-web"' \
  > /dev/null || fail "container_name do db ou do web fora de <projeto>-db e <projeto>-web"
q '([.services.db, .services.web, .services.scheduler | .mem_limit | tonumber] | add) <= 850000000' \
  "soma dos limites de db, web e scheduler acima de 850 MB"

echo "== CA5: variáveis por serviço"
q '[.services[] | has("env_file")] | any | not' "serviço com env_file"
env_keys() { echo "$config" | jq -c --arg s "$1" '.services[$s].environment | keys'; }
web_keys='["BETTER_AUTH_SECRET","BETTER_AUTH_URL","DATABASE_URL","JOBS_SECRET","NODE_OPTIONS","PLUGGY_CLIENT_ID","PLUGGY_CLIENT_SECRET","PLUGGY_ENVIRONMENT","PLUGGY_WEBHOOK_SECRET","TELEGRAM_BOT_TOKEN","TELEGRAM_CHAT_ID","TZ"]'
candidate_keys='["APP_CANDIDATE","BETTER_AUTH_SECRET","BETTER_AUTH_URL","DATABASE_URL","JOBS_SECRET","NODE_OPTIONS","PLUGGY_CLIENT_ID","PLUGGY_CLIENT_SECRET","PLUGGY_ENVIRONMENT","PLUGGY_WEBHOOK_SECRET","TZ"]'
[ "$(env_keys db)" = '["POSTGRES_DB","POSTGRES_PASSWORD","POSTGRES_USER","TZ"]' ] || fail "variáveis do db: $(env_keys db)"
[ "$(env_keys web)" = "$web_keys" ] || fail "variáveis do web: $(env_keys web)"
[ "$(env_keys web-candidate)" = "$candidate_keys" ] || fail "variáveis do web-candidate: $(env_keys web-candidate)"
[ "$(env_keys migrate)" = '["DATABASE_URL","TZ"]' ] || fail "variáveis do migrate: $(env_keys migrate)"
[ "$(env_keys scheduler)" = '["JOBS_BASE_URL","JOBS_SECRET","NODE_OPTIONS","TZ"]' ] || fail "variáveis do scheduler: $(env_keys scheduler)"
# Colchetes nos padrões: o CI procura citações do caminho antigo fora de docs/ (SPEC-134 CA16).
q '[.services[].environment | keys[] | select(test("^(RE[S]TIC_|AWS_)"))] | length == 0' "variável das cópias antigas ou do R2 num serviço"
q '.services["web-candidate"].environment.APP_CANDIDATE == "1"' "web-candidate sem APP_CANDIDATE=1"
q '.services.scheduler.environment.JOBS_BASE_URL == "http://web:3000"' "o scheduler não chama o serviço web"

echo "== CA8 (estático): só o migrate migra"
q '.services.web.command == ["node", "apps/web/server.js"]' "o web não roda só o servidor"
q '.services.migrate.command == ["node", "apps/web/scripts/migrate.mjs"]' "o migrate não roda o migrador"
q '[.services | to_entries[] | select(.key != "migrate") | (.command // []) | join(" ") | contains("migrate")] | any | not' \
  "outro serviço além do migrate roda migrações"

echo "== CA11 (estático): o healthcheck do scheduler usa o caminho do batimento do código"
heartbeat="$(sed -n 's/^export const HEARTBEAT_FILE = "\(.*\)";$/\1/p' "$root/apps/web/scripts/scheduler.mjs")"
[ -n "$heartbeat" ] || fail "HEARTBEAT_FILE não encontrado em scheduler.mjs"
echo "$config" | jq -e --arg f "$heartbeat" '.services.scheduler.healthcheck.test | join(" ") | contains($f)' > /dev/null \
  || fail "o healthcheck do scheduler não usa $heartbeat"

echo "== CA6: app.conf"
grep -Evq '^(#.*|[A-Z_]+=[^"'"'"'$`]*|)$' "$prod/app.conf" && fail "app.conf tem linha fora do formato NOME=valor"
conf() { sed -n "s/^$1=//p" "$prod/app.conf"; }
[ "$(grep -Ec '^[A-Z_]+=' "$prod/app.conf")" = 7 ] || fail "app.conf não tem exatamente as 7 chaves"
[ "$(conf IMAGES)" = "ankyra" ] || fail "IMAGES"
[ "$(conf DB_SERVICE)" = "db" ] || fail "DB_SERVICE"
[ "$(conf MIGRATE_SERVICE)" = "migrate" ] || fail "MIGRATE_SERVICE"
[ "$(conf SERVICES)" = "web scheduler" ] || fail "SERVICES"
[ "$(conf CANDIDATES)" = "web-candidate" ] || fail "CANDIDATES"
[ "$(conf MIN_DEPLOY_MIB)" = "416" ] || fail "MIN_DEPLOY_MIB"
[ "$(conf HEALTH_TIMEOUT)" = "60" ] || fail "HEALTH_TIMEOUT"
for service in $(conf DB_SERVICE) $(conf MIGRATE_SERVICE) $(conf SERVICES) $(conf CANDIDATES); do
  echo "$config" | jq -e --arg s "$service" '.services | has($s)' > /dev/null || fail "app.conf cita $service, que não existe no compose"
done

echo "== CA7: env.example"
grep -Evq '^(#.*|[A-Z_]+=|)$' "$prod/env.example" && fail "env.example tem linha com valor ou fora do formato"
expected="$(grep -o '\${[A-Z_]*' "$prod/compose.yaml" | tr -d '${' | grep -Ev '^(COMPOSE_PROJECT_NAME|APP_TAG)$' | sort -u)"
listed="$(sed -n 's/^\([A-Z_]*\)=$/\1/p' "$prod/env.example" | sort -u)"
[ "$expected" = "$listed" ] || fail "env.example difere das variáveis do compose: $(diff <(echo "$expected") <(echo "$listed") | tr '\n' ' ')"
grep -Eq '^(ANKYRA_IMAGE_[T]AG|RE[S]TIC_|AWS_)' "$prod/env.example" && fail "env.example cita variável do caminho antigo"

if $static_only; then
  echo "OK: regras estáticas da pilha de produção verificadas."
  exit 0
fi

echo "== pilha de pé: banco (up -d --wait --no-recreate db)"
[ "$image" = "ankyra:$tag" ] || docker tag "$image" "ankyra:$tag"
docker network create "$proxy_net" > /dev/null
compose up -d --wait --no-recreate db >> "$log_file" 2>&1 || fail "o banco não ficou saudável"
[ "$(psql_db 'SHOW server_version' | cut -d' ' -f1)" = "19.0" ] || fail "o banco não está no Postgres 19.0"

echo "== CA8: o web sobe sobre o banco vazio sem migrar (up -d --no-deps web, sem --wait)"
compose up -d --no-deps web >> "$log_file" 2>&1 || fail "o web não subiu"
web="$project-web"
deadline=$((SECONDS + 20))
while [ "$SECONDS" -lt "$deadline" ]; do
  [ "$(docker inspect -f '{{.State.Running}}' "$web")" = "true" ] || fail "o web parou sobre o banco vazio"
  sleep 2
done
[ "$(psql_db "SELECT count(*) FROM information_schema.schemata WHERE schema_name = 'drizzle'")" = "0" ] \
  || fail "o web criou o esquema drizzle: migrou ao subir"

echo "== CA8: o migrate aplica as migrações (run --rm -T --no-deps migrate)"
compose run --rm -T --no-deps migrate < /dev/null >> "$log_file" 2>&1 || fail "o migrate terminou com erro"
journal="$(jq '.entries | length' "$root/apps/web/drizzle/meta/_journal.json")"
[ "$(psql_db 'SELECT count(*) FROM drizzle.__drizzle_migrations')" = "$journal" ] \
  || fail "o migrate não aplicou as $journal migrações"
wait_health "$web" healthy

echo "== CA9: o candidato (up -d --wait --no-deps web-candidate)"
compose up -d --wait --wait-timeout "$wait_s" --no-deps web-candidate >> "$log_file" 2>&1 || fail "o web-candidate não ficou saudável"
candidate="$(compose ps -q web-candidate)"
docker inspect -f '{{range .Config.Env}}{{println .}}{{end}}' "$candidate" | grep -qx 'APP_CANDIDATE=1' \
  || fail "o web-candidate de pé não tem APP_CANDIDATE=1"
docker inspect -f '{{range .Config.Env}}{{println .}}{{end}}' "$candidate" | grep -q '^TELEGRAM_' \
  && fail "o web-candidate de pé recebeu variável do Telegram"
[ "$(docker inspect -f '{{range $n, $_ := .NetworkSettings.Networks}}{{$n}} {{end}}' "$candidate")" = "${project}_internal " ] \
  || fail "o web-candidate de pé está fora da rede interna, ou em mais de uma rede"

echo "== CA10: com o banco parado, web e web-candidate ficam unhealthy; de volta, healthy"
compose stop db >> "$log_file" 2>&1
wait_health "$web" unhealthy
wait_health "$candidate" unhealthy
compose start db >> "$log_file" 2>&1
wait_health "$web" healthy
wait_health "$candidate" healthy

echo "== CA11: troca de web e scheduler (up -d --wait --no-deps web scheduler)"
compose --profile deploy rm -sf web-candidate >> "$log_file" 2>&1
compose up -d --wait --wait-timeout "$wait_s" --no-deps web scheduler >> "$log_file" 2>&1 || fail "web e scheduler não ficaram saudáveis"
scheduler="$(compose ps -q scheduler)"
check="$(echo "$config" | jq -r '.services.scheduler.healthcheck.test[1]')"
docker exec "$scheduler" sh -c "$check" || fail "o healthcheck do scheduler falha com o batimento novo"
if docker exec "$scheduler" sh -c "touch -d '2000-01-01 00:00:00' '$heartbeat' && $check"; then
  fail "o healthcheck do scheduler passa com o batimento velho"
fi

echo "== CA12: nenhum segredo na saída nem nos logs"
compose logs > "$work/containers.log" 2>&1 || true
for secret in "$db_password" "$auth_secret" "$jobs_secret"; do
  if grep -qF "$secret" "$log_file" "$work/containers.log"; then
    fail "segredo apareceu na saída"
  fi
done

echo "OK: pilha de produção do stoa verificada."
