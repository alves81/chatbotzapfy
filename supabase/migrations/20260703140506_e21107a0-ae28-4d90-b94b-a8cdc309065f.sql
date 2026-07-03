
-- Enforce column immutability on self-updates via a trigger (RLS row-level
-- checks via same-row subqueries are unreliable; a trigger is authoritative).

CREATE OR REPLACE FUNCTION public.prevent_user_self_privilege_escalation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'app_private'
AS $$
DECLARE
  v_caller uuid := auth.uid();
  v_is_admin boolean := false;
BEGIN
  -- Service role / no auth context (e.g., internal maintenance) bypasses.
  IF v_caller IS NULL THEN
    RETURN NEW;
  END IF;

  -- Admins updating other users are allowed to change privileged columns.
  IF v_caller <> OLD.id THEN
    RETURN NEW;
  END IF;

  BEGIN
    v_is_admin := app_private.has_any_role(v_caller, ARRAY['admin','super_admin']);
  EXCEPTION WHEN OTHERS THEN
    v_is_admin := false;
  END;

  IF v_is_admin THEN
    RETURN NEW;
  END IF;

  IF NEW.role IS DISTINCT FROM OLD.role THEN
    RAISE EXCEPTION 'not allowed to change role' USING ERRCODE = '42501';
  END IF;
  IF NEW.company_id IS DISTINCT FROM OLD.company_id THEN
    RAISE EXCEPTION 'not allowed to change company_id' USING ERRCODE = '42501';
  END IF;
  IF NEW.is_active IS DISTINCT FROM OLD.is_active THEN
    RAISE EXCEPTION 'not allowed to change is_active' USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.prevent_user_self_privilege_escalation() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS users_prevent_self_escalation ON public.users;
CREATE TRIGGER users_prevent_self_escalation
  BEFORE UPDATE ON public.users
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_user_self_privilege_escalation();

-- Simplify the self-update policy: trigger now enforces field-level rules.
DROP POLICY IF EXISTS users_update_self ON public.users;
CREATE POLICY users_update_self ON public.users
  FOR UPDATE TO authenticated
  USING (id = auth.uid())
  WITH CHECK (id = auth.uid());
