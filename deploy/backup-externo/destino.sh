#!/usr/bin/env bash
# Prepara o servidor de e-mail (189.91.142.130) para RECEBER o backup do Zapin. Rodar lá, com sudo.
#  1. cria o usuário "zapinbackup", sem terminal, preso em /srv/backup-zapin;
#  2. aceita só a chave do servidor do Zapin, só a partir do IP dele, só para transferir arquivos;
#  3. libera a porta 22 no firewall apenas para esse IP.
# Se a configuração do SSH ou do firewall não passar na verificação, desfaz e para. Pode rodar de novo.
set -Eeuo pipefail
ORIGEM=189.91.128.237
CHAVE='ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAINB41GmOChez0J+jS62iMs1c3pm5c2yEhHOz/wTu3DWd zapin-backup'
USUARIO=zapinbackup
RAIZ=/srv/backup-zapin
CONF=/etc/ssh/sshd_config.d/90-backup-zapin.conf
FW=/etc/nftables.conf

falha() { echo "ERRO: $*" >&2; exit 1; }
[ "$(id -u)" = 0 ] || falha "rode com sudo"
[ "$(hostname)" = mail ] || falha "este script é só para o servidor de e-mail"
ancora='ip saddr @admin_v4 tcp dport 22 ct state new accept'
grep -qF "$ancora" "$FW" || falha "regra do SSH não encontrada em $FW; nada foi alterado"

echo "1/3 Usuário e pasta"
id "$USUARIO" >/dev/null 2>&1 || useradd --system --user-group --no-create-home --home-dir / --shell /usr/sbin/nologin "$USUARIO"
install -d -o root -g root -m 755 "$RAIZ"
install -d -o "$USUARIO" -g "$USUARIO" -m 700 "$RAIZ/repo"
echo "from=\"$ORIGEM\",restrict $CHAVE" > /etc/ssh/backup-zapin.keys
chmod 644 /etc/ssh/backup-zapin.keys

echo "2/3 SSH"
efetiva() { sshd -T -C "user=emerson,host=teste,addr=$ORIGEM"; }
antes=$(efetiva)
cat > "$CONF" <<FIM
Match User $USUARIO
  AuthorizedKeysFile /etc/ssh/backup-zapin.keys
  AuthenticationMethods publickey
  ChrootDirectory $RAIZ
  ForceCommand internal-sftp
  DisableForwarding yes
  PermitTTY no
FIM
if ! sshd -t || [ "$antes" != "$(efetiva)" ]; then
  rm -f "$CONF"; falha "a configuração do SSH afetaria outros usuários; desfeita"
fi
systemctl reload-or-restart ssh

echo "3/3 Firewall"
regra="ip saddr $ORIGEM tcp dport 22 ct state new accept"
if ! grep -qF "$regra" "$FW"; then
  copia="$FW.antes-backup-zapin"
  cp -p "$FW" "$copia"
  sed -i "/ip saddr @admin_v4 tcp dport 22 ct state new accept/a\\    $regra comment \"backup do Zapin\"" "$FW"
  nft -c -f "$FW" || { cp -p "$copia" "$FW"; falha "firewall inválido; desfeito"; }
fi
# Insere só a regra nova, sem recarregar tudo (recarregar apagaria os bloqueios do fail2ban).
if ! nft list chain inet filtro input | grep -q "ip saddr $ORIGEM tcp dport 22"; then
  pos=$(nft -a list chain inet filtro input | awk '/@admin_v4 tcp dport 22/ {print $NF; exit}')
  [ -n "$pos" ] || falha "regra do SSH não encontrada no firewall ativo"
  nft add rule inet filtro input position "$pos" ip saddr "$ORIGEM" tcp dport 22 ct state new accept comment '"backup do Zapin"'
fi
df -h "$RAIZ" | tail -1 | awk '{print "Espaço livre: "$4}'
echo "PRONTO: pode voltar ao Claude."
