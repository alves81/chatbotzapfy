
GRANT EXECUTE ON FUNCTION public.get_company_id(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_role(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.has_role(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.has_any_role(uuid, text[]) TO authenticated;
