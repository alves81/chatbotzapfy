-- As regras de acesso conferem empresa e cargo uma vez por consulta, e não linha por linha. Quem vê o quê não muda.
-- Troca f(auth.uid()) por (SELECT f(auth.uid())) só nas regras que ainda não usam SELECT.
-- search_path vazio: o pg_policies escreve os nomes por inteiro (auth.uid, e não uid).
SET LOCAL search_path = '';

DO $$
DECLARE
  p record;
  q text;
  c text;
  fn constant text := '(app_private\.(?:get_company_id|has_role|has_any_role)\(auth\.uid\(\)[^()]*\))';
BEGIN
  FOR p IN
    SELECT schemaname, tablename, policyname, qual, with_check
      FROM pg_policies
     WHERE (schemaname = 'public' OR (schemaname = 'storage' AND tablename = 'objects' AND policyname LIKE 'tenant storage %'))
       AND concat(qual, with_check) LIKE '%auth.uid()%'
       AND concat(qual, with_check) NOT LIKE '%SELECT%'
  LOOP
    q := regexp_replace(regexp_replace(p.qual, fn, '(SELECT \1)', 'g'), '= auth\.uid\(\)', '= (SELECT auth.uid())', 'g');
    c := regexp_replace(regexp_replace(p.with_check, fn, '(SELECT \1)', 'g'), '= auth\.uid\(\)', '= (SELECT auth.uid())', 'g');
    EXECUTE format('ALTER POLICY %I ON %I.%I', p.policyname, p.schemaname, p.tablename)
      || coalesce(' USING (' || q || ')', '') || coalesce(' WITH CHECK (' || c || ')', '');
  END LOOP;
END $$;

ALTER POLICY "Super admin reads all activity logs" ON public.activity_logs
  USING ((SELECT app_private.has_role(auth.uid(), 'super_admin'::text)));

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public'
              AND concat(qual, with_check) LIKE '%auth.uid()%' AND concat(qual, with_check) NOT LIKE '%SELECT%') THEN
    RAISE EXCEPTION 'Sobrou regra de acesso sem a troca';
  END IF;
END $$;
