ALTER TABLE public.messages
  ADD COLUMN IF NOT EXISTS participant_jid text,
  ADD COLUMN IF NOT EXISTS participant_name text;

CREATE INDEX IF NOT EXISTS messages_participant_jid_idx ON public.messages(participant_jid);