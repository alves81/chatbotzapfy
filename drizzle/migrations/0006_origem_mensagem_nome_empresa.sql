-- Quem enviou cada mensagem e nome padrão da empresa em português. Só aditiva.

-- Mensagens: origem do envio e atendente que enviou (quando houver).
-- origin: agent (atendente pelo Zapin), bot (chatbot), automation (resposta automática),
-- ai (IA), campaign (campanha/agendamento), phone (enviada pelo celular/app do WhatsApp).
ALTER TABLE public.messages
  ADD COLUMN IF NOT EXISTS origin text,
  ADD COLUMN IF NOT EXISTS sent_by_user_id uuid REFERENCES public.users(id) ON DELETE SET NULL;
DO $$ BEGIN
  ALTER TABLE public.messages ADD CONSTRAINT messages_origin_check
    CHECK (origin IS NULL OR origin IN ('agent','bot','automation','ai','campaign','phone'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Cadastro sem nome de empresa: "Empresa de <nome>" no lugar de "<nome>'s Workspace".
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
    INSERT INTO public.companies (name) VALUES ('Empresa de ' || v_user_name) RETURNING id INTO v_company_id;
  END IF;

  INSERT INTO public.users (id, company_id, name, email, role)
    VALUES (NEW.id, v_company_id, v_user_name, NEW.email, 'admin');

  RETURN NEW;
END;
$function$;

-- Empresas já criadas com o nome automático em inglês.
UPDATE public.companies
  SET name = 'Empresa de ' || left(name, length(name) - length('''s Workspace'))
  WHERE name LIKE '%''s Workspace';
