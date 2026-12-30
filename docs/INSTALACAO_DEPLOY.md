# Instalação e deploy fora do Lovable

## 0. Instalação em produção atual — https://zapin.superitelecom.com.br (04/12/2026)

Servidor do NEXOP / OLT Manager (Ubuntu 24.04, 189.91.128.237, 4 vCPU, 3,8 GB RAM).

| Peça | Onde |
|---|---|
| Supabase próprio (independente do NEXOP) | `/opt/supabase-zapin`, projeto docker `zapin`, containers `zapin-*`, API em `127.0.0.1:8002`. Só db, auth, rest, realtime, storage, imgproxy, functions e envoy (sem Studio, meta e pooler). ~600 MB de RAM |
| App (nitro `node-server`) | `/opt/zapin/.output`, serviço systemd `zapin` (usuário `zapin`, `127.0.0.1:3100`, MemoryMax 600M) |
| Segredos | `/etc/zapin/zapin.conf` (token do webhook, Evolution), `/etc/zapin/app.env` (variáveis do app), `/opt/supabase-zapin/.env` (chaves do Supabase). Tudo 0600 |
| nginx | `/etc/nginx/sites-available/zapin`: `/(rest|auth|storage|functions|realtime)/v1/` → API; o resto → app. Certificado certbot `zapin` (renovação recarrega o nginx) |
| Cron | `run-schedules-every-minute` e `consolidate-groups-hourly` → `https://zapin.superitelecom.com.br/api/public/hooks/*` (Vault `cron_run_schedules`) |
| Webhook Evolution | `https://zapin.superitelecom.com.br/functions/v1/evolution-webhook` com header `apikey` = `EVOLUTION_WEBHOOK_TOKEN` (configurado automaticamente por "Reconfigurar webhook" na tela Instâncias) |
| Super admin | criado pelo instalador; credenciais em `/root/zapin-admin.txt` (0600) |

| Evolution API v2.3.8 (só interna) | container `zapin-evolution` (`/opt/evolution`, `deploy/install-evolution.sh`), rede `zapin_default` com alias `evolution` e `127.0.0.1:8080`; `/etc/hosts` mapeia `evolution` → 127.0.0.1, então `http://evolution:8080` vale no app e na edge function. Banco `evolution` no Postgres do Zapin, sem Redis, limite de 512 MB. Chave em `/etc/zapin/evolution.conf`, já gravada em `platform_settings` |

| API oficial da Meta | Edge Function `meta-webhook` (`https://zapin.superitelecom.com.br/functions/v1/meta-webhook`), App Secret e verify token em Configurações (super admin). Guia: `docs/META_CLOUD_API.md` |

Decisões desta instalação:
- **Banco novo e vazio**, sem dados do Lovable Cloud. A migração de dados é uma etapa separada.
- **Cadastro público desligado** (`DISABLE_SIGNUP=true`): não há SMTP. Usuários e empresas são criados pelo super admin nas telas Usuários/Configurações. A aba "Criar conta" fica oculta no build (`VITE_SIGNUP_ENABLED=false`).
- **IA e transcrição desligadas** (sem `LOVABLE_API_KEY`). O botão "Transcrever", a transcrição automática e o menu Transcrições ficam ocultos (`VITE_TRANSCRIPTION_ENABLED=false`).
- As flags `VITE_*_ENABLED` ficam em `src/lib/features.ts` e são gravadas pelo `build-local.ps1`. Sem a variável, o recurso fica ligado (comportamento do Lovable).
- O Bun não roda na CPU do servidor (sem SSE4.2): **o build é feito no PC**.

Atualizar o app:
```powershell
powershell -ExecutionPolicy Bypass -File deploy\build-local.ps1
```
```bash
ssh root@189.91.128.237 'bash /opt/zapin/deploy/install-zapin.sh'   # idempotente: migrations novas, função, serviço, nginx
```
`install-zapin.sh` aplica migrations novas (`supabase/migrations` e `drizzle/migrations`, registradas em `supabase_migrations.schema_migrations`), publica a edge function e reinicia o app. Nunca rode o `install-nexop.sh` achando que atualiza o Zapin: são instalações separadas.

### Backup
`deploy/zapin-backup.sh` fica instalado em `/usr/local/sbin/zapin-backup` e roda pelo timer `zapin-backup.timer` (diário às 03:30, guarda 7 de cada banco e 2 dos arquivos, que são cópias inteiras) em `/var/backups/zapin` (0700). Ele gera:
- `zapin-db-AAAA-MM-DD.dump`: `pg_dump -Fc` do banco `postgres` (app, auth, storage, cron, vault);
- `zapin-evolution-AAAA-MM-DD.dump`: banco `evolution` (sessões do WhatsApp);
- `zapin-storage-AAAA-MM-DD.tar.gz`: arquivos dos buckets.

Rodar na hora: `systemctl start zapin-backup` (log: `journalctl -u zapin-backup`). O aviso `file changed as we read it` no log é normal: chegou uma mídia durante a cópia, e o backup vale.

#### Cópia externa (desde 14/12/2026)
`zapin-backup-externo.timer` envia todo dia, às 04:30 UTC (01:30 em Brasília), uma cópia criptografada e incremental (restic) para o servidor de e-mail, `189.91.142.130:/srv/backup-zapin/repo`. Guarda 14 dias, 8 semanas e 6 meses, e confere parte dos dados aos domingos. Para de enviar se o destino tiver menos de 20 GB livres.
- **Inclui:** os dois bancos, os arquivos dos buckets, `/etc/zapin`, `/opt/supabase-zapin/.env`, `/opt/evolution`, o site do nginx, as instâncias da Evolution e a `pgsodium_root.key`, sem a qual o cofre (vault) não abre. NEXOP e OLT Manager **não** entram.
- **Senha:** `/etc/zapin/backup-senha.txt`. **Guarde uma cópia fora do servidor:** sem ela, a cópia externa não abre.
- **Usar:** `systemctl start zapin-backup-externo` (enviar já), `journalctl -u zapin-backup-externo` (log), `zapin-backup-externo restic snapshots` (listar).
- **Scripts:** `deploy/backup-externo/`. `destino.sh` prepara o servidor que recebe; `instalar-no-zapin.sh` liga a rotina.
- **Limite conhecido:** quem invadir o servidor do Zapin como root pode apagar também a cópia externa, porque a chave de envio permite apagar (a rotina precisa disso para descartar cópias antigas).

#### Restaurar
Testado em 14/12/2026 com a cópia externa: 550 arquivos idênticos, e contagens, donos, permissões e políticas do banco iguais aos de produção.
1. Buscar os arquivos. No servidor do Zapin: `zapin-backup-externo restic restore latest --target /root/rest`. Se ele não existir mais, no servidor de e-mail, com a senha guardada: `apt-get install restic` e `restic -r /srv/backup-zapin/repo restore latest --target /root/rest`.
2. Numa máquina nova, devolver `/etc/zapin`, `/opt/supabase-zapin/.env` e `/opt/evolution`, instalar com `install-zapin.sh` e devolver a `pgsodium_root.key` ao volume `zapin_db-config`.
3. Parar o que grava ou envia mensagens: `systemctl stop zapin` e `docker stop zapin-evolution`.
4. Banco principal: `bash deploy/backup-externo/restaurar-banco.sh zapin-db /root/rest/var/backups/zapin-externo/zapin-db.dump`.
5. Banco da Evolution: `docker exec -i zapin-db pg_restore -U supabase_admin -d evolution --clean --if-exists < /root/rest/var/backups/zapin-externo/zapin-evolution.dump`.
6. Arquivos: `rsync -a /root/rest/opt/supabase-zapin/volumes/storage/ /opt/supabase-zapin/volumes/storage/`.
7. Ligar a Evolution e o app, conferir as telas e apagar `/root/rest`, que contém segredos.

**Não use `pg_restore --no-owner` direto**, como este documento indicava antes: os dados voltam, mas o usuário logado passa a ler as chaves da Evolution e da Meta em `instances` e a da OpenAI em `ai_config`. O `restaurar-banco.sh` evita isso e confere no fim.

### Vigia de travamento (event loop)
`src/lib/loop-watchdog.server.ts` é ligado por `LOOP_WATCHDOG=1` no `/etc/zapin/app.env` (o `install-zapin.sh` grava esse valor). Uma worker thread confere a cada 1 s se o processo principal está respondendo. Se ele ficar parado mais de 15 s, a worker pausa o processo por um instante pelo inspector do Node, grava a pilha (função, arquivo:linha) e o retoma. Quando o processo volta a responder, grava um aviso. Se o travamento continuar, repete o registro a cada 60 s. Só observa: não muda requisições nem regras. Fora do Node (Lovable/Cloudflare) ou sem a variável, não faz nada.

Ver os registros: `journalctl -u zapin | grep loop-watchdog`. Desligar: apague a linha do `app.env` e rode `systemctl restart zapin`. Teste: `src/lib/loop-watchdog.test.ts` trava o loop de propósito e confere a pilha e o aviso de retorno.

Pendências desta instalação: SMTP (recuperação de senha), configurar a Evolution em Configurações, migrar os dados do Lovable (se for o caso).

> Escrito em 04/12/2026. Os passos foram montados a partir do código. **Ainda não foram executados de ponta a ponta.** Itens marcados com ⚠ precisam ser validados no primeiro deploy.

### Acesso ao servidor (desde 15/12/2026)
- SSH só com chave, para `root` e `emerson` (`/etc/ssh/sshd_config.d/10-somente-chave.conf`). A senha do `emerson` continua valendo no console da máquina virtual e no `sudo`.
- Novo computador: gere a chave nele (`ssh-keygen -t ed25519`) e acrescente o conteúdo do `.pub` em `/home/emerson/.ssh/authorized_keys`, a partir de um computador que já entra.
- Voltar atrás: apagar o arquivo `10-somente-chave.conf` e rodar `systemctl reload ssh`.

## 1. Rodar localmente contra o Supabase atual (Lovable Cloud)

Pré-requisitos: Node 22+ (ou Bun), Git.

```powershell
bun install            # ou: npm install  (respeita bun.lock; não atualize dependências)
bun run dev            # vite dev → http://localhost:8080 (porta padrão do template ⚠)
```

- O `.env` versionado já aponta para o projeto Supabase `ykdsvarreaasdskixoyo` (só a chave pública).
- Para as server functions administrativas funcionarem localmente, crie `.env.local` (ignorado pelo git) com:
  ```
  SUPABASE_SERVICE_ROLE_KEY=...
  EVOLUTION_WEBHOOK_TOKEN=...
  LOVABLE_API_KEY=...        # só para transcrição/IA
  ```
  A service role key do Lovable Cloud precisa ser obtida com o Lovable/Supabase. ⚠ Confirme se o projeto dá acesso ao painel Supabase.
- **Cuidado:** local + banco de produção = você está mexendo em dados reais.

Testes unitários (não há script no package.json):
```powershell
npx vitest run
```

## 2. Migrar para infraestrutura própria

### 2.1 Supabase (cloud ou self-hosted)
1. Crie o projeto e habilite as extensões `pg_cron`, `pg_net`, `pg_trgm` (schema `extensions`) e o Vault.
2. Aplique as migrations **na ordem**: `supabase/migrations/*.sql` (por nome/data) e depois `drizzle/migrations/0000…0003`.
   - ⚠ A migration que cria o cron (`…run-schedules…`) tem a URL do Lovable fixa. Depois de aplicar, **reagende** o job (2.4).
3. Crie os buckets **privados** `media`, `logos`, `knowledge`, `imports` (não estão nas migrations).
4. Auth: habilite e-mail/senha; configure Site URL e Redirect URLs (`/`, `/reset-password`) para o novo domínio.
5. Regenere os tipos se o schema mudar: `supabase gen types typescript --project-id <id> > src/integrations/supabase/types.ts`.
6. Migração de dados: dump/restore do schema `public`, `auth.users` e dos objetos de Storage (as `media_url` são URLs assinadas do projeto antigo e **deixam de funcionar** num projeto novo ⚠).

### 2.2 Edge Function `evolution-webhook`
```powershell
supabase functions deploy evolution-webhook --no-verify-jwt
supabase secrets set EVOLUTION_WEBHOOK_TOKEN=... LOVABLE_API_KEY=...
```
- `--no-verify-jwt` é necessário: a Evolution manda `apikey`, não JWT (o `supabase/config.toml` só tem o `project_id` e não declara isso ⚠).
- `SUPABASE_URL` e `SUPABASE_SERVICE_ROLE_KEY` são injetadas pelo Supabase.

### 2.3 App (TanStack Start)
- `bun run build` gera a saída do **nitro**. O preset padrão do `@lovable.dev/vite-tanstack-config` é **Cloudflare** ⚠. Para Node/VPS, Vercel etc. é preciso trocar o preset do nitro em `vite.config.ts` (mudança de configuração: pedir aprovação).
- Variáveis no servidor: `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `EVOLUTION_WEBHOOK_TOKEN`, opcionais `EVOLUTION_API_URL`, `EVOLUTION_API_KEY`, `LOVABLE_API_KEY`. No build: `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, `VITE_SUPABASE_PROJECT_ID`.
- Leia `process.env` **dentro** dos handlers: em Workers, leituras no topo do módulo resultam em `undefined`.

### 2.4 pg_cron
Recriar os dois jobs com a URL nova da app (o segredo vem do Vault `cron_run_schedules`):
```sql
select cron.unschedule('run-schedules-every-minute');
select cron.schedule('run-schedules-every-minute', '* * * * *', $$
  select net.http_post(
    url := 'https://SEU-DOMINIO/api/public/hooks/run-schedules',
    headers := jsonb_build_object('Content-Type','application/json',
      'Authorization','Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name='cron_run_schedules')),
    body := '{}'::jsonb);
$$);
-- idem para 'consolidate-groups-hourly' ('17 * * * *') → /api/public/hooks/consolidate-groups
```
⚠ O SQL exato do job `consolidate-groups-hourly` não está versionado. Confira no banco atual (`select * from cron.job`) antes de recriar.

### 2.5 Evolution API
- Super admin: **Configurações → Integração Evolution API** (grava em `platform_settings`) ou as variáveis `EVOLUTION_API_URL/KEY`.
- Em cada instância use **Reconfigurar webhook** para apontar para `SUPABASE_URL/functions/v1/evolution-webhook` com o token.

## 3. Dependências do Lovable a substituir

| Dependência | Uso | Alternativa (requer aprovação) |
|---|---|---|
| `@lovable.dev/vite-tanstack-config` | config de build | manter (é um pacote npm), ou montar a config Vite/TanStack/nitro manualmente |
| Lovable AI Gateway (`ai.gateway.lovable.dev`, `@lovable.dev/ai-gateway`) | IA do chatbot e transcrição | manter com `LOVABLE_API_KEY` válida, ou trocar por OpenAI/Anthropic/Gemini direto |
| `LOVABLE_DB_MIGRATION_URL` em `drizzle.config.ts` | migrations | trocar pela connection string própria |
| URL `project--…lovable.app` no cron | agendamentos | reagendar (2.4) |
| `lovable-error-reporting.ts`, `componentTagger` | telemetria/dev | inofensivos fora do Lovable; remover só com aprovação |
