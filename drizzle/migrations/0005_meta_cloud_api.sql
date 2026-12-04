-- Suporte à API oficial da Meta (WhatsApp Cloud API) por instância. Só aditiva.

-- Instâncias: provedor + identificadores da Meta. O token fica sem GRANT (como evolution_apikey).
ALTER TABLE public.instances
  ADD COLUMN IF NOT EXISTS provider text NOT NULL DEFAULT 'evolution',
  ADD COLUMN IF NOT EXISTS meta_phone_number_id text,
  ADD COLUMN IF NOT EXISTS meta_waba_id text,
  ADD COLUMN IF NOT EXISTS meta_display_phone text,
  ADD COLUMN IF NOT EXISTS meta_access_token text;
DO $$ BEGIN
  ALTER TABLE public.instances ADD CONSTRAINT instances_provider_check CHECK (provider IN ('evolution','meta'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
CREATE UNIQUE INDEX IF NOT EXISTS instances_meta_phone_number_id_key
  ON public.instances (meta_phone_number_id) WHERE meta_phone_number_id IS NOT NULL;

GRANT SELECT (provider, meta_phone_number_id, meta_waba_id, meta_display_phone) ON public.instances TO authenticated;
GRANT INSERT (provider, meta_phone_number_id, meta_waba_id, meta_display_phone) ON public.instances TO authenticated;
GRANT UPDATE (meta_waba_id, meta_display_phone) ON public.instances TO authenticated;

-- Configuração global do app da Meta (RLS existente: só super_admin)
ALTER TABLE public.platform_settings
  ADD COLUMN IF NOT EXISTS meta_app_secret text,
  ADD COLUMN IF NOT EXISTS meta_verify_token text,
  ADD COLUMN IF NOT EXISTS meta_graph_version text NOT NULL DEFAULT 'v21.0';

-- Templates aprovados sincronizados da Meta
ALTER TABLE public.templates
  ADD COLUMN IF NOT EXISTS source text NOT NULL DEFAULT 'local',
  ADD COLUMN IF NOT EXISTS meta_template_id text,
  ADD COLUMN IF NOT EXISTS meta_name text,
  ADD COLUMN IF NOT EXISTS meta_language text,
  ADD COLUMN IF NOT EXISTS meta_status text,
  ADD COLUMN IF NOT EXISTS meta_category text,
  ADD COLUMN IF NOT EXISTS meta_waba_id text,
  ADD COLUMN IF NOT EXISTS meta_components jsonb,
  ADD COLUMN IF NOT EXISTS meta_variables jsonb NOT NULL DEFAULT '[]'::jsonb;
DO $$ BEGIN
  ALTER TABLE public.templates ADD CONSTRAINT templates_source_check CHECK (source IN ('local','meta'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
CREATE UNIQUE INDEX IF NOT EXISTS templates_company_meta_template_key
  ON public.templates (company_id, meta_template_id) WHERE meta_template_id IS NOT NULL;

-- Janela de 24h da Meta: última mensagem recebida do cliente
ALTER TABLE public.conversations ADD COLUMN IF NOT EXISTS last_inbound_at timestamptz;
UPDATE public.conversations c SET last_inbound_at = m.ts
  FROM (SELECT conversation_id, max(COALESCE("timestamp", created_at)) ts FROM public.messages
         WHERE NOT from_me GROUP BY conversation_id) m
 WHERE m.conversation_id = c.id AND c.last_inbound_at IS NULL;

-- Novos tipos de mensagem (template, reação, interativo, desconhecido)
ALTER TABLE public.messages DROP CONSTRAINT IF EXISTS messages_message_type_check;
ALTER TABLE public.messages ADD CONSTRAINT messages_message_type_check CHECK (message_type IN
  ('text','image','audio','document','video','sticker','location','template','reaction','interactive','unknown'));

-- Status de entrega/leitura das campanhas (webhook da Meta casa pelo id da mensagem)
ALTER TABLE public.campaign_recipients ADD COLUMN IF NOT EXISTS remote_message_id text;
CREATE INDEX IF NOT EXISTS campaign_recipients_remote_message_id_idx
  ON public.campaign_recipients (remote_message_id) WHERE remote_message_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS messages_remote_message_id_idx
  ON public.messages (remote_message_id) WHERE remote_message_id IS NOT NULL;
