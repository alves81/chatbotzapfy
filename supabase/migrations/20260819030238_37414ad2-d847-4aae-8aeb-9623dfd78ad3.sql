-- Merge duplicate conversations (same company+instance+contact) into the oldest one
WITH ranked AS (
  SELECT id, company_id, instance_id, contact_id,
         first_value(id) OVER (PARTITION BY company_id, instance_id, contact_id ORDER BY created_at, id) AS keep_id
  FROM public.conversations
), dupes AS (
  SELECT id, keep_id FROM ranked WHERE id <> keep_id
)
, m AS (
  UPDATE public.messages msg SET conversation_id = d.keep_id FROM dupes d WHERE msg.conversation_id = d.id RETURNING 1
)
, n AS (
  UPDATE public.internal_notes t SET conversation_id = d.keep_id FROM dupes d WHERE t.conversation_id = d.id RETURNING 1
)
, dl AS (
  UPDATE public.deals t SET conversation_id = d.keep_id FROM dupes d WHERE t.conversation_id = d.id RETURNING 1
)
SELECT count(*) FROM dupes;

DELETE FROM public.conversations c
USING (
  SELECT id, first_value(id) OVER (PARTITION BY company_id, instance_id, contact_id ORDER BY created_at, id) AS keep_id
  FROM public.conversations
) r
WHERE c.id = r.id AND r.id <> r.keep_id;

-- Refresh last message info on surviving conversations
UPDATE public.conversations c
SET last_message = sub.content, last_message_at = sub.ts
FROM (
  SELECT DISTINCT ON (conversation_id) conversation_id,
         left(coalesce(content, caption, ''), 200) AS content,
         coalesce(timestamp, created_at) AS ts
  FROM public.messages
  ORDER BY conversation_id, coalesce(timestamp, created_at) DESC
) sub
WHERE c.id = sub.conversation_id;

-- Prevent future duplicates
CREATE UNIQUE INDEX IF NOT EXISTS conversations_unique_contact_instance
  ON public.conversations (company_id, instance_id, contact_id);