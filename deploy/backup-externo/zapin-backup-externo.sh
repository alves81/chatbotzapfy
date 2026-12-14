#!/usr/bin/env bash
# Cópia externa, criptografada e incremental (restic) do backup do Zapin. Instalado em /usr/local/sbin/zapin-backup-externo.
# Uso: zapin-backup-externo [enviar|restic <argumentos>]
set -Eeuo pipefail
umask 077
DESTINO=189.91.142.130
CFG=/etc/zapin
LIVRE_MIN_GB=20   # o destino é o servidor de e-mail: nunca encher o disco dele
SSH="ssh -i $CFG/backup_ed25519 -o BatchMode=yes -o IdentitiesOnly=yes -o ConnectTimeout=20 -o ServerAliveInterval=30 -o StrictHostKeyChecking=yes -o UserKnownHostsFile=$CFG/backup_known_hosts"
export RESTIC_REPOSITORY="sftp:zapinbackup@$DESTINO:/repo" RESTIC_PASSWORD_FILE=$CFG/backup-senha.txt RESTIC_CACHE_DIR=/var/cache/zapin-restic
rst() { restic -o sftp.command="$SSH zapinbackup@$DESTINO -s sftp" "$@"; }

if [ "${1:-enviar}" = restic ]; then shift; rst "$@"; exit; fi

livre=$(echo 'df /repo' | sftp -q -b - ${SSH#ssh } "zapinbackup@$DESTINO" | awk '$1 ~ /^[0-9]+$/ {print int($3/1024/1024)}')
[ "${livre:-0}" -ge "$LIVRE_MIN_GB" ] || { echo "ERRO: destino com ${livre:-?} GB livres (mínimo $LIVRE_MIN_GB)" >&2; exit 1; }

HOJE=$(date +%F); LOCAL=/var/backups/zapin
[ -s "$LOCAL/zapin-db-$HOJE.dump" ] || /usr/local/sbin/zapin-backup
# Nome fixo dos dumps: mantém o mesmo caminho todos os dias no repositório.
TMP=$(mktemp -d /var/backups/zapin-externo.XXXXXX); trap 'rm -rf -- "$TMP"' EXIT
ln "$LOCAL/zapin-db-$HOJE.dump" "$TMP/zapin-db.dump"
[ ! -s "$LOCAL/zapin-evolution-$HOJE.dump" ] || ln "$LOCAL/zapin-evolution-$HOJE.dump" "$TMP/zapin-evolution.dump"
rm -rf -- /var/backups/zapin-externo; mv "$TMP" /var/backups/zapin-externo

rst cat config >/dev/null 2>&1 || rst init
# Além dos dados: segredos e a chave do cofre do banco (pgsodium), sem os quais a restauração fica incompleta.
rst backup --tag zapin --host zapin --exclude "$CFG/backup_ed25519" --exclude "$CFG/backup-senha.txt" \
  /var/backups/zapin-externo \
  /opt/supabase-zapin/volumes/storage \
  /opt/supabase-zapin/.env /opt/supabase-zapin/docker-compose.override.yml \
  /opt/evolution "$CFG" /etc/nginx/sites-available/zapin \
  /var/lib/docker/volumes/zapin_db-config/_data \
  /var/lib/docker/volumes/zapin-evolution_evolution_instances/_data
rm -rf -- /var/backups/zapin-externo
rst forget --tag zapin --host zapin --keep-daily 14 --keep-weekly 8 --keep-monthly 6 --prune --quiet
[ "$(date +%u)" != 7 ] || rst check --read-data-subset=10%
echo "Backup externo $HOJE concluído; destino com ${livre} GB livres."
