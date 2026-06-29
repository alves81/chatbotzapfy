ALTER TABLE public.campaigns
  ADD COLUMN IF NOT EXISTS description text,
  ADD COLUMN IF NOT EXISTS message text,
  ADD COLUMN IF NOT EXISTS started_at timestamptz,
  ADD COLUMN IF NOT EXISTS completed_at timestamptz;

ALTER TABLE public.campaign_recipients
  ADD COLUMN IF NOT EXISTS schedule_id uuid REFERENCES public.schedules(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_campaign_recipients_schedule ON public.campaign_recipients(schedule_id);
CREATE INDEX IF NOT EXISTS idx_schedules_campaign ON public.schedules(campaign_id);
CREATE INDEX IF NOT EXISTS idx_schedules_due ON public.schedules(status, next_run_at);