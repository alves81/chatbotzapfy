-- "Escolheu: …": nome da opção na ligação do chatbot e a opção escolhida gravada na mensagem do cliente. Só aditiva.
ALTER TABLE public.chatbot_connections
  ADD COLUMN IF NOT EXISTS option_label text;
ALTER TABLE public.messages
  ADD COLUMN IF NOT EXISTS bot_choice text;
