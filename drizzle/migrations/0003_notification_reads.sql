CREATE TABLE public.notification_reads (
  user_id uuid NOT NULL,
  log_id uuid NOT NULL,
  read_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, log_id)
);
GRANT SELECT, INSERT, DELETE ON public.notification_reads TO authenticated;
GRANT ALL ON public.notification_reads TO service_role;
ALTER TABLE public.notification_reads ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own reads select" ON public.notification_reads FOR SELECT TO authenticated USING ((select auth.uid()) = user_id);
CREATE POLICY "own reads insert" ON public.notification_reads FOR INSERT TO authenticated WITH CHECK ((select auth.uid()) = user_id);
CREATE POLICY "own reads delete" ON public.notification_reads FOR DELETE TO authenticated USING ((select auth.uid()) = user_id);
CREATE INDEX activity_logs_company_action_created_idx ON public.activity_logs (company_id, action, created_at DESC);