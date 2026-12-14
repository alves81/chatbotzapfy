#!/usr/bin/env bash
# Restaura um dump do Zapin num contêiner Supabase JÁ iniciado e vazio. APAGA o conteúdo atual do banco de destino.
# Uso: restaurar-banco.sh <contêiner> <zapin-db.dump>
# Antes: devolver a pgsodium_root.key ao volume do contêiner, senão o cofre (vault) não abre.
set -Eeuo pipefail
C=${1:?contêiner}; DUMP=${2:?arquivo .dump}
[ -s "$DUMP" ] || { echo "Dump não encontrado: $DUMP" >&2; exit 1; }
read -rp "Isto APAGA o banco atual de '$C'. Digite o nome do contêiner para confirmar: " ok
[ "$ok" = "$C" ] || { echo "Cancelado."; exit 1; }
sql() { docker exec -i "$C" psql -U supabase_admin -d postgres -v ON_ERROR_STOP=1 -q; }

# O papel é criado pelo serviço realtime. As permissões padrão da instalação nova precisam sair antes:
# senão elas se somam às do dump e o usuário logado passa a ler as chaves em instances e ai_config.
sql <<'FIM'
DO $$ BEGIN CREATE ROLE supabase_realtime_admin NOLOGIN NOINHERIT; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ DECLARE r text; o text; BEGIN
  FOREACH r IN ARRAY ARRAY['postgres','supabase_admin'] LOOP
    FOREACH o IN ARRAY ARRAY['TABLES','SEQUENCES','FUNCTIONS'] LOOP
      EXECUTE format('ALTER DEFAULT PRIVILEGES FOR ROLE %I IN SCHEMA public REVOKE ALL ON %s FROM anon, authenticated, service_role', r, o);
    END LOOP;
  END LOOP;
END $$;
FIM
docker exec -i "$C" pg_restore -U supabase_admin -d postgres --clean --if-exists < "$DUMP" || echo "AVISO: confira os erros acima" >&2

sql <<'FIM'
DO $$ BEGIN
  IF has_column_privilege('authenticated','public.instances','evolution_apikey','SELECT')
     OR has_column_privilege('authenticated','public.instances','meta_access_token','SELECT')
     OR has_column_privilege('authenticated','public.ai_config','openai_api_key','SELECT') THEN
    RAISE EXCEPTION 'PERMISSÕES ERRADAS: o usuário logado lê chaves secretas. Não coloque no ar.';
  END IF;
END $$;
FIM
echo "Banco restaurado e permissões das chaves conferidas."
