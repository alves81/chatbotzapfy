
-- 1) Move SECURITY DEFINER helpers out of the API-exposed public schema
CREATE SCHEMA IF NOT EXISTS app_private;
REVOKE ALL ON SCHEMA app_private FROM PUBLIC, anon;
GRANT USAGE ON SCHEMA app_private TO authenticated, service_role;

ALTER FUNCTION public.get_company_id(uuid) SET SCHEMA app_private;
ALTER FUNCTION public.get_role(uuid)        SET SCHEMA app_private;
ALTER FUNCTION public.has_role(uuid, text)  SET SCHEMA app_private;
ALTER FUNCTION public.has_any_role(uuid, text[]) SET SCHEMA app_private;

-- Lock down execution: only authenticated (for RLS evaluation) + service_role
REVOKE ALL ON FUNCTION app_private.get_company_id(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION app_private.get_role(uuid)        FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION app_private.has_role(uuid, text)  FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION app_private.has_any_role(uuid, text[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION app_private.get_company_id(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION app_private.get_role(uuid)        TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION app_private.has_role(uuid, text)  TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION app_private.has_any_role(uuid, text[]) TO authenticated, service_role;

-- 2) Fix users update policies to target authenticated explicitly
DROP POLICY IF EXISTS users_update_self  ON public.users;
DROP POLICY IF EXISTS users_update_admin ON public.users;

CREATE POLICY users_update_self ON public.users
  FOR UPDATE TO authenticated
  USING (id = auth.uid())
  WITH CHECK (
    id = auth.uid()
    AND role        = (SELECT u.role        FROM public.users u WHERE u.id = auth.uid())
    AND company_id IS NOT DISTINCT FROM (SELECT u.company_id FROM public.users u WHERE u.id = auth.uid())
    AND is_active   = (SELECT u.is_active   FROM public.users u WHERE u.id = auth.uid())
  );

CREATE POLICY users_update_admin ON public.users
  FOR UPDATE TO authenticated
  USING (
    company_id = app_private.get_company_id(auth.uid())
    AND app_private.has_any_role(auth.uid(), ARRAY['admin','super_admin'])
  )
  WITH CHECK (
    company_id = app_private.get_company_id(auth.uid())
    AND app_private.has_any_role(auth.uid(), ARRAY['admin','super_admin'])
  );
