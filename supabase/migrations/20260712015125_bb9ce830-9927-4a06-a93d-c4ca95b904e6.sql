ALTER TABLE public.conversations
  ADD COLUMN IF NOT EXISTS is_group boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS remote_jid text;

CREATE INDEX IF NOT EXISTS conversations_is_group_idx ON public.conversations (company_id, is_group);