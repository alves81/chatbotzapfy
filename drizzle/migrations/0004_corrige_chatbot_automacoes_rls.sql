-- 0004 — Correções P1, P2, P3, P4 e P5 (docs/PROBLEMAS_E_PENDENCIAS.md), 04/12/2026.
-- Só amplia regras ou adiciona colunas; nenhum dado é apagado. Idempotente.

-- P1: tipos de bloco que o editor e o runtime do chatbot usam (start, send_text, transfer).
--     Os valores antigos continuam aceitos.
ALTER TABLE public.chatbot_blocks DROP CONSTRAINT IF EXISTS chatbot_blocks_type_check;
ALTER TABLE public.chatbot_blocks ADD CONSTRAINT chatbot_blocks_type_check CHECK (type = ANY (ARRAY[
  'start','send_text','question','condition','delay','transfer','end',
  'message','media','menu','add_tag','remove_tag','transfer_queue','transfer_operator','move_funnel','ai_response'
]));

-- P2: modos de comparação oferecidos na tela Automações.
ALTER TABLE public.keyword_responses DROP CONSTRAINT IF EXISTS keyword_responses_match_type_check;
ALTER TABLE public.keyword_responses ADD CONSTRAINT keyword_responses_match_type_check
  CHECK (match_type = ANY (ARRAY['exact','contains','starts_with','regex']));

-- P3: o log das respostas automáticas referencia keyword_responses (não automations).
ALTER TABLE public.automation_logs ALTER COLUMN automation_id DROP NOT NULL;
ALTER TABLE public.automation_logs
  ADD COLUMN IF NOT EXISTS keyword_response_id uuid REFERENCES public.keyword_responses(id) ON DELETE CASCADE;
CREATE INDEX IF NOT EXISTS automation_logs_keyword_response_idx ON public.automation_logs (keyword_response_id);
DO $$ BEGIN
  ALTER TABLE public.automation_logs ADD CONSTRAINT automation_logs_origem_check
    CHECK (automation_id IS NOT NULL OR keyword_response_id IS NOT NULL);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- P5: buckets privados usados pelo app (antes só existiam se criados à mão).
INSERT INTO storage.buckets (id, name, public) VALUES
  ('media','media',false), ('logos','logos',false), ('knowledge','knowledge',false), ('imports','imports',false)
ON CONFLICT (id) DO NOTHING;

-- P4: escrita restrita por papel (a leitura continua liberada para a empresa toda,
--     porque o atendimento lê filas, modelos etc.). Igual aos papéis do menu.
DO $$
DECLARE
  t text;
  roles text;
  spec text[][] := ARRAY[
    ARRAY['templates',           'super_admin,admin,supervisor'],
    ARRAY['campaigns',           'super_admin,admin,supervisor'],
    ARRAY['campaign_recipients', 'super_admin,admin,supervisor'],
    ARRAY['chatbot_flows',       'super_admin,admin,supervisor'],
    ARRAY['chatbot_blocks',      'super_admin,admin,supervisor'],
    ARRAY['chatbot_connections', 'super_admin,admin,supervisor'],
    ARRAY['chatbot_sessions',    'super_admin,admin,supervisor'],
    ARRAY['keyword_responses',   'super_admin,admin,supervisor'],
    ARRAY['ai_config',           'super_admin,admin,supervisor'],
    ARRAY['queues',              'super_admin,admin'],
    ARRAY['queue_users',         'super_admin,admin']
  ];
  i int;
  cond text;
BEGIN
  FOR i IN 1 .. array_length(spec, 1) LOOP
    t := spec[i][1];
    roles := spec[i][2];
    cond := format('company_id = app_private.get_company_id(auth.uid()) AND app_private.has_any_role(auth.uid(), %L::text[])',
                   '{' || roles || '}');
    EXECUTE format('DROP POLICY IF EXISTS tenant_all ON public.%I', t);
    EXECUTE format('DROP POLICY IF EXISTS tenant_select ON public.%I', t);
    EXECUTE format('DROP POLICY IF EXISTS tenant_insert_by_role ON public.%I', t);
    EXECUTE format('DROP POLICY IF EXISTS tenant_update_by_role ON public.%I', t);
    EXECUTE format('DROP POLICY IF EXISTS tenant_delete_by_role ON public.%I', t);
    EXECUTE format('CREATE POLICY tenant_select ON public.%I FOR SELECT TO authenticated USING (company_id = app_private.get_company_id(auth.uid()))', t);
    EXECUTE format('CREATE POLICY tenant_insert_by_role ON public.%I FOR INSERT TO authenticated WITH CHECK (%s)', t, cond);
    EXECUTE format('CREATE POLICY tenant_update_by_role ON public.%I FOR UPDATE TO authenticated USING (%s) WITH CHECK (%s)', t, cond, cond);
    EXECUTE format('CREATE POLICY tenant_delete_by_role ON public.%I FOR DELETE TO authenticated USING (%s)', t, cond);
  END LOOP;
END $$;
