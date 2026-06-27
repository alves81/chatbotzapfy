
-- 1) Restrict self-update on public.users to safe columns; prevent role/company/is_active escalation
DROP POLICY IF EXISTS users_update_self ON public.users;

CREATE POLICY users_update_self ON public.users
  FOR UPDATE
  USING (id = auth.uid())
  WITH CHECK (
    id = auth.uid()
    AND role = (SELECT u.role FROM public.users u WHERE u.id = auth.uid())
    AND company_id IS NOT DISTINCT FROM (SELECT u.company_id FROM public.users u WHERE u.id = auth.uid())
    AND is_active = (SELECT u.is_active FROM public.users u WHERE u.id = auth.uid())
  );

CREATE POLICY users_update_admin ON public.users
  FOR UPDATE
  USING (
    company_id = public.get_company_id(auth.uid())
    AND public.has_any_role(auth.uid(), ARRAY['admin','super_admin'])
  )
  WITH CHECK (
    company_id = public.get_company_id(auth.uid())
    AND public.has_any_role(auth.uid(), ARRAY['admin','super_admin'])
  );

-- 2) Revoke EXECUTE on SECURITY DEFINER helper functions from anon and authenticated.
--    RLS policies invoke them via the postgres owner regardless of caller EXECUTE grants.
REVOKE EXECUTE ON FUNCTION public.get_company_id(uuid) FROM anon, authenticated, PUBLIC;
REVOKE EXECUTE ON FUNCTION public.get_role(uuid) FROM anon, authenticated, PUBLIC;
REVOKE EXECUTE ON FUNCTION public.has_role(uuid, text) FROM anon, authenticated, PUBLIC;
REVOKE EXECUTE ON FUNCTION public.has_any_role(uuid, text[]) FROM anon, authenticated, PUBLIC;

-- 3) Replace handle_new_user to remove any hardcoded privileged email (defense in depth;
--    current definition no longer references it, this re-asserts the safe version).
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_company_id uuid;
  v_company_name text;
  v_user_name text;
BEGIN
  v_user_name := COALESCE(NEW.raw_user_meta_data->>'name', split_part(NEW.email,'@',1));
  v_company_name := NEW.raw_user_meta_data->>'company_name';

  IF v_company_name IS NOT NULL AND length(v_company_name) > 0 THEN
    INSERT INTO public.companies (name) VALUES (v_company_name) RETURNING id INTO v_company_id;
    INSERT INTO public.users (id, company_id, name, email, role)
      VALUES (NEW.id, v_company_id, v_user_name, NEW.email, 'admin');
  ELSIF (NEW.raw_user_meta_data->>'company_id') IS NOT NULL THEN
    INSERT INTO public.users (id, company_id, name, email, role)
      VALUES (NEW.id, (NEW.raw_user_meta_data->>'company_id')::uuid, v_user_name, NEW.email,
        COALESCE(NEW.raw_user_meta_data->>'role', 'operator'));
  ELSE
    INSERT INTO public.companies (name) VALUES (v_user_name || '''s Workspace') RETURNING id INTO v_company_id;
    INSERT INTO public.users (id, company_id, name, email, role)
      VALUES (NEW.id, v_company_id, v_user_name, NEW.email, 'admin');
  END IF;
  RETURN NEW;
END;
$$;
