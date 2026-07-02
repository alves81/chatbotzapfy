ALTER TABLE public.ai_config
  ADD COLUMN IF NOT EXISTS enabled boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS agent_name text NOT NULL DEFAULT 'Assistente IA',
  ADD COLUMN IF NOT EXISTS history_limit integer NOT NULL DEFAULT 10;