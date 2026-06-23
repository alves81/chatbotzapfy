-- 1) Remove hardcoded super_admin email from handle_new_user trigger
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
$function$;

-- 2) Create / rotate vault secret used to authenticate the schedules cron hook
DO $$
DECLARE
  v_secret text := encode(gen_random_bytes(32), 'hex');
  v_existing uuid;
BEGIN
  SELECT id INTO v_existing FROM vault.secrets WHERE name = 'cron_run_schedules';
  IF v_existing IS NULL THEN
    PERFORM vault.create_secret(v_secret, 'cron_run_schedules', 'Auth token for /api/public/hooks/run-schedules');
  ELSE
    PERFORM vault.update_secret(v_existing, v_secret);
  END IF;
END $$;

-- 3) Reschedule the cron job to send the vault secret instead of the anon key
DO $$
DECLARE
  v_token text;
  v_cmd text;
BEGIN
  SELECT decrypted_secret INTO v_token FROM vault.decrypted_secrets WHERE name = 'cron_run_schedules';

  PERFORM cron.unschedule('run-schedules-every-minute')
    WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'run-schedules-every-minute');

  v_cmd := format($cmd$
    SELECT net.http_post(
      url := 'https://project--b452035d-dd02-49e9-855e-30c1a88182fc.lovable.app/api/public/hooks/run-schedules',
      headers := jsonb_build_object('Content-Type','application/json','x-cron-secret', %L),
      body := '{}'::jsonb
    );
  $cmd$, v_token);

  PERFORM cron.schedule('run-schedules-every-minute', '* * * * *', v_cmd);
END $$;