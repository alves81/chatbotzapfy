
-- ============ HELPERS ============
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END; $$;

-- ============ COMPANIES ============
CREATE TABLE public.companies (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  cnpj text,
  logo_url text,
  address text,
  plan text NOT NULL DEFAULT 'free',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.companies TO authenticated;
GRANT ALL ON public.companies TO service_role;
ALTER TABLE public.companies ENABLE ROW LEVEL SECURITY;

-- ============ USERS (mirrors auth.users) ============
CREATE TABLE public.users (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  company_id uuid REFERENCES public.companies(id) ON DELETE CASCADE,
  name text NOT NULL,
  email text NOT NULL UNIQUE,
  role text NOT NULL DEFAULT 'operator' CHECK (role IN ('super_admin','admin','supervisor','operator')),
  avatar_url text,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.users TO authenticated;
GRANT ALL ON public.users TO service_role;
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;

-- ============ SECURITY DEFINER HELPERS (avoid RLS recursion) ============
CREATE OR REPLACE FUNCTION public.get_company_id(_user_id uuid)
RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT company_id FROM public.users WHERE id = _user_id
$$;

CREATE OR REPLACE FUNCTION public.get_role(_user_id uuid)
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT role FROM public.users WHERE id = _user_id AND is_active = true
$$;

CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS(SELECT 1 FROM public.users WHERE id = _user_id AND role = _role AND is_active = true)
$$;

CREATE OR REPLACE FUNCTION public.has_any_role(_user_id uuid, _roles text[])
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS(SELECT 1 FROM public.users WHERE id = _user_id AND role = ANY(_roles) AND is_active = true)
$$;

-- ============ COMPANIES RLS ============
CREATE POLICY companies_select_own ON public.companies FOR SELECT TO authenticated
  USING (id = public.get_company_id(auth.uid()) OR public.has_role(auth.uid(),'super_admin'));
CREATE POLICY companies_update_admin ON public.companies FOR UPDATE TO authenticated
  USING ((id = public.get_company_id(auth.uid()) AND public.has_any_role(auth.uid(), ARRAY['admin','super_admin'])) OR public.has_role(auth.uid(),'super_admin'))
  WITH CHECK ((id = public.get_company_id(auth.uid()) AND public.has_any_role(auth.uid(), ARRAY['admin','super_admin'])) OR public.has_role(auth.uid(),'super_admin'));
-- INSERT/DELETE only by service_role (signup trigger / super_admin)

-- ============ USERS RLS ============
CREATE POLICY users_select_self_or_same_company ON public.users FOR SELECT TO authenticated
  USING (id = auth.uid() OR company_id = public.get_company_id(auth.uid()) OR public.has_role(auth.uid(),'super_admin'));
CREATE POLICY users_update_self ON public.users FOR UPDATE TO authenticated
  USING (id = auth.uid() OR (company_id = public.get_company_id(auth.uid()) AND public.has_any_role(auth.uid(), ARRAY['admin','super_admin'])))
  WITH CHECK (id = auth.uid() OR (company_id = public.get_company_id(auth.uid()) AND public.has_any_role(auth.uid(), ARRAY['admin','super_admin'])));
CREATE POLICY users_insert_admin ON public.users FOR INSERT TO authenticated
  WITH CHECK (company_id = public.get_company_id(auth.uid()) AND public.has_any_role(auth.uid(), ARRAY['admin','super_admin']));
CREATE POLICY users_delete_admin ON public.users FOR DELETE TO authenticated
  USING (company_id = public.get_company_id(auth.uid()) AND public.has_any_role(auth.uid(), ARRAY['admin','super_admin']));

CREATE TRIGGER trg_users_updated BEFORE UPDATE ON public.users FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_companies_updated BEFORE UPDATE ON public.companies FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ============ SIGNUP TRIGGER: create company + user from auth.users metadata ============
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_company_id uuid;
  v_company_name text;
  v_user_name text;
BEGIN
  v_user_name := COALESCE(NEW.raw_user_meta_data->>'name', split_part(NEW.email,'@',1));
  v_company_name := NEW.raw_user_meta_data->>'company_name';

  IF v_company_name IS NOT NULL AND length(v_company_name) > 0 THEN
    -- New self-signup: create the company and make this user the admin
    INSERT INTO public.companies (name) VALUES (v_company_name) RETURNING id INTO v_company_id;
    INSERT INTO public.users (id, company_id, name, email, role)
      VALUES (NEW.id, v_company_id, v_user_name, NEW.email, 'admin');
  ELSIF (NEW.raw_user_meta_data->>'company_id') IS NOT NULL THEN
    -- Invited user
    INSERT INTO public.users (id, company_id, name, email, role)
      VALUES (NEW.id, (NEW.raw_user_meta_data->>'company_id')::uuid, v_user_name, NEW.email,
        COALESCE(NEW.raw_user_meta_data->>'role','operator'));
  ELSE
    -- Fallback: create solo company
    INSERT INTO public.companies (name) VALUES (v_user_name || '''s Workspace') RETURNING id INTO v_company_id;
    INSERT INTO public.users (id, company_id, name, email, role)
      VALUES (NEW.id, v_company_id, v_user_name, NEW.email, 'admin');
  END IF;
  RETURN NEW;
END; $$;

CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- ============ GENERIC HELPER MACRO: standard tenant RLS ============
-- For each tenant table we apply: SELECT/INSERT/UPDATE/DELETE where company_id = get_company_id(auth.uid())

-- ============ INSTANCES ============
CREATE TABLE public.instances (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  name text NOT NULL,
  instance_name text NOT NULL,
  evolution_url text,
  evolution_apikey text,
  status text NOT NULL DEFAULT 'disconnected' CHECK (status IN ('connected','disconnected','connecting','qrcode')),
  phone_number text,
  assigned_user_id uuid REFERENCES public.users(id) ON DELETE SET NULL,
  last_activity timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.instances TO authenticated;
GRANT ALL ON public.instances TO service_role;
ALTER TABLE public.instances ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_all ON public.instances FOR ALL TO authenticated
  USING (company_id = public.get_company_id(auth.uid()))
  WITH CHECK (company_id = public.get_company_id(auth.uid()));
CREATE TRIGGER trg_instances_updated BEFORE UPDATE ON public.instances FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ============ CONTACTS ============
CREATE TABLE public.contacts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  name text NOT NULL,
  phone text NOT NULL,
  cpf_cnpj text,
  email text,
  city text,
  state text,
  company_name text,
  birth_date date,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, phone)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.contacts TO authenticated;
GRANT ALL ON public.contacts TO service_role;
ALTER TABLE public.contacts ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_all ON public.contacts FOR ALL TO authenticated
  USING (company_id = public.get_company_id(auth.uid()))
  WITH CHECK (company_id = public.get_company_id(auth.uid()));
CREATE TRIGGER trg_contacts_updated BEFORE UPDATE ON public.contacts FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE INDEX idx_contacts_company ON public.contacts(company_id);

-- ============ CUSTOM FIELDS ============
CREATE TABLE public.custom_fields (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  name text NOT NULL,
  field_key text NOT NULL,
  field_type text NOT NULL CHECK (field_type IN ('text','number','date','select','checkbox')),
  options jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, field_key)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.custom_fields TO authenticated;
GRANT ALL ON public.custom_fields TO service_role;
ALTER TABLE public.custom_fields ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_all ON public.custom_fields FOR ALL TO authenticated
  USING (company_id = public.get_company_id(auth.uid()))
  WITH CHECK (company_id = public.get_company_id(auth.uid()));

CREATE TABLE public.contact_custom_values (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  contact_id uuid NOT NULL REFERENCES public.contacts(id) ON DELETE CASCADE,
  custom_field_id uuid NOT NULL REFERENCES public.custom_fields(id) ON DELETE CASCADE,
  value text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (contact_id, custom_field_id)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.contact_custom_values TO authenticated;
GRANT ALL ON public.contact_custom_values TO service_role;
ALTER TABLE public.contact_custom_values ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_all ON public.contact_custom_values FOR ALL TO authenticated
  USING (company_id = public.get_company_id(auth.uid()))
  WITH CHECK (company_id = public.get_company_id(auth.uid()));

-- ============ TAGS ============
CREATE TABLE public.tags (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  name text NOT NULL,
  color text NOT NULL DEFAULT '#3b82f6',
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.tags TO authenticated;
GRANT ALL ON public.tags TO service_role;
ALTER TABLE public.tags ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_all ON public.tags FOR ALL TO authenticated
  USING (company_id = public.get_company_id(auth.uid()))
  WITH CHECK (company_id = public.get_company_id(auth.uid()));

CREATE TABLE public.contact_tags (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  contact_id uuid NOT NULL REFERENCES public.contacts(id) ON DELETE CASCADE,
  tag_id uuid NOT NULL REFERENCES public.tags(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (contact_id, tag_id)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.contact_tags TO authenticated;
GRANT ALL ON public.contact_tags TO service_role;
ALTER TABLE public.contact_tags ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_all ON public.contact_tags FOR ALL TO authenticated
  USING (company_id = public.get_company_id(auth.uid()))
  WITH CHECK (company_id = public.get_company_id(auth.uid()));

-- ============ TEMPLATES ============
CREATE TABLE public.templates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  name text NOT NULL,
  category text,
  body text NOT NULL,
  media_type text NOT NULL DEFAULT 'text' CHECK (media_type IN ('text','image','document','audio')),
  media_url text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.templates TO authenticated;
GRANT ALL ON public.templates TO service_role;
ALTER TABLE public.templates ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_all ON public.templates FOR ALL TO authenticated
  USING (company_id = public.get_company_id(auth.uid()))
  WITH CHECK (company_id = public.get_company_id(auth.uid()));
CREATE TRIGGER trg_templates_updated BEFORE UPDATE ON public.templates FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ============ CAMPAIGNS ============
CREATE TABLE public.campaigns (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  name text NOT NULL,
  instance_id uuid REFERENCES public.instances(id) ON DELETE SET NULL,
  template_id uuid REFERENCES public.templates(id) ON DELETE SET NULL,
  recipient_type text CHECK (recipient_type IN ('all','tag','manual')),
  recipient_tag_id uuid REFERENCES public.tags(id) ON DELETE SET NULL,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','scheduled','running','paused','completed','cancelled','error')),
  delay_min integer NOT NULL DEFAULT 5,
  delay_max integer NOT NULL DEFAULT 30,
  daily_limit integer NOT NULL DEFAULT 500,
  allowed_start_time time,
  allowed_end_time time,
  pause_every integer,
  pause_duration integer,
  total_recipients integer NOT NULL DEFAULT 0,
  sent_count integer NOT NULL DEFAULT 0,
  error_count integer NOT NULL DEFAULT 0,
  scheduled_at timestamptz,
  created_by uuid REFERENCES public.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.campaigns TO authenticated;
GRANT ALL ON public.campaigns TO service_role;
ALTER TABLE public.campaigns ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_all ON public.campaigns FOR ALL TO authenticated
  USING (company_id = public.get_company_id(auth.uid()))
  WITH CHECK (company_id = public.get_company_id(auth.uid()));
CREATE TRIGGER trg_campaigns_updated BEFORE UPDATE ON public.campaigns FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE public.campaign_recipients (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  campaign_id uuid NOT NULL REFERENCES public.campaigns(id) ON DELETE CASCADE,
  contact_id uuid REFERENCES public.contacts(id) ON DELETE SET NULL,
  resolved_message text,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','sent','delivered','read','error')),
  error_message text,
  sent_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.campaign_recipients TO authenticated;
GRANT ALL ON public.campaign_recipients TO service_role;
ALTER TABLE public.campaign_recipients ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_all ON public.campaign_recipients FOR ALL TO authenticated
  USING (company_id = public.get_company_id(auth.uid()))
  WITH CHECK (company_id = public.get_company_id(auth.uid()));
CREATE INDEX idx_camp_recipients_campaign ON public.campaign_recipients(campaign_id);

-- ============ SCHEDULES ============
CREATE TABLE public.schedules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  contact_id uuid REFERENCES public.contacts(id) ON DELETE CASCADE,
  campaign_id uuid REFERENCES public.campaigns(id) ON DELETE CASCADE,
  instance_id uuid REFERENCES public.instances(id) ON DELETE SET NULL,
  message text,
  template_id uuid REFERENCES public.templates(id) ON DELETE SET NULL,
  schedule_type text NOT NULL CHECK (schedule_type IN ('once','daily','weekly','monthly')),
  scheduled_date date,
  scheduled_time time,
  weekly_days jsonb,
  monthly_day integer,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','sent','error','cancelled')),
  next_run_at timestamptz,
  created_by uuid REFERENCES public.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.schedules TO authenticated;
GRANT ALL ON public.schedules TO service_role;
ALTER TABLE public.schedules ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_all ON public.schedules FOR ALL TO authenticated
  USING (company_id = public.get_company_id(auth.uid()))
  WITH CHECK (company_id = public.get_company_id(auth.uid()));
CREATE TRIGGER trg_schedules_updated BEFORE UPDATE ON public.schedules FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE public.schedule_executions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  schedule_id uuid NOT NULL REFERENCES public.schedules(id) ON DELETE CASCADE,
  executed_at timestamptz NOT NULL DEFAULT now(),
  status text CHECK (status IN ('success','error')),
  details text,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.schedule_executions TO authenticated;
GRANT ALL ON public.schedule_executions TO service_role;
ALTER TABLE public.schedule_executions ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_all ON public.schedule_executions FOR ALL TO authenticated
  USING (company_id = public.get_company_id(auth.uid()))
  WITH CHECK (company_id = public.get_company_id(auth.uid()));

-- ============ ACTIVITY LOGS ============
CREATE TABLE public.activity_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  user_id uuid REFERENCES public.users(id) ON DELETE SET NULL,
  action text NOT NULL,
  entity_type text,
  entity_id uuid,
  details jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.activity_logs TO authenticated;
GRANT ALL ON public.activity_logs TO service_role;
ALTER TABLE public.activity_logs ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_all ON public.activity_logs FOR ALL TO authenticated
  USING (company_id = public.get_company_id(auth.uid()))
  WITH CHECK (company_id = public.get_company_id(auth.uid()));

-- ============ PHASE 2: QUEUES ============
CREATE TABLE public.queues (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  name text NOT NULL,
  color text NOT NULL DEFAULT '#3b82f6',
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.queues TO authenticated;
GRANT ALL ON public.queues TO service_role;
ALTER TABLE public.queues ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_all ON public.queues FOR ALL TO authenticated
  USING (company_id = public.get_company_id(auth.uid()))
  WITH CHECK (company_id = public.get_company_id(auth.uid()));

CREATE TABLE public.conversations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  contact_id uuid NOT NULL REFERENCES public.contacts(id) ON DELETE CASCADE,
  instance_id uuid REFERENCES public.instances(id) ON DELETE SET NULL,
  last_message text,
  last_message_at timestamptz,
  unread_count integer NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','waiting','resolved')),
  assigned_user_id uuid REFERENCES public.users(id) ON DELETE SET NULL,
  queue_id uuid REFERENCES public.queues(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.conversations TO authenticated;
GRANT ALL ON public.conversations TO service_role;
ALTER TABLE public.conversations ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_all ON public.conversations FOR ALL TO authenticated
  USING (company_id = public.get_company_id(auth.uid()))
  WITH CHECK (company_id = public.get_company_id(auth.uid()));
CREATE TRIGGER trg_conv_updated BEFORE UPDATE ON public.conversations FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE public.messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  conversation_id uuid NOT NULL REFERENCES public.conversations(id) ON DELETE CASCADE,
  from_me boolean NOT NULL,
  message_type text NOT NULL DEFAULT 'text' CHECK (message_type IN ('text','image','audio','document','video','sticker','location')),
  content text,
  media_url text,
  media_mime_type text,
  file_name text,
  caption text,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','sent','delivered','read','error')),
  remote_message_id text,
  "timestamp" timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.messages TO authenticated;
GRANT ALL ON public.messages TO service_role;
ALTER TABLE public.messages ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_all ON public.messages FOR ALL TO authenticated
  USING (company_id = public.get_company_id(auth.uid()))
  WITH CHECK (company_id = public.get_company_id(auth.uid()));

CREATE TABLE public.queue_users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  queue_id uuid NOT NULL REFERENCES public.queues(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (queue_id, user_id)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.queue_users TO authenticated;
GRANT ALL ON public.queue_users TO service_role;
ALTER TABLE public.queue_users ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_all ON public.queue_users FOR ALL TO authenticated
  USING (company_id = public.get_company_id(auth.uid()))
  WITH CHECK (company_id = public.get_company_id(auth.uid()));

CREATE TABLE public.internal_notes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  conversation_id uuid NOT NULL REFERENCES public.conversations(id) ON DELETE CASCADE,
  user_id uuid REFERENCES public.users(id) ON DELETE SET NULL,
  content text NOT NULL,
  mentioned_user_id uuid REFERENCES public.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.internal_notes TO authenticated;
GRANT ALL ON public.internal_notes TO service_role;
ALTER TABLE public.internal_notes ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_all ON public.internal_notes FOR ALL TO authenticated
  USING (company_id = public.get_company_id(auth.uid()))
  WITH CHECK (company_id = public.get_company_id(auth.uid()));

CREATE TABLE public.pipeline_stages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  name text NOT NULL,
  color text NOT NULL DEFAULT '#3b82f6',
  position integer NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.pipeline_stages TO authenticated;
GRANT ALL ON public.pipeline_stages TO service_role;
ALTER TABLE public.pipeline_stages ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_all ON public.pipeline_stages FOR ALL TO authenticated
  USING (company_id = public.get_company_id(auth.uid()))
  WITH CHECK (company_id = public.get_company_id(auth.uid()));

CREATE TABLE public.deals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  contact_id uuid NOT NULL REFERENCES public.contacts(id) ON DELETE CASCADE,
  conversation_id uuid REFERENCES public.conversations(id) ON DELETE SET NULL,
  pipeline_stage_id uuid REFERENCES public.pipeline_stages(id) ON DELETE SET NULL,
  title text NOT NULL,
  value numeric NOT NULL DEFAULT 0,
  assigned_user_id uuid REFERENCES public.users(id) ON DELETE SET NULL,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.deals TO authenticated;
GRANT ALL ON public.deals TO service_role;
ALTER TABLE public.deals ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_all ON public.deals FOR ALL TO authenticated
  USING (company_id = public.get_company_id(auth.uid()))
  WITH CHECK (company_id = public.get_company_id(auth.uid()));
CREATE TRIGGER trg_deals_updated BEFORE UPDATE ON public.deals FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE public.deal_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  deal_id uuid NOT NULL REFERENCES public.deals(id) ON DELETE CASCADE,
  from_stage_id uuid REFERENCES public.pipeline_stages(id) ON DELETE SET NULL,
  to_stage_id uuid REFERENCES public.pipeline_stages(id) ON DELETE SET NULL,
  moved_by_user_id uuid REFERENCES public.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.deal_history TO authenticated;
GRANT ALL ON public.deal_history TO service_role;
ALTER TABLE public.deal_history ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_all ON public.deal_history FOR ALL TO authenticated
  USING (company_id = public.get_company_id(auth.uid()))
  WITH CHECK (company_id = public.get_company_id(auth.uid()));

-- ============ PHASE 3 ============
CREATE TABLE public.chatbot_flows (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  instance_id uuid REFERENCES public.instances(id) ON DELETE SET NULL,
  name text NOT NULL,
  description text,
  status text NOT NULL DEFAULT 'inactive' CHECK (status IN ('active','inactive')),
  trigger_type text CHECK (trigger_type IN ('any_message','keyword','new_contact','out_of_hours')),
  trigger_value text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.chatbot_flows TO authenticated;
GRANT ALL ON public.chatbot_flows TO service_role;
ALTER TABLE public.chatbot_flows ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_all ON public.chatbot_flows FOR ALL TO authenticated
  USING (company_id = public.get_company_id(auth.uid()))
  WITH CHECK (company_id = public.get_company_id(auth.uid()));
CREATE TRIGGER trg_flows_updated BEFORE UPDATE ON public.chatbot_flows FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE public.chatbot_blocks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  flow_id uuid NOT NULL REFERENCES public.chatbot_flows(id) ON DELETE CASCADE,
  type text NOT NULL CHECK (type IN ('message','media','menu','question','condition','delay','add_tag','remove_tag','transfer_queue','transfer_operator','move_funnel','ai_response','end')),
  config jsonb,
  position_x numeric NOT NULL DEFAULT 0,
  position_y numeric NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.chatbot_blocks TO authenticated;
GRANT ALL ON public.chatbot_blocks TO service_role;
ALTER TABLE public.chatbot_blocks ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_all ON public.chatbot_blocks FOR ALL TO authenticated
  USING (company_id = public.get_company_id(auth.uid()))
  WITH CHECK (company_id = public.get_company_id(auth.uid()));

CREATE TABLE public.chatbot_connections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  flow_id uuid NOT NULL REFERENCES public.chatbot_flows(id) ON DELETE CASCADE,
  from_block_id uuid NOT NULL REFERENCES public.chatbot_blocks(id) ON DELETE CASCADE,
  to_block_id uuid NOT NULL REFERENCES public.chatbot_blocks(id) ON DELETE CASCADE,
  condition_value text,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.chatbot_connections TO authenticated;
GRANT ALL ON public.chatbot_connections TO service_role;
ALTER TABLE public.chatbot_connections ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_all ON public.chatbot_connections FOR ALL TO authenticated
  USING (company_id = public.get_company_id(auth.uid()))
  WITH CHECK (company_id = public.get_company_id(auth.uid()));

CREATE TABLE public.chatbot_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  contact_id uuid NOT NULL REFERENCES public.contacts(id) ON DELETE CASCADE,
  flow_id uuid NOT NULL REFERENCES public.chatbot_flows(id) ON DELETE CASCADE,
  current_block_id uuid REFERENCES public.chatbot_blocks(id) ON DELETE SET NULL,
  variables jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','completed','transferred')),
  started_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.chatbot_sessions TO authenticated;
GRANT ALL ON public.chatbot_sessions TO service_role;
ALTER TABLE public.chatbot_sessions ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_all ON public.chatbot_sessions FOR ALL TO authenticated
  USING (company_id = public.get_company_id(auth.uid()))
  WITH CHECK (company_id = public.get_company_id(auth.uid()));
CREATE TRIGGER trg_cbsessions_updated BEFORE UPDATE ON public.chatbot_sessions FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE public.keyword_responses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  instance_id uuid REFERENCES public.instances(id) ON DELETE SET NULL,
  keyword text NOT NULL,
  match_type text NOT NULL DEFAULT 'contains' CHECK (match_type IN ('exact','contains')),
  response_text text,
  response_media_url text,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.keyword_responses TO authenticated;
GRANT ALL ON public.keyword_responses TO service_role;
ALTER TABLE public.keyword_responses ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_all ON public.keyword_responses FOR ALL TO authenticated
  USING (company_id = public.get_company_id(auth.uid()))
  WITH CHECK (company_id = public.get_company_id(auth.uid()));

CREATE TABLE public.automations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  name text NOT NULL,
  event_type text NOT NULL CHECK (event_type IN ('new_contact','tag_added','deal_moved','keyword_received','contact_inactive')),
  conditions jsonb,
  actions jsonb,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.automations TO authenticated;
GRANT ALL ON public.automations TO service_role;
ALTER TABLE public.automations ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_all ON public.automations FOR ALL TO authenticated
  USING (company_id = public.get_company_id(auth.uid()))
  WITH CHECK (company_id = public.get_company_id(auth.uid()));

CREATE TABLE public.automation_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  automation_id uuid NOT NULL REFERENCES public.automations(id) ON DELETE CASCADE,
  contact_id uuid REFERENCES public.contacts(id) ON DELETE SET NULL,
  executed_at timestamptz NOT NULL DEFAULT now(),
  result text CHECK (result IN ('success','error')),
  details text,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.automation_logs TO authenticated;
GRANT ALL ON public.automation_logs TO service_role;
ALTER TABLE public.automation_logs ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_all ON public.automation_logs FOR ALL TO authenticated
  USING (company_id = public.get_company_id(auth.uid()))
  WITH CHECK (company_id = public.get_company_id(auth.uid()));

CREATE TABLE public.ai_config (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL UNIQUE REFERENCES public.companies(id) ON DELETE CASCADE,
  openai_api_key text,
  default_model text NOT NULL DEFAULT 'gpt-4o-mini',
  temperature numeric NOT NULL DEFAULT 0.7,
  max_tokens integer NOT NULL DEFAULT 500,
  system_prompt text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.ai_config TO authenticated;
GRANT ALL ON public.ai_config TO service_role;
ALTER TABLE public.ai_config ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_all ON public.ai_config FOR ALL TO authenticated
  USING (company_id = public.get_company_id(auth.uid()))
  WITH CHECK (company_id = public.get_company_id(auth.uid()));
CREATE TRIGGER trg_aiconfig_updated BEFORE UPDATE ON public.ai_config FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE public.ai_knowledge_docs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  name text NOT NULL,
  file_url text,
  content_text text,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.ai_knowledge_docs TO authenticated;
GRANT ALL ON public.ai_knowledge_docs TO service_role;
ALTER TABLE public.ai_knowledge_docs ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_all ON public.ai_knowledge_docs FOR ALL TO authenticated
  USING (company_id = public.get_company_id(auth.uid()))
  WITH CHECK (company_id = public.get_company_id(auth.uid()));
