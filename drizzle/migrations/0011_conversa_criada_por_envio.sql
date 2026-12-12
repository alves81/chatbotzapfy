-- Conversa que nasce fechada foi criada por campanha/agendamento, não recebida: não gera "conversation_received"
-- (notificação e métrica). Quando o cliente responde, ela passa a pendente e o registro é feito normalmente.
CREATE OR REPLACE FUNCTION app_private.log_conversation_received()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF (TG_OP = 'INSERT' AND NEW.status IS DISTINCT FROM 'closed')
     OR (TG_OP = 'UPDATE' AND OLD.status = 'closed' AND NEW.status = 'pending') THEN
    INSERT INTO public.activity_logs(company_id, action, entity_type, entity_id, details)
    VALUES (NEW.company_id, 'conversation_received', 'conversation', NEW.id,
            jsonb_build_object('reopened', TG_OP = 'UPDATE', 'instance_id', NEW.instance_id));
  END IF;
  RETURN NEW;
END $$;
