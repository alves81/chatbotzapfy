
CREATE TABLE public.webhook_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid REFERENCES public.companies(id) ON DELETE CASCADE,
  instance_id uuid REFERENCES public.instances(id) ON DELETE CASCADE,
  instance_name text,
  event_type text NOT NULL,
  success boolean NOT NULL DEFAULT true,
  error_message text,
  payload jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT ON public.webhook_events TO authenticated;
GRANT ALL ON public.webhook_events TO service_role;

ALTER TABLE public.webhook_events ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users read own company webhook events"
ON public.webhook_events FOR SELECT TO authenticated
USING (
  company_id = public.get_company_id(auth.uid())
  OR public.has_role(auth.uid(), 'super_admin')
);

CREATE INDEX webhook_events_company_created_idx ON public.webhook_events (company_id, created_at DESC);
CREATE INDEX webhook_events_instance_created_idx ON public.webhook_events (instance_id, created_at DESC);

ALTER TABLE public.instances ADD COLUMN IF NOT EXISTS webhook_url text;
ALTER TABLE public.instances ADD COLUMN IF NOT EXISTS webhook_last_event_at timestamptz;
