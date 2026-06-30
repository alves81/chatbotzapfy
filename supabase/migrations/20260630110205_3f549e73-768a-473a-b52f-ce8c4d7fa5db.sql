
-- 1) Column-level restriction on ai_config.openai_api_key
REVOKE SELECT, INSERT, UPDATE ON public.ai_config FROM authenticated;
GRANT SELECT (id, company_id, default_model, temperature, max_tokens, system_prompt, created_at, updated_at)
  ON public.ai_config TO authenticated;
GRANT INSERT (id, company_id, default_model, temperature, max_tokens, system_prompt)
  ON public.ai_config TO authenticated;
GRANT UPDATE (default_model, temperature, max_tokens, system_prompt, updated_at)
  ON public.ai_config TO authenticated;
GRANT DELETE ON public.ai_config TO authenticated;

-- 2) Column-level restriction on instances.evolution_apikey and evolution_url
REVOKE SELECT, INSERT, UPDATE ON public.instances FROM authenticated;
GRANT SELECT (id, company_id, name, instance_name, status, phone_number, assigned_user_id,
              last_activity, created_at, updated_at, webhook_url, webhook_last_event_at)
  ON public.instances TO authenticated;
GRANT INSERT (id, company_id, name, instance_name, status, phone_number, assigned_user_id,
              webhook_url)
  ON public.instances TO authenticated;
GRANT UPDATE (name, instance_name, status, phone_number, assigned_user_id, last_activity,
              webhook_url, webhook_last_event_at, updated_at)
  ON public.instances TO authenticated;
GRANT DELETE ON public.instances TO authenticated;

-- 3) Fix handle_new_user: never trust client-supplied role
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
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
    -- Self-registration into an existing company is never allowed to choose a role.
    -- Invited users are upgraded server-side after creation by inviteUser (via service role).
    INSERT INTO public.users (id, company_id, name, email, role)
      VALUES (NEW.id, (NEW.raw_user_meta_data->>'company_id')::uuid, v_user_name, NEW.email, 'operator');
  ELSE
    INSERT INTO public.companies (name) VALUES (v_user_name || '''s Workspace') RETURNING id INTO v_company_id;
    INSERT INTO public.users (id, company_id, name, email, role)
      VALUES (NEW.id, v_company_id, v_user_name, NEW.email, 'admin');
  END IF;
  RETURN NEW;
END;
$function$;
