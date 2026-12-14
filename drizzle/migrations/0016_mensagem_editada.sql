-- Mensagem editada no WhatsApp: content/caption guardam o texto novo e original_text, o primeiro texto.
-- edited_at preenchido com original_text nulo = sabemos que foi editada, mas não foi possível ler o texto novo.
ALTER TABLE public.messages
  ADD COLUMN IF NOT EXISTS edited_at timestamptz,
  ADD COLUMN IF NOT EXISTS original_text text;
