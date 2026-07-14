
REVOKE SELECT, INSERT, UPDATE, DELETE ON public.ai_config FROM authenticated;

GRANT SELECT (id, company_id, enabled, agent_name, default_model, system_prompt, temperature, max_tokens, history_limit, created_at, updated_at) ON public.ai_config TO authenticated;
GRANT INSERT (company_id, enabled, agent_name, default_model, system_prompt, temperature, max_tokens, history_limit) ON public.ai_config TO authenticated;
GRANT UPDATE (enabled, agent_name, default_model, system_prompt, temperature, max_tokens, history_limit) ON public.ai_config TO authenticated;
GRANT ALL ON public.ai_config TO service_role;
