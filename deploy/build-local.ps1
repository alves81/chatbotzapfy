# Build do Zapin para o servidor (o Bun não roda na CPU do servidor).
# Uso:  powershell -ExecutionPolicy Bypass -File deploy\build-local.ps1
# Copia o repositório para E:\dev\zapin-build (fora da pasta sincronizada),
# grava o .env apontando para o Supabase do servidor, gera o build node-server
# e envia .output + código para /opt/zapin. Depois rode no servidor:
#   bash /opt/zapin/deploy/install-zapin.sh
$ErrorActionPreference = 'Stop'
$Repo   = Split-Path -Parent $PSScriptRoot
$Build  = 'E:\dev\zapin-build'
$Server = 'root@189.91.128.237'
$Key    = "$HOME\.ssh\id_ed25519"
$Domain = 'zapin.superitelecom.com.br'

robocopy $Repo $Build /MIR /XD .git node_modules .output /XF .env /NFL /NDL /NJH /NJS | Out-Null
if ($LASTEXITCODE -ge 8) { throw "robocopy falhou ($LASTEXITCODE)" }
Set-Location $Build

# Chave pública (anon) do Supabase do Zapin, lida do servidor
$anon = (ssh -o BatchMode=yes -i $Key $Server "cat /etc/zapin/anon.key").Trim()
if ($anon.Length -lt 100) { throw 'ANON_KEY não encontrada no servidor' }
@"
VITE_SUPABASE_URL=https://$Domain
VITE_SUPABASE_PUBLISHABLE_KEY=$anon
VITE_SUPABASE_PROJECT_ID=zapin
SUPABASE_URL=https://$Domain
SUPABASE_PUBLISHABLE_KEY=$anon
SUPABASE_PROJECT_ID=zapin
VITE_TRANSCRIPTION_ENABLED=false
VITE_SIGNUP_ENABLED=false
"@ | Set-Content -Encoding ascii .env

npx --yes bun@1 install --frozen-lockfile
if ($LASTEXITCODE) { throw 'bun install falhou' }
$env:NITRO_PRESET = 'node-server'
npx --yes bun@1 run build
if ($LASTEXITCODE) { throw 'build falhou' }

# Dois pacotes: o código (sem node_modules) e o .output inteiro — o bsdtar do Windows
# aplica --exclude em qualquer nível e cortaria .output/server/node_modules (deps do nitro).
# Caminho fixo: a partir do Git Bash, `tar` seria o GNU, que falha com C:\ e deixaria subir o pacote antigo.
$Tar = "$env:SystemRoot\System32\tar.exe"
& $Tar -czf "$env:TEMP\zapin-src.tgz" --exclude=node_modules --exclude=.output --exclude=.env --exclude=.git .
if ($LASTEXITCODE) { throw 'falha ao empacotar o código' }
& $Tar -czf "$env:TEMP\zapin-output.tgz" .output
if ($LASTEXITCODE) { throw 'falha ao empacotar o .output' }
scp -i $Key "$env:TEMP\zapin-src.tgz" "$env:TEMP\zapin-output.tgz" "${Server}:/root/"
if ($LASTEXITCODE) { throw 'envio ao servidor falhou' }
ssh -i $Key $Server "mkdir -p /opt/zapin && rm -rf /opt/zapin/.output && tar xzf /root/zapin-src.tgz -C /opt/zapin --no-same-permissions --no-same-owner && tar xzf /root/zapin-output.tgz -C /opt/zapin --no-same-permissions --no-same-owner && chmod -R u=rwX,go=rX /opt/zapin && sed -i 's/\r$//' /opt/zapin/deploy/*.sh && test -d /opt/zapin/.output/server/node_modules && echo enviado"
