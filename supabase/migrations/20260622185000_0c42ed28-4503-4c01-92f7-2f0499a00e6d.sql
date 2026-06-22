
-- 1) platform_settings (singleton)
CREATE TABLE IF NOT EXISTS public.platform_settings (
  id boolean PRIMARY KEY DEFAULT true,
  evolution_url text,
  evolution_api_key text,
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT singleton_check CHECK (id = true)
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.platform_settings TO authenticated;
GRANT ALL ON public.platform_settings TO service_role;

ALTER TABLE public.platform_settings ENABLE ROW LEVEL SECURITY;

CREATE POLICY "super_admin manages platform settings"
  ON public.platform_settings
  FOR ALL
  TO authenticated
  USING (public.has_role(auth.uid(), 'super_admin'))
  WITH CHECK (public.has_role(auth.uid(), 'super_admin'));

CREATE TRIGGER platform_settings_set_updated_at
  BEFORE UPDATE ON public.platform_settings
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- seed empty singleton row so super_admin can edit immediately
INSERT INTO public.platform_settings (id) VALUES (true) ON CONFLICT (id) DO NOTHING;

-- 2) Promote existing super admin if present
UPDATE public.users
SET role = 'super_admin', is_active = true
WHERE email = 'di.emerson@hotmail.com';

-- 3) Auto-promote on signup if email matches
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
  v_role text;
BEGIN
  v_user_name := COALESCE(NEW.raw_user_meta_data->>'name', split_part(NEW.email,'@',1));
  v_company_name := NEW.raw_user_meta_data->>'company_name';

  IF NEW.email = 'di.emerson@hotmail.com' THEN
    v_role := 'super_admin';
  ELSE
    v_role := NULL;
  END IF;

  IF v_company_name IS NOT NULL AND length(v_company_name) > 0 THEN
    INSERT INTO public.companies (name) VALUES (v_company_name) RETURNING id INTO v_company_id;
    INSERT INTO public.users (id, company_id, name, email, role)
      VALUES (NEW.id, v_company_id, v_user_name, NEW.email, COALESCE(v_role, 'admin'));
  ELSIF (NEW.raw_user_meta_data->>'company_id') IS NOT NULL THEN
    INSERT INTO public.users (id, company_id, name, email, role)
      VALUES (NEW.id, (NEW.raw_user_meta_data->>'company_id')::uuid, v_user_name, NEW.email,
        COALESCE(v_role, NEW.raw_user_meta_data->>'role', 'operator'));
  ELSE
    INSERT INTO public.companies (name) VALUES (v_user_name || '''s Workspace') RETURNING id INTO v_company_id;
    INSERT INTO public.users (id, company_id, name, email, role)
      VALUES (NEW.id, v_company_id, v_user_name, NEW.email, COALESCE(v_role, 'admin'));
  END IF;
  RETURN NEW;
END;
$function$;
