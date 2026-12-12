-- P19: pela API, ninguém altera o próprio cargo, empresa, situação ou criador (autorizado em 12/12/2026).
-- Antes, admin e super_admin eram liberados. As telas usam o servidor (sem auth.uid()), que checa o cargo em users.functions.ts.
CREATE OR REPLACE FUNCTION public.prevent_user_self_privilege_escalation()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, app_private AS $$
BEGIN
  -- Sem usuário logado = servidor; linha de outra pessoa = regras de users_update_admin.
  IF auth.uid() IS NULL OR auth.uid() <> OLD.id THEN
    RETURN NEW;
  END IF;
  IF (NEW.role, NEW.company_id, NEW.is_active, NEW.created_by)
     IS DISTINCT FROM (OLD.role, OLD.company_id, OLD.is_active, OLD.created_by) THEN
    RAISE EXCEPTION 'not allowed to change own role, company_id, is_active or created_by' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;
