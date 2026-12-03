ALTER TABLE public.messages ADD COLUMN IF NOT EXISTS transcript text;
CREATE EXTENSION IF NOT EXISTS pg_trgm WITH SCHEMA extensions;
CREATE INDEX IF NOT EXISTS messages_transcript_trgm_idx ON public.messages USING gin (transcript extensions.gin_trgm_ops) WHERE transcript IS NOT NULL;