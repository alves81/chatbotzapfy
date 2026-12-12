-- P18: usuário desativado perde o acesso na hora (autorizado em 12/12/2026). Todas as políticas por empresa usam esta função.
CREATE OR REPLACE FUNCTION app_private.get_company_id(_user_id uuid)
RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT company_id FROM public.users WHERE id = _user_id AND is_active
$$;
