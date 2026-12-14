-- A mesma mensagem do WhatsApp entra uma única vez em cada conversa. Em conversas diferentes pode repetir:
-- mensagem de grupo em que dois números da empresa participam.
CREATE UNIQUE INDEX IF NOT EXISTS messages_conversation_remote_uidx
  ON public.messages (conversation_id, remote_message_id) WHERE remote_message_id IS NOT NULL;

-- Juntar conversas: passa as mensagens de p_from para p_keep. A que já existe em p_keep não é movida (seria repetida):
-- as respostas a ela passam a apontar para a cópia mantida. Roda com as permissões de quem chama (RLS).
CREATE OR REPLACE FUNCTION public.move_conversation_messages(p_keep uuid, p_from uuid)
RETURNS integer LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE moved integer;
BEGIN
  IF p_keep = p_from THEN RETURN 0; END IF;

  UPDATE public.messages r SET reply_to_message_id = k.id
    FROM public.messages d
    JOIN public.messages k ON k.conversation_id = p_keep AND k.remote_message_id = d.remote_message_id
   WHERE d.conversation_id = p_from AND r.reply_to_message_id = d.id;

  DELETE FROM public.messages d USING public.messages k
   WHERE d.conversation_id = p_from AND k.conversation_id = p_keep AND k.remote_message_id = d.remote_message_id;

  UPDATE public.messages SET conversation_id = p_keep WHERE conversation_id = p_from;
  GET DIAGNOSTICS moved = ROW_COUNT;
  RETURN moved;
END $$;

REVOKE ALL ON FUNCTION public.move_conversation_messages(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.move_conversation_messages(uuid, uuid) TO authenticated, service_role;
