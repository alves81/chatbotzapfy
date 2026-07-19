
ALTER TABLE public.conversations DROP CONSTRAINT IF EXISTS conversations_status_check;
UPDATE public.conversations SET status='closed';
ALTER TABLE public.conversations ADD CONSTRAINT conversations_status_check CHECK (status = ANY (ARRAY['pending'::text,'open'::text,'closed'::text]));
ALTER TABLE public.conversations ALTER COLUMN status SET DEFAULT 'pending';
