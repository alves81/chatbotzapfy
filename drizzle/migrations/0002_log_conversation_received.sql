CREATE OR REPLACE FUNCTION app_private.log_conversation_received()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP = 'INSERT' OR (OLD.status = 'closed' AND NEW.status = 'pending') THEN
    INSERT INTO public.activity_logs(company_id, action, entity_type, entity_id, details)
    VALUES (NEW.company_id, 'conversation_received', 'conversation', NEW.id,
            jsonb_build_object('reopened', TG_OP = 'UPDATE', 'instance_id', NEW.instance_id));
  END IF;
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION app_private.log_conversation_received() FROM public, anon, authenticated;
CREATE TRIGGER trg_conversation_received AFTER INSERT OR UPDATE OF status ON public.conversations
FOR EACH ROW EXECUTE FUNCTION app_private.log_conversation_received();
INSERT INTO public.activity_logs(company_id, action, entity_type, entity_id, details, created_at)
SELECT c.company_id, 'conversation_received', 'conversation', c.id, jsonb_build_object('backfill', true, 'instance_id', c.instance_id), c.created_at
FROM public.conversations c
WHERE NOT EXISTS (SELECT 1 FROM public.activity_logs a WHERE a.entity_id = c.id AND a.action = 'conversation_received');