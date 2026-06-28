ALTER TABLE public.messages DROP CONSTRAINT IF EXISTS messages_status_check;
ALTER TABLE public.messages
  ADD CONSTRAINT messages_status_check
  CHECK (status IN ('pending','sent','delivered','read','error','received'));

WITH inbound_events AS (
  SELECT
    we.id,
    i.company_id,
    i.id AS instance_id,
    regexp_replace(split_part(split_part(we.payload #>> '{data,key,remoteJid}', '@', 1), ':', 1), '\D', '', 'g') AS phone,
    NULLIF(we.payload #>> '{data,pushName}', '') AS push_name,
    we.payload #>> '{data,key,id}' AS remote_message_id,
    COALESCE(NULLIF(we.payload #>> '{data,messageTimestamp}', '')::bigint, extract(epoch from we.created_at)::bigint) AS ts_epoch,
    CASE
      WHEN we.payload #> '{data,message,conversation}' IS NOT NULL THEN 'text'
      WHEN we.payload #> '{data,message,extendedTextMessage,text}' IS NOT NULL THEN 'text'
      WHEN we.payload #> '{data,message,imageMessage}' IS NOT NULL THEN 'image'
      WHEN we.payload #> '{data,message,videoMessage}' IS NOT NULL THEN 'video'
      WHEN we.payload #> '{data,message,audioMessage}' IS NOT NULL THEN 'audio'
      WHEN we.payload #> '{data,message,documentMessage}' IS NOT NULL THEN 'document'
      WHEN we.payload #> '{data,message,stickerMessage}' IS NOT NULL THEN 'sticker'
      WHEN we.payload #> '{data,message,locationMessage}' IS NOT NULL THEN 'location'
      ELSE 'text'
    END AS message_type,
    COALESCE(
      we.payload #>> '{data,message,conversation}',
      we.payload #>> '{data,message,extendedTextMessage,text}',
      we.payload #>> '{data,message,locationMessage,name}'
    ) AS content,
    COALESCE(
      we.payload #>> '{data,message,imageMessage,url}',
      we.payload #>> '{data,message,videoMessage,url}',
      we.payload #>> '{data,message,audioMessage,url}',
      we.payload #>> '{data,message,documentMessage,url}',
      we.payload #>> '{data,message,stickerMessage,url}'
    ) AS media_url,
    COALESCE(
      we.payload #>> '{data,message,imageMessage,mimetype}',
      we.payload #>> '{data,message,videoMessage,mimetype}',
      we.payload #>> '{data,message,audioMessage,mimetype}',
      we.payload #>> '{data,message,documentMessage,mimetype}',
      we.payload #>> '{data,message,stickerMessage,mimetype}'
    ) AS media_mime_type,
    we.payload #>> '{data,message,documentMessage,fileName}' AS file_name,
    COALESCE(
      we.payload #>> '{data,message,imageMessage,caption}',
      we.payload #>> '{data,message,videoMessage,caption}',
      we.payload #>> '{data,message,documentMessage,caption}'
    ) AS caption
  FROM public.webhook_events we
  JOIN public.instances i ON i.instance_name = (we.payload ->> 'instance')
  WHERE we.event_type = 'MESSAGES_UPSERT'
    AND we.payload #>> '{data,key,fromMe}' = 'false'
    AND COALESCE(we.payload #>> '{data,key,remoteJid}', '') NOT LIKE '%@g.us'
    AND COALESCE(we.payload #>> '{data,key,remoteJid}', '') <> 'status@broadcast'
    AND we.payload #>> '{data,key,id}' IS NOT NULL
), ensured_contacts AS (
  INSERT INTO public.contacts (company_id, phone, name)
  SELECT DISTINCT company_id, phone, COALESCE(push_name, phone)
  FROM inbound_events
  WHERE phone <> ''
  ON CONFLICT (company_id, phone) DO UPDATE
    SET name = COALESCE(NULLIF(public.contacts.name, ''), EXCLUDED.name)
  RETURNING id, company_id, phone
), resolved_contacts AS (
  SELECT c.id AS contact_id, c.company_id, c.phone
  FROM public.contacts c
  JOIN (SELECT DISTINCT company_id, phone FROM inbound_events WHERE phone <> '') e
    ON e.company_id = c.company_id AND e.phone = c.phone
), ensured_conversations AS (
  INSERT INTO public.conversations (company_id, instance_id, contact_id, status, unread_count)
  SELECT DISTINCT e.company_id, e.instance_id, rc.contact_id, 'open', 0
  FROM inbound_events e
  JOIN resolved_contacts rc ON rc.company_id = e.company_id AND rc.phone = e.phone
  WHERE NOT EXISTS (
    SELECT 1 FROM public.conversations c
    WHERE c.company_id = e.company_id
      AND c.instance_id = e.instance_id
      AND c.contact_id = rc.contact_id
  )
  RETURNING id, company_id, instance_id, contact_id
), resolved_conversations AS (
  SELECT c.id AS conversation_id, c.company_id, c.instance_id, c.contact_id, rc.phone
  FROM public.conversations c
  JOIN resolved_contacts rc ON rc.contact_id = c.contact_id AND rc.company_id = c.company_id
), inserted_messages AS (
  INSERT INTO public.messages (
    company_id,
    conversation_id,
    from_me,
    message_type,
    content,
    media_url,
    media_mime_type,
    file_name,
    caption,
    status,
    remote_message_id,
    "timestamp"
  )
  SELECT
    e.company_id,
    rc.conversation_id,
    false,
    e.message_type,
    e.content,
    e.media_url,
    e.media_mime_type,
    e.file_name,
    e.caption,
    'received',
    e.remote_message_id,
    to_timestamp(e.ts_epoch)
  FROM inbound_events e
  JOIN resolved_conversations rc
    ON rc.company_id = e.company_id
   AND rc.instance_id = e.instance_id
   AND rc.phone = e.phone
  WHERE NOT EXISTS (
    SELECT 1 FROM public.messages m
    WHERE m.conversation_id = rc.conversation_id
      AND m.remote_message_id = e.remote_message_id
  )
  RETURNING conversation_id, COALESCE(content, caption, '[' || message_type || ']') AS preview, "timestamp"
), latest_inserted AS (
  SELECT DISTINCT ON (conversation_id)
    conversation_id,
    preview,
    "timestamp"
  FROM inserted_messages
  ORDER BY conversation_id, "timestamp" DESC
), inserted_counts AS (
  SELECT conversation_id, count(*)::integer AS added
  FROM inserted_messages
  GROUP BY conversation_id
)
UPDATE public.conversations c
SET
  last_message = left(li.preview, 200),
  last_message_at = li."timestamp",
  unread_count = c.unread_count + ic.added
FROM latest_inserted li
JOIN inserted_counts ic ON ic.conversation_id = li.conversation_id
WHERE c.id = li.conversation_id;