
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

  -- SECURITY: Never trust company_id from raw_user_meta_data on signup.
  -- A signup either provides a company_name (creates a new company)
  -- or gets a default workspace. Invited users are placed into a company
  -- server-side via supabaseAdmin after auth.admin.createUser.
  IF v_company_name IS NOT NULL AND length(v_company_name) > 0 THEN
    INSERT INTO public.companies (name) VALUES (v_company_name) RETURNING id INTO v_company_id;
  ELSE
    INSERT INTO public.companies (name) VALUES (v_user_name || '''s Workspace') RETURNING id INTO v_company_id;
  END IF;

  INSERT INTO public.users (id, company_id, name, email, role)
    VALUES (NEW.id, v_company_id, v_user_name, NEW.email, 'admin');

  RETURN NEW;
END;
$function$;
