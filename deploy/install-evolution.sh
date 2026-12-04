#!/usr/bin/env bash
# =============================================================================
#  Evolution API v2 para o Zapin (só interna, sem exposição na internet)
#
#  - Container "zapin-evolution" na rede docker do Supabase do Zapin
#    (zapin_default, alias "evolution") e publicado em 127.0.0.1:8080.
#  - /etc/hosts: "evolution" → 127.0.0.1. Assim a MESMA URL http://evolution:8080
#    funciona no app (host) e na edge function (container).
#  - Banco "evolution" dentro do Postgres do Zapin (zapin-db); sem Redis.
#  - Grava URL e chave em platform_settings (Configurações → Evolution do Zapin).
#
#  Idempotente. Pré-requisito: install-zapin.sh já executado.
#  Uso (root):  bash /opt/zapin/deploy/install-evolution.sh
# =============================================================================
set -Eeuo pipefail

IMAGE=evoapicloud/evolution-api:v2.3.8
EVO_DIR=/opt/evolution
CONF=/etc/zapin/evolution.conf
SB_DIR=/opt/supabase-zapin
NET=zapin_default
PORT=8080

G='\033[0;32m'; R='\033[0;31m'; C='\033[0;36m'; N='\033[0m'
log()  { echo -e "${G}[OK]${N} $*"; }
err()  { echo -e "${R}[ERRO]${N} $*" >&2; exit 1; }
step() { echo; echo -e "${C}==> $*${N}"; }
trap 'echo -e "${R}[ERRO]${N} falhou na linha $LINENO: $BASH_COMMAND" >&2' ERR

[[ $EUID -eq 0 ]] || err "Execute como root."
docker network inspect "$NET" >/dev/null 2>&1 || err "Rede $NET não existe (rode install-zapin.sh antes)."

PG_ADMIN_PASS=$(cd "$SB_DIR" && docker compose config --format json | jq -r '.services.db.environment.POSTGRES_PASSWORD')
psql_db() { PGPASSWORD="$PG_ADMIN_PASS" docker exec -i -e PGPASSWORD zapin-db psql -h 127.0.0.1 -U supabase_admin -d postgres -X -q -v ON_ERROR_STOP=1 "$@"; }

step "Segredos"
install -d -m 700 /etc/zapin
if [[ -f $CONF ]]; then . "$CONF"; fi
: "${EVO_API_KEY:=$(openssl rand -hex 24)}"
: "${EVO_DB_PASS:=$(openssl rand -hex 24)}"
umask 077
printf 'EVO_API_KEY=%s\nEVO_DB_PASS=%s\n' "$EVO_API_KEY" "$EVO_DB_PASS" > "$CONF"
umask 022
log "Chave da API e senha do banco em $CONF (0600)."

step "Banco 'evolution' no Postgres do Zapin"
# Segredos vão pelo stdin (heredoc), nunca na linha de comando. São hex, sem risco de aspas.
psql_db <<SQL
SELECT 'CREATE ROLE evolution LOGIN'
  WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'evolution') \gexec
ALTER ROLE evolution LOGIN PASSWORD '$EVO_DB_PASS';
SELECT 'CREATE DATABASE evolution OWNER evolution'
  WHERE NOT EXISTS (SELECT 1 FROM pg_database WHERE datname = 'evolution') \gexec
SQL
log "Banco e usuário prontos."

step "Container"
install -d "$EVO_DIR"
umask 077
cat > "$EVO_DIR/evolution.env" <<EOF
SERVER_NAME=evolution
SERVER_TYPE=http
SERVER_PORT=8080
SERVER_URL=http://evolution:$PORT
TELEMETRY_ENABLED=false
LANGUAGE=pt-BR
LOG_LEVEL=ERROR,WARN,INFO
LOG_BAILEYS=error
DEL_INSTANCE=false
AUTHENTICATION_API_KEY=$EVO_API_KEY
AUTHENTICATION_EXPOSE_IN_FETCH_INSTANCES=false
DATABASE_PROVIDER=postgresql
DATABASE_CONNECTION_URI=postgresql://evolution:$EVO_DB_PASS@db:5432/evolution?schema=public
DATABASE_CONNECTION_CLIENT_NAME=zapin_evolution
DATABASE_SAVE_DATA_INSTANCE=true
DATABASE_SAVE_DATA_NEW_MESSAGE=true
DATABASE_SAVE_MESSAGE_UPDATE=true
DATABASE_SAVE_DATA_CONTACTS=true
DATABASE_SAVE_DATA_CHATS=true
DATABASE_SAVE_DATA_LABELS=false
DATABASE_SAVE_DATA_HISTORIC=false
CACHE_REDIS_ENABLED=false
CACHE_LOCAL_ENABLED=true
WEBHOOK_GLOBAL_ENABLED=false
CONFIG_SESSION_PHONE_CLIENT=Zapin
CONFIG_SESSION_PHONE_NAME=Chrome
QRCODE_LIMIT=30
EOF
umask 022
cat > "$EVO_DIR/docker-compose.yml" <<EOF
# Gerado por install-evolution.sh — não edite.
name: zapin-evolution
services:
  evolution:
    image: $IMAGE
    container_name: zapin-evolution
    restart: unless-stopped
    env_file: ./evolution.env
    ports:
      - "127.0.0.1:$PORT:8080"
    volumes:
      - evolution_instances:/evolution/instances
    networks:
      zapin:
        aliases: [evolution]
    mem_limit: 512m
    logging:
      driver: json-file
      options: { max-size: "10m", max-file: "3" }
networks:
  zapin:
    external: true
    name: $NET
volumes:
  evolution_instances:
EOF
(cd "$EVO_DIR" && docker compose up -d)

grep -qE '^127\.0\.0\.1\s+evolution(\s|$)' /etc/hosts || echo '127.0.0.1 evolution' >> /etc/hosts

step "Aguardando a API"
start=$SECONDS
until curl -fsS -o /dev/null -H "apikey: $EVO_API_KEY" "http://evolution:$PORT/instance/fetchInstances"; do
  (( SECONDS - start > 240 )) && err "Evolution não respondeu. Veja: docker logs zapin-evolution --tail 80"
  sleep 5
done
# Alcance pela rede dos containers (onde roda a edge function; ela não tem wget/curl)
if docker run --rm --network "$NET" busybox:1.36 wget -q -O - "http://evolution:$PORT/" 2>/dev/null | grep -q 'Evolution API'; then
  log "API alcançável no host e na rede $NET."
else
  err "A rede $NET não alcança http://evolution:$PORT."
fi
docker rmi -f busybox:1.36 >/dev/null 2>&1 || true

step "Ligando ao Zapin (platform_settings)"
psql_db <<SQL
INSERT INTO public.platform_settings (id, evolution_url, evolution_api_key)
VALUES (true, 'http://evolution:$PORT', '$EVO_API_KEY')
ON CONFLICT (id) DO UPDATE SET evolution_url = EXCLUDED.evolution_url,
  evolution_api_key = EXCLUDED.evolution_api_key, updated_at = now();
SQL
log "Zapin configurado para usar http://evolution:$PORT."
docker stats --no-stream --format '{{.Name}} {{.MemUsage}}' zapin-evolution
