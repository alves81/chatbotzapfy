-- Login em duas etapas: quem ativou só enxerga dados depois do código (token com aal2).
-- Vale no banco para a API, o Realtime e o Storage: ter só a senha não basta, mesmo fora da tela.
CREATE OR REPLACE FUNCTION app_private.mfa_ok()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT coalesce(auth.jwt() ->> 'aal', '') = 'aal2'
      OR NOT EXISTS (SELECT 1 FROM auth.mfa_factors f WHERE f.user_id = auth.uid() AND f.status = 'verified')
$$;
REVOKE ALL ON FUNCTION app_private.mfa_ok() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION app_private.mfa_ok() TO authenticated, service_role;

-- RESTRICTIVE: soma-se às regras atuais, sem mudar nenhuma. Tabela nova precisa criar a sua.
DO $$
DECLARE t record;
BEGIN
  FOR t IN
    SELECT n.nspname, c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
     WHERE (n.nspname = 'public' AND c.relkind IN ('r', 'p')) OR (n.nspname = 'storage' AND c.relname = 'objects')
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS login_duas_etapas ON %I.%I', t.nspname, t.relname);
    EXECUTE format(
      'CREATE POLICY login_duas_etapas ON %I.%I AS RESTRICTIVE FOR ALL TO authenticated USING ((SELECT app_private.mfa_ok()))',
      t.nspname, t.relname);
  END LOOP;
END $$;

-- Quem já ativou, para a tela de Usuários (o esquema auth não é exposto pela API).
CREATE OR REPLACE FUNCTION public.users_with_mfa()
RETURNS SETOF uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT DISTINCT f.user_id FROM auth.mfa_factors f WHERE f.status = 'verified'
$$;
REVOKE ALL ON FUNCTION public.users_with_mfa() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.users_with_mfa() TO service_role;
