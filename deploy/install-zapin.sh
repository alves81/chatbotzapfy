#!/usr/bin/env bash
# =============================================================================
#  Instalador do Zapin (Chatbot Zapfy) no servidor do NEXOP / OLT Manager
#
#  - Supabase próprio e enxuto em /opt/supabase-zapin (projeto docker "zapin",
#    API em 127.0.0.1:8002). Sem Studio, pooler e meta (economia de RAM).
#  - App TanStack Start (nitro node-server) em /opt/zapin, systemd "zapin",
#    127.0.0.1:3100.
#  - nginx: https://zapin.superitelecom.com.br — /(auth|rest|storage|realtime|
#    functions)/v1/ vai para a API; o resto para o app.
#
#  Idempotente: pode rodar de novo para atualizar (código já copiado para
#  $APP_DIR). Segredos ficam em $CONF (0600) e nunca vão para o git.
#
#  Uso (root):  bash /opt/zapin/deploy/install-zapin.sh
# =============================================================================
set -Eeuo pipefail

DOMAIN=${DOMAIN:-zapin.superitelecom.com.br}
SB_SRC=/opt/supabase            # Supabase do NEXOP: só serve de modelo (arquivos de config)
SB_DIR=/opt/supabase-zapin
APP_DIR=/opt/zapin
APP_PORT=3100
API_PORT=8002
CONF_DIR=/etc/zapin
CONF=$CONF_DIR/zapin.conf
APP_ENV=$CONF_DIR/app.env
ADMIN_EMAIL=${ADMIN_EMAIL:-admin@zapin.superitelecom.com.br}
LOG=/var/log/zapin-install.log

exec > >(tee -a "$LOG") 2>&1
G='\033[0;32m'; Y='\033[0;33m'; R='\033[0;31m'; C='\033[0;36m'; N='\033[0m'
log()  { echo -e "${G}[OK]${N} $*"; }
warn() { echo -e "${Y}[AVISO]${N} $*" >&2; }
err()  { echo -e "${R}[ERRO]${N} $*" >&2; exit 1; }
step() { echo; echo -e "${C}==> $*${N}"; }
trap 'echo -e "${R}[ERRO]${N} falhou na linha $LINENO: $BASH_COMMAND" >&2' ERR

[[ $EUID -eq 0 ]] || err "Execute como root."
[[ -f $APP_DIR/package.json ]] || err "Código não encontrado em $APP_DIR."
[[ -f $SB_SRC/docker-compose.yml ]] || err "Modelo do Supabase não encontrado em $SB_SRC."
for p in jq unzip rsync; do command -v $p >/dev/null || apt-get install -y -q -o DPkg::Lock::Timeout=300 $p; done

compose() { (cd "$SB_DIR" && docker compose "$@"); }

envset() {  # envset KEY valor  (no .env do Supabase do Zapin)
  local key=$1 val=$2 file=$SB_DIR/.env line tmp
  if [[ $val =~ ^[A-Za-z0-9._:/@,+=*-]*$ ]]; then line="$key=$val"; else line="$key='$val'"; fi
  if grep -q "^${key}=" "$file"; then
    tmp=$(mktemp "$file.XXXXXX")
    LINE="$line" KEY="$key" awk 'index($0, ENVIRON["KEY"] "=") == 1 { print ENVIRON["LINE"]; next } { print }' "$file" > "$tmp"
    cat "$tmp" > "$file"; rm -f "$tmp"
  else
    echo "$line" >> "$file"
  fi
}

psql_db() {  # psql_db <usuário> [args...]   — senha por variável herdada, nunca na linha de comando
  PGPASSWORD="$POSTGRES_PASSWORD" docker exec -i -e PGPASSWORD zapin-db \
    psql -h 127.0.0.1 -U "$1" -d postgres -X -q -v ON_ERROR_STOP=1 "${@:2}"
}

wait_until() {
  local desc=$1 timeout=$2; shift 2; local start=$SECONDS
  log "Aguardando: $desc..."
  until "$@" >/dev/null 2>&1; do
    (( SECONDS - start > timeout )) && err "Tempo esgotado: $desc. Veja: cd $SB_DIR && docker compose logs --tail=100"
    sleep 5
  done
}

# -----------------------------------------------------------------------------
load_conf() {
  install -d -m 700 "$CONF_DIR"
  if [[ -f $CONF ]]; then set +u; . "$CONF"; set -u; fi
  : "${EVOLUTION_WEBHOOK_TOKEN:=$(openssl rand -hex 24)}"
  : "${EVOLUTION_API_URL:=}" "${EVOLUTION_API_KEY:=}"
  umask 077
  cat > "$CONF" <<EOF
# Gerado por install-zapin.sh — segredos do Zapin. Não versionar.
EVOLUTION_WEBHOOK_TOKEN=$EVOLUTION_WEBHOOK_TOKEN
EVOLUTION_API_URL=$EVOLUTION_API_URL
EVOLUTION_API_KEY=$EVOLUTION_API_KEY
EOF
  umask 022
}

# -----------------------------------------------------------------------------
setup_supabase() {
  step "Supabase do Zapin ($SB_DIR)"
  if [[ ! -f $SB_DIR/docker-compose.yml ]]; then
    install -d "$SB_DIR"
    rsync -a --exclude '/volumes/db/data' --exclude '/volumes/storage/*' --exclude '/volumes/functions/*' \
      --exclude '/volumes/snippets/*' --exclude '/.env' --exclude '/docker-compose.override.yml' \
      "$SB_SRC/" "$SB_DIR/"
    install -d "$SB_DIR/volumes/functions"
    rsync -a "$SB_SRC/volumes/functions/main/" "$SB_DIR/volumes/functions/main/"
    [[ -f $SB_SRC/volumes/functions/deno.jsonc ]] && cp "$SB_SRC/volumes/functions/deno.jsonc" "$SB_DIR/volumes/functions/"
    install -m 600 "$SB_DIR/.env.example" "$SB_DIR/.env"
    (cd "$SB_DIR" && sh utils/generate-keys.sh --update-env >/dev/null && sh utils/add-new-auth-keys.sh --update-env >/dev/null)
    log "Chaves novas geradas (independentes do NEXOP)."
  fi
  chmod 600 "$SB_DIR/.env"

  envset COMPOSE_PROJECT_NAME zapin
  envset COMPOSE_FILE docker-compose.yml:docker-compose.override.yml
  envset SUPABASE_PUBLIC_URL "https://$DOMAIN"
  envset API_EXTERNAL_URL "https://$DOMAIN"
  envset SITE_URL "https://$DOMAIN"
  envset ADDITIONAL_REDIRECT_URLS "https://$DOMAIN/**"
  envset API_GW_HTTP_PORT "$API_PORT"
  envset DISABLE_SIGNUP true            # usuários são criados pela tela Usuários (super_admin/admin)
  envset ENABLE_EMAIL_SIGNUP true
  envset ENABLE_EMAIL_AUTOCONFIRM false
  envset ENABLE_ANONYMOUS_USERS false
  envset ENABLE_PHONE_SIGNUP false
  envset FUNCTIONS_VERIFY_JWT false     # a Evolution manda apikey, não JWT; a função valida o próprio token
  envset FUNCTIONS_MEMORY_LIMIT 512m
  envset POOLER_TENANT_ID zapin
  envset STUDIO_DEFAULT_ORGANIZATION ZAPIN
  envset STUDIO_DEFAULT_PROJECT ZAPIN
  envset EVOLUTION_WEBHOOK_TOKEN "$EVOLUTION_WEBHOOK_TOKEN"
  envset EVOLUTION_API_URL "$EVOLUTION_API_URL"
  envset EVOLUTION_API_KEY "$EVOLUTION_API_KEY"

  # Nomes de container próprios (os do modelo colidem com o NEXOP) e portas só em 127.0.0.1.
  cat > "$SB_DIR/docker-compose.override.yml" <<EOF
# Gerado por install-zapin.sh — reescrito a cada execução, não edite.
services:
  api-gw:
    container_name: zapin-envoy
    ports: !override
      - "127.0.0.1:$API_PORT:8000/tcp"
  auth:      { container_name: zapin-auth }
  rest:      { container_name: zapin-rest }
  realtime:  { container_name: zapin-realtime }
  storage:   { container_name: zapin-storage }
  imgproxy:  { container_name: zapin-imgproxy }
  meta:      { container_name: zapin-meta }
  studio:    { container_name: zapin-studio }
  db:        { container_name: zapin-db }
  supavisor:
    container_name: zapin-pooler
    ports: !reset []
  functions:
    container_name: zapin-functions
    environment:
      EVOLUTION_WEBHOOK_TOKEN: \${EVOLUTION_WEBHOOK_TOKEN}
      EVOLUTION_API_URL: \${EVOLUTION_API_URL:-}
      EVOLUTION_API_KEY: \${EVOLUTION_API_KEY:-}
EOF
  compose config -q || err "docker-compose.override.yml inválido."

  # Só o necessário: sem studio, meta e supavisor.
  compose up -d db auth rest realtime storage imgproxy functions api-gw
  local exp
  exp=$(docker ps --format '{{.Names}} {{.Ports}}' | grep '^zapin-' | grep -E '(0\.0\.0\.0:|\[::\]:|:::)[0-9]+->' || true)
  [[ -z $exp ]] || err "Portas do Zapin abertas para a internet:\n$exp"

  # Valores lidos como o Docker os interpreta (o .env tem aspas/escapes; ler com sed dá chave errada).
  local cfg; cfg=$(compose config --format json)
  POSTGRES_PASSWORD=$(jq -r '.services.db.environment.POSTGRES_PASSWORD' <<<"$cfg")
  ANON_KEY=$(jq -r '.services["api-gw"].environment.ANON_KEY' <<<"$cfg")
  SERVICE_ROLE_KEY=$(jq -r '.services["api-gw"].environment.SERVICE_ROLE_KEY' <<<"$cfg")
  [[ ${#ANON_KEY} -gt 100 && ${#SERVICE_ROLE_KEY} -gt 100 && -n $POSTGRES_PASSWORD ]] || err "Não consegui ler as chaves do compose."
  install -m 600 /dev/null "$CONF_DIR/anon.key"; printf '%s' "$ANON_KEY" > "$CONF_DIR/anon.key"   # chave pública, usada pelo build no PC
  wait_until "banco de dados" 300 psql_db supabase_admin -tAc 'select 1'
  wait_until "API (gateway + auth)" 600 curl -fsS -o /dev/null "http://127.0.0.1:$API_PORT/auth/v1/health" -H "apikey: $ANON_KEY"
  wait_until "tabelas do Storage" 300 bash -c "[[ \$(PGPASSWORD='$POSTGRES_PASSWORD' docker exec -i -e PGPASSWORD zapin-db psql -h 127.0.0.1 -U supabase_admin -d postgres -tAc \"select to_regclass('storage.buckets') is not null\") == t ]]"
}

# -----------------------------------------------------------------------------
apply_migrations() {
  step "Migrações do banco"
  psql_db supabase_admin -f - <<'SQL'
DO $$ BEGIN CREATE EXTENSION IF NOT EXISTS supabase_vault CASCADE;
EXCEPTION WHEN others THEN RAISE WARNING 'supabase_vault: %', SQLERRM; END $$;
CREATE SCHEMA IF NOT EXISTS supabase_migrations;
CREATE TABLE IF NOT EXISTS supabase_migrations.schema_migrations (version text PRIMARY KEY, statements text[], name text);
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'supabase_realtime_admin')
     AND NOT pg_has_role('postgres', 'supabase_realtime_admin', 'MEMBER') THEN
    GRANT supabase_realtime_admin TO postgres;
  END IF;
END $$;
SQL
  local applied f base version name count=0
  applied=$(psql_db supabase_admin -tAc "select version from supabase_migrations.schema_migrations")
  # Ordem: histórico do Supabase (por data) e depois as do Drizzle (0000..), com prefixo para não colidir.
  for f in "$APP_DIR"/supabase/migrations/*.sql "$APP_DIR"/drizzle/migrations/*.sql; do
    base=$(basename "$f" .sql)
    if [[ $f == */drizzle/* ]]; then version="drizzle_${base%%_*}"; else version=${base%%_*}; fi
    name=${base#*_}
    grep -qx "$version" <<<"$applied" && continue
    log "Aplicando $base"
    psql_db postgres --single-transaction -f - < "$f" \
      || err "A migração $base falhou (mensagem acima). Nada dela foi aplicado."
    psql_db supabase_admin -c "insert into supabase_migrations.schema_migrations (version, name) values ('$version', '$name')"
    count=$((count + 1))
  done
  log "Migrações novas aplicadas: $count"

  # Buckets privados (não estão nas migrations do Lovable)
  psql_db supabase_admin -c "insert into storage.buckets (id, name, public) values
    ('media','media',false), ('logos','logos',false), ('knowledge','knowledge',false), ('imports','imports',false)
    on conflict (id) do nothing"
  log "Buckets: media, logos, knowledge, imports."
}

# -----------------------------------------------------------------------------
configure_cron() {
  step "Tarefas agendadas (pg_cron → app)"
  # A migration agenda o job para a URL do Lovable; aqui ele aponta para este servidor.
  psql_db postgres -f - <<SQL
SELECT cron.schedule('run-schedules-every-minute', '* * * * *', \$job\$
  SELECT net.http_post(
    url := 'https://$DOMAIN/api/public/hooks/run-schedules',
    headers := jsonb_build_object('Content-Type','application/json',
      'Authorization', 'Bearer ' || (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'cron_run_schedules' LIMIT 1)),
    body := '{}'::jsonb, timeout_milliseconds := 60000);
\$job\$);
SELECT cron.schedule('consolidate-groups-hourly', '17 * * * *', \$job\$
  SELECT net.http_post(
    url := 'https://$DOMAIN/api/public/hooks/consolidate-groups',
    headers := jsonb_build_object('Content-Type','application/json',
      'Authorization', 'Bearer ' || (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'cron_run_schedules' LIMIT 1)),
    body := '{}'::jsonb, timeout_milliseconds := 120000);
\$job\$);
SQL
  log "Agendado: run-schedules (1/min) e consolidate-groups (1/h, min 17)."
}

# -----------------------------------------------------------------------------
deploy_functions() {
  step "Edge Functions evolution-webhook e meta-webhook"
  local fn
  for fn in _shared evolution-webhook meta-webhook; do
    rsync -a --delete "$APP_DIR/supabase/functions/$fn/" "$SB_DIR/volumes/functions/$fn/"
  done
  compose up -d --no-deps --force-recreate functions
  local code="" start=$SECONDS
  while (( SECONDS - start < 120 )); do
    code=$(curl -s -o /dev/null -w '%{http_code}' -X POST "http://127.0.0.1:$API_PORT/functions/v1/evolution-webhook" -d '{}' || true)
    [[ $code == 401 ]] && break
    sleep 5
  done
  [[ $code == 401 ]] && log "Webhook respondendo (401 sem token, como esperado)." \
    || warn "Webhook respondeu HTTP $code (esperado 401). Veja: cd $SB_DIR && docker compose logs functions --tail=50"
  code=$(curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:$API_PORT/functions/v1/meta-webhook?hub.mode=subscribe" || true)
  [[ $code == 403 ]] && log "Webhook da Meta respondendo (403 sem verify token, como esperado)." \
    || warn "meta-webhook respondeu HTTP $code (esperado 403)."
}

# -----------------------------------------------------------------------------
build_app() {
  # O Bun não roda na CPU deste servidor (sem SSE4.2): o build é feito no PC
  # (deploy/build-local.ps1) e só a pasta .output é enviada para $APP_DIR/.output.
  step "App (build enviado do PC)"
  id zapin >/dev/null 2>&1 || useradd --system --home "$APP_DIR" --shell /usr/sbin/nologin zapin
  [[ -f $APP_DIR/.output/server/index.mjs ]] \
    || err "Falta $APP_DIR/.output (gere com deploy/build-local.ps1 e envie antes de rodar este script)."
  grep -q '"preset": "node-server"' "$APP_DIR/.output/nitro.json" || err "O build não é node-server (NITRO_PRESET)."
  if ! grep -rqs "$DOMAIN" "$APP_DIR/.output/public/assets"; then
    err "O build enviado não aponta para https://$DOMAIN (confira o .env usado no build)."
  fi
  chown -R zapin:zapin "$APP_DIR"
}

write_service() {
  step "Serviço systemd zapin"
  umask 077
  cat > "$APP_ENV" <<EOF
NODE_ENV=production
HOST=127.0.0.1
PORT=$APP_PORT
NITRO_HOST=127.0.0.1
NITRO_PORT=$APP_PORT
SUPABASE_URL=https://$DOMAIN
SUPABASE_PUBLISHABLE_KEY=$ANON_KEY
SUPABASE_SERVICE_ROLE_KEY=$SERVICE_ROLE_KEY
EVOLUTION_WEBHOOK_TOKEN=$EVOLUTION_WEBHOOK_TOKEN
EVOLUTION_API_URL=$EVOLUTION_API_URL
EVOLUTION_API_KEY=$EVOLUTION_API_KEY
LOOP_WATCHDOG=1
EOF
  umask 022
  cat > /etc/systemd/system/zapin.service <<EOF
[Unit]
Description=Zapin (Chatbot Zapfy) — app TanStack Start
After=network-online.target docker.service
Wants=network-online.target

[Service]
User=zapin
Group=zapin
WorkingDirectory=$APP_DIR
EnvironmentFile=$APP_ENV
ExecStart=/usr/bin/node $APP_DIR/.output/server/index.mjs
Restart=always
RestartSec=5
MemoryMax=600M
Nice=5
NoNewPrivileges=true
ProtectSystem=strict
ProtectHome=true
PrivateTmp=true

[Install]
WantedBy=multi-user.target
EOF
  systemctl daemon-reload
  systemctl enable -q zapin
  systemctl restart zapin
  wait_until "app na porta $APP_PORT" 90 curl -fsS -o /dev/null "http://127.0.0.1:$APP_PORT/auth"
}

# -----------------------------------------------------------------------------
write_nginx() {  # write_nginx http|https
  step "nginx ($1)"
  echo 'map $http_upgrade $connection_upgrade_zapin { default upgrade; "" close; }' > /etc/nginx/conf.d/zapin-upgrade.conf
  # Código das duas etapas: 10 tentativas seguidas e depois 1 por minuto, por conta (o GoTrue não limita sozinho).
  cat > /etc/nginx/conf.d/zapin-codigo.conf <<'EOF'
map $uri $zapin_codigo_key {
    default "";
    "~^/auth/v1/factors/(?<zapin_fator>[0-9a-f-]{36})/verify$" $zapin_fator;
    "~*^/auth/v1/factors/.*verify" outros;
}
limit_req_zone $zapin_codigo_key zone=zapin_codigo:1m rate=1r/m;
EOF
  local f=/etc/nginx/sites-available/zapin
  {
    cat <<EOF
# Zapin (Chatbot Zapfy) — gerado por install-zapin.sh
server {
    listen 80;
    listen [::]:80;
    server_name $DOMAIN;
    location ^~ /.well-known/acme-challenge/ { root /var/www/letsencrypt; }
EOF
    if [[ $1 == http ]]; then echo "    location / { return 503; }"; echo "}"; else
    cat <<EOF
    location / { return 301 https://\$host\$request_uri; }
}
server {
    listen 443 ssl http2;
    listen [::]:443 ssl http2;
    server_name $DOMAIN;
    ssl_certificate     /etc/letsencrypt/live/zapin/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/zapin/privkey.pem;
    ssl_protocols TLSv1.2 TLSv1.3;
    ssl_session_cache shared:NEXOP:10m;
    ssl_session_timeout 1d;
    include snippets/nexop-headers.conf;
    client_max_body_size 50m;

    # API do Supabase do Zapin (só as rotas usadas; Studio/meta ficam fora)
    location ~ ^/(rest|auth|storage|functions|realtime)/v1/ {
        limit_req zone=zapin_codigo burst=10 nodelay;
        limit_req_status 429;
        proxy_pass http://127.0.0.1:$API_PORT;
        proxy_http_version 1.1;
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
        proxy_set_header Upgrade \$http_upgrade;
        proxy_set_header Connection \$connection_upgrade_zapin;
        proxy_read_timeout 3600s;
        proxy_send_timeout 3600s;
        proxy_request_buffering off;
    }

    # App (SSR + server functions + /api/public/hooks)
    location / {
        proxy_pass http://127.0.0.1:$APP_PORT;
        proxy_http_version 1.1;
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
        proxy_read_timeout 300s;
    }
}
EOF
    fi
  } > "$f"
  ln -sf "$f" /etc/nginx/sites-enabled/zapin
  nginx -t && systemctl reload nginx
}

setup_web() {
  if [[ ! -f /etc/letsencrypt/live/zapin/fullchain.pem ]]; then
    write_nginx http
    install -d /var/www/letsencrypt
    certbot certonly --webroot -w /var/www/letsencrypt -d "$DOMAIN" --cert-name zapin \
      --non-interactive --agree-tos --register-unsafely-without-email --keep-until-expiring \
      --deploy-hook "systemctl reload nginx" \
      || err "certbot falhou. Confira o DNS de $DOMAIN."
  fi
  write_nginx https
}

# -----------------------------------------------------------------------------
create_admin() {
  step "Super administrador"
  local exists
  exists=$(psql_db supabase_admin -tAc "select count(*) from auth.users where email = '$ADMIN_EMAIL'")
  if [[ $exists != 0 ]]; then log "Usuário $ADMIN_EMAIL já existe."; return; fi
  local pass hdr out=/root/zapin-admin.txt
  pass=$(openssl rand -base64 18 | tr -d '/+=' | cut -c1-16)
  hdr=$(mktemp); printf 'apikey: %s\nAuthorization: Bearer %s\nContent-Type: application/json\n' "$SERVICE_ROLE_KEY" "$SERVICE_ROLE_KEY" > "$hdr"
  jq -n --arg e "$ADMIN_EMAIL" --arg p "$pass" '{email:$e,password:$p,email_confirm:true,user_metadata:{name:"Administrador"}}' \
    | curl -fsS -o /dev/null -H @"$hdr" -X POST "http://127.0.0.1:$API_PORT/auth/v1/admin/users" -d @- \
    || { rm -f "$hdr"; err "Falha ao criar o usuário admin."; }
  rm -f "$hdr"
  psql_db supabase_admin -c "alter table public.users disable trigger users_prevent_self_escalation;
    update public.users set role = 'super_admin' where email = '$ADMIN_EMAIL';
    alter table public.users enable trigger users_prevent_self_escalation;"
  umask 077; printf 'Zapin — https://%s\nUsuário: %s\nSenha: %s\n(troque depois do primeiro acesso)\n' "$DOMAIN" "$ADMIN_EMAIL" "$pass" > "$out"; umask 022
  log "Super admin criado. Credenciais em $out (0600)."
}

# -----------------------------------------------------------------------------
install_backup() {
  step "Backup diário (03:30, guarda 7)"
  install -m 750 "$APP_DIR/deploy/zapin-backup.sh" /usr/local/sbin/zapin-backup
  cat > /etc/systemd/system/zapin-backup.service <<'EOF'
[Unit]
Description=Backup diário do Zapin (banco, Evolution e arquivos)
After=docker.service

[Service]
Type=oneshot
Nice=10
IOSchedulingClass=idle
ExecStart=/usr/local/sbin/zapin-backup
EOF
  cat > /etc/systemd/system/zapin-backup.timer <<'EOF'
[Unit]
Description=Backup diário do Zapin

[Timer]
OnCalendar=*-*-* 03:30:00
RandomizedDelaySec=10min
Persistent=true

[Install]
WantedBy=timers.target
EOF
  systemctl daemon-reload
  systemctl enable -q --now zapin-backup.timer
  log "Timer zapin-backup.timer ativo; arquivos em /var/backups/zapin."
}

# -----------------------------------------------------------------------------
load_conf
setup_supabase
apply_migrations
configure_cron
deploy_functions
build_app
write_service
setup_web
create_admin
install_backup
step "Pronto: https://$DOMAIN"
free -h | head -2
