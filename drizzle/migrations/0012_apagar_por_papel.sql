-- Só super_admin, admin e supervisor apagam contatos, conversas e mensagens (autorizado em 12/12/2026).
-- RESTRICTIVE soma-se à tenant_all: o isolamento por empresa e as demais operações continuam iguais.
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['contacts','conversations','messages'] LOOP
    EXECUTE format('DROP POLICY IF EXISTS delete_by_role ON public.%I', t);
    EXECUTE format($p$CREATE POLICY delete_by_role ON public.%I AS RESTRICTIVE FOR DELETE TO authenticated
      USING ((SELECT app_private.has_any_role(auth.uid(), '{super_admin,admin,supervisor}'::text[])))$p$, t);
  END LOOP;
END $$;
