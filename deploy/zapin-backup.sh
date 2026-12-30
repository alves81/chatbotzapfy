#!/usr/bin/env bash
# Backup diário do Zapin (instalado em /usr/local/sbin/zapin-backup pelo install-zapin.sh;
# roda pelo timer systemd zapin-backup.timer). Guarda os últimos $KEEP dias em $DEST:
#   zapin-db-AAAA-MM-DD.dump        banco "postgres" do Supabase do Zapin (pg_dump -Fc: app, auth, storage, cron, vault)
#   zapin-evolution-AAAA-MM-DD.dump banco "evolution" (sessões do WhatsApp: evita ler o QR de novo)
#   zapin-storage-AAAA-MM-DD.tar.gz arquivos dos buckets (mídias, logos)
# Restaurar: ver docs/INSTALACAO_DEPLOY.md, seção "Backup".
set -Eeuo pipefail
DEST=${ZAPIN_BACKUP_DIR:-/var/backups/zapin}
KEEP=${ZAPIN_BACKUP_KEEP:-7}
# Arquivos: cópias inteiras e grandes; o histórico fica na cópia externa (backup-externo/).
KEEP_STORAGE=${ZAPIN_BACKUP_KEEP_STORAGE:-2}
SB_DIR=/opt/supabase-zapin
DAY=$(date +%F)

install -d -m 700 "$DEST"
# Cópia interrompida não pode ficar ocupando o disco.
trap 'rm -f "$DEST"/zapin-*.tmp' EXIT
PG=$(cd "$SB_DIR" && docker compose config --format json | jq -r '.services.db.environment.POSTGRES_PASSWORD')
dump() {  # dump <banco> <arquivo>
  local tmp="$2.tmp"
  PGPASSWORD="$PG" docker exec -e PGPASSWORD zapin-db \
    pg_dump -h 127.0.0.1 -U supabase_admin -d "$1" -Fc > "$tmp"
  mv "$tmp" "$2"
}

umask 077
dump postgres "$DEST/zapin-db-$DAY.dump"
if PGPASSWORD="$PG" docker exec -e PGPASSWORD zapin-db psql -h 127.0.0.1 -U supabase_admin -d postgres -tAc \
     "select 1 from pg_database where datname='evolution'" | grep -q 1; then
  dump evolution "$DEST/zapin-evolution-$DAY.dump"
fi
rc=0
tar -czf "$DEST/zapin-storage-$DAY.tar.gz.tmp" -C "$SB_DIR/volumes" storage || rc=$?
# 1 = arquivo mudou durante a leitura (mídia chegando na hora): a cópia vale. 2 ou mais = erro de verdade.
[ "$rc" -le 1 ] || { echo "Falha ao copiar os arquivos (tar: $rc)" >&2; exit "$rc"; }
mv "$DEST/zapin-storage-$DAY.tar.gz.tmp" "$DEST/zapin-storage-$DAY.tar.gz"

# Limpeza: mantém os $KEEP backups mais recentes de cada tipo
for kind in db evolution storage; do
  keep=$KEEP
  [ "$kind" != storage ] || keep=$KEEP_STORAGE
  ls -1t "$DEST"/zapin-"$kind"-* 2>/dev/null | tail -n +$((keep + 1)) | xargs -r rm -f
done
echo "Backup Zapin $DAY: $(du -ch "$DEST"/*-"$DAY"* | tail -1 | cut -f1) em $DEST"
