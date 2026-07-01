ALTER TABLE public.chatbot_flows DROP CONSTRAINT IF EXISTS chatbot_flows_status_check;
ALTER TABLE public.chatbot_flows ADD CONSTRAINT chatbot_flows_status_check CHECK (status = ANY (ARRAY['draft','active','paused','inactive']));
ALTER TABLE public.chatbot_flows DROP CONSTRAINT IF EXISTS chatbot_flows_trigger_type_check;
ALTER TABLE public.chatbot_flows ADD CONSTRAINT chatbot_flows_trigger_type_check CHECK (trigger_type = ANY (ARRAY['any_message','keyword','new_contact','first_message','out_of_hours']));