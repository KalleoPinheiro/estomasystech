#!/usr/bin/env bash
# Validação logada em container efêmero do build de produção (ADR-124):
# sobe Postgres 18 + imagem de produção pelo docker-compose.yml com segredos descartáveis,
# espera o app ficar healthy e com as migrações aplicadas, semeia a massa fictícia com as mesmas
# chaves do container (DATA_ENCRYPTION_KEY e BLIND_INDEX_PEPPER) e roda scripts/validacao-logada/run.mjs.
# Ao final (sucesso ou falha), derruba os containers e apaga os volumes.
#
# Uso: bash scripts/validacao-logada/container.sh [--no-build]
set -euo pipefail

skip_build=false
for arg in "$@"; do
  case "$arg" in
    --no-build) skip_build=true ;;
    *) echo "Uso: bash scripts/validacao-logada/container.sh [--no-build]" >&2; exit 2 ;;
  esac
done

PROJECT="${VALIDACAO_COMPOSE_PROJECT:-estomasystech-validacao}"
export POSTGRES_PORT="${POSTGRES_PORT:-55432}"
export APP_PORT="${APP_PORT:-3000}"
export POSTGRES_PASSWORD="${POSTGRES_PASSWORD:-$(openssl rand -hex 16)}"
export AUTH_SECRET="${AUTH_SECRET:-$(openssl rand -hex 32)}"
export DATA_ENCRYPTION_KEY="${DATA_ENCRYPTION_KEY:-$(openssl rand -hex 32)}"
export BLIND_INDEX_PEPPER="${BLIND_INDEX_PEPPER:-$(openssl rand -hex 32)}"
export RESEND_API_KEY="${RESEND_API_KEY:-re_validacao_invalid_key}"
export EMAIL_FROM="${EMAIL_FROM:-EstomaSysTech Validacao <validacao@estomasystech.test>}"
export APP_URL="http://localhost:${APP_PORT}"
export API_RATE_LIMIT_MAX="${API_RATE_LIMIT_MAX:-100000}"
export OUT_DIR="${OUT_DIR:-qa-validacao-logada}"
SEED_PASSWORD="${STAGING_SEED_PASSWORD:-validacao-$(openssl rand -hex 8)}"

cleanup() {
  status=$?
  if [ "$status" -ne 0 ]; then
    docker compose -p "$PROJECT" logs app || true
  fi
  docker compose -p "$PROJECT" down -v --remove-orphans || true
  exit "$status"
}
trap cleanup EXIT

wait_healthy() {
  local container
  container="$(docker compose -p "$PROJECT" ps -q app)"
  for _ in $(seq 1 60); do
    if [ "$(docker inspect -f '{{.State.Health.Status}}' "$container")" = "healthy" ]; then
      return 0
    fi
    sleep 2
  done
  echo "app não ficou healthy em 120s" >&2
  return 1
}

wait_ready() {
  local ready
  for _ in $(seq 1 30); do
    if ready="$(curl -fsS "${APP_URL}/api/health/ready" 2>/dev/null)" && grep -q '"migrations":"ok"' <<< "$ready"; then
      return 0
    fi
    sleep 2
  done
  echo "/api/health/ready não confirmou migrações ok em 60s" >&2
  return 1
}

if [ "$skip_build" != true ]; then
  docker compose -p "$PROJECT" build
fi

docker compose -p "$PROJECT" up -d --no-build
wait_healthy
wait_ready
echo "✓ container de produção pronto e migrado"

APP_ENV=development \
DATABASE_URL="postgres://estomasystech:${POSTGRES_PASSWORD}@127.0.0.1:${POSTGRES_PORT}/estomasystech" \
AUTH_SECRET="${AUTH_SECRET}" \
DATA_ENCRYPTION_KEY="${DATA_ENCRYPTION_KEY}" \
BLIND_INDEX_PEPPER="${BLIND_INDEX_PEPPER}" \
STAGING_SEED_PASSWORD="${SEED_PASSWORD}" \
npx tsx scripts/seed/run.ts
echo "✓ massa fictícia semeada"

BASE_URL="${APP_URL}" \
STAGING_SEED_PASSWORD="${SEED_PASSWORD}" \
OUT_DIR="${OUT_DIR}" \
node scripts/validacao-logada/run.mjs
