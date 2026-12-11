-- P14: resposta citada. Mensagem que responde a outra (enviada pelo Zapin ou recebida com citação). Só aditiva.
ALTER TABLE public.messages
  ADD COLUMN IF NOT EXISTS reply_to_message_id uuid REFERENCES public.messages(id) ON DELETE SET NULL;
