-- Reserva de agendamento (evita enviar duas vezes quando duas rodadas do cron se sobrepõem) e índices das consultas mais usadas. Só aditiva.
ALTER TABLE public.schedules
  ADD COLUMN IF NOT EXISTS locked_until timestamptz;

-- Atendimento: abrir conversa, listar por status, notas
CREATE INDEX IF NOT EXISTS messages_conversation_timestamp_idx ON public.messages (conversation_id, "timestamp" DESC);
CREATE INDEX IF NOT EXISTS messages_company_timestamp_idx ON public.messages (company_id, "timestamp" DESC);
CREATE INDEX IF NOT EXISTS messages_reply_to_idx ON public.messages (reply_to_message_id) WHERE reply_to_message_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS conversations_company_status_last_idx ON public.conversations (company_id, status, last_message_at DESC NULLS LAST);
CREATE INDEX IF NOT EXISTS conversations_contact_idx ON public.conversations (contact_id);
CREATE INDEX IF NOT EXISTS internal_notes_conversation_idx ON public.internal_notes (conversation_id);

-- Chatbot: consultado a cada mensagem recebida
CREATE INDEX IF NOT EXISTS chatbot_blocks_flow_idx ON public.chatbot_blocks (flow_id);
CREATE INDEX IF NOT EXISTS chatbot_connections_from_block_idx ON public.chatbot_connections (from_block_id);
CREATE INDEX IF NOT EXISTS chatbot_connections_flow_idx ON public.chatbot_connections (flow_id);
CREATE INDEX IF NOT EXISTS chatbot_sessions_contact_status_idx ON public.chatbot_sessions (contact_id, status);
CREATE INDEX IF NOT EXISTS chatbot_sessions_flow_idx ON public.chatbot_sessions (flow_id);

NOTIFY pgrst, 'reload schema';
