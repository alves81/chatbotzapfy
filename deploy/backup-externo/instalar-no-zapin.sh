#!/usr/bin/env bash
# Instala a rotina diária do backup externo no servidor do Zapin (root). Requer restic e as chaves em /etc/zapin (ver docs).
set -Eeuo pipefail
cd "$(dirname "$0")"
command -v restic >/dev/null || { echo "Instale antes: apt-get install restic" >&2; exit 1; }
for f in backup_ed25519 backup_known_hosts backup-senha.txt; do [ -s "/etc/zapin/$f" ] || { echo "Falta /etc/zapin/$f" >&2; exit 1; }; done
install -m 750 zapin-backup-externo.sh /usr/local/sbin/zapin-backup-externo
cat > /etc/systemd/system/zapin-backup-externo.service <<'FIM'
[Unit]
Description=Cópia externa do backup do Zapin
After=network-online.target zapin-backup.service
Wants=network-online.target

[Service]
Type=oneshot
Nice=10
IOSchedulingClass=idle
TimeoutStartSec=3h
ExecStart=/usr/local/sbin/zapin-backup-externo
FIM
cat > /etc/systemd/system/zapin-backup-externo.timer <<'FIM'
[Unit]
Description=Cópia externa diária do backup do Zapin

[Timer]
OnCalendar=*-*-* 04:30:00
RandomizedDelaySec=10min
Persistent=true

[Install]
WantedBy=timers.target
FIM
systemctl daemon-reload
systemctl enable -q --now zapin-backup-externo.timer
echo "Timer zapin-backup-externo.timer ativo."
