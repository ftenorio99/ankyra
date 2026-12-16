#!/usr/bin/env bash
# Teste da validação da tag do `make release-images` (SPEC-134 CA14).
# Com tag inválida, o alvo falha com mensagem antes de chamar o docker; com tag válida, chama.
# Usa um `docker` falso no PATH, que só registra a chamada: não gera imagem nenhuma.
set -euo pipefail

root="$(cd "$(dirname "$0")/../.." && pwd)"
fake="$(mktemp -d)"
trap 'rm -rf "$fake"' EXIT
printf '#!/bin/sh\ntouch "%s/chamado"\n' "$fake" > "$fake/docker"
chmod +x "$fake/docker"

fail() { echo "FALHOU: $*" >&2; exit 1; }

for tag in "" "872e381" "ABCDEF123456" "872e381zzzzz" "0123456789abc"; do
  rm -f "$fake/chamado"
  if PATH="$fake:$PATH" make -s -C "$root" release-images TAG="$tag" > /dev/null 2> "$fake/erro"; then
    fail "a tag '$tag' deveria ser recusada"
  fi
  grep -q "TAG obrigatória" "$fake/erro" || fail "a tag '$tag' foi recusada sem a mensagem"
  [ ! -e "$fake/chamado" ] || fail "a tag '$tag' chamou o docker antes de ser recusada"
done

rm -f "$fake/chamado"
PATH="$fake:$PATH" make -s -C "$root" release-images TAG=0123456789ab > /dev/null \
  || fail "a tag válida foi recusada"
[ -e "$fake/chamado" ] || fail "a tag válida não chamou o docker"

echo "OK: o release-images recusa tags inválidas antes do build."
