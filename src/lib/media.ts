/** Lifetime of signed links for chat media. Must match SIGNED_URL_TTL in the evolution-webhook function. */
export const MEDIA_SIGNED_URL_TTL_SECONDS = 60 * 60 * 24 * 365 * 5;

export type ForwardableMessage = {
  message_type: string | null;
  content: string | null;
  caption: string | null;
  media_url: string | null;
  media_mime_type: string | null;
  file_name: string | null;
};

export type ForwardPlan =
  | { kind: "audio"; url: string }
  | {
      kind: "media";
      mediatype: "image" | "video" | "document";
      media: string;
      caption?: string;
      fileName?: string;
      mimetype?: string;
    }
  | { kind: "text"; text: string }
  | null;

const FORWARDABLE_MEDIA = ["image", "video", "audio", "document"];

/** Mídia que vai inteira (o arquivo, não só a legenda) ao encaminhar. */
export function isForwardableMedia(m: { message_type: string | null; media_url?: string | null }): boolean {
  return FORWARDABLE_MEDIA.includes(String(m.message_type)) && !!m.media_url;
}

/** Decides how a stored message is re-sent when forwarded. Media keeps its original stored link. */
export function planForward(m: ForwardableMessage): ForwardPlan {
  const type = String(m.message_type ?? "text");
  if (type === "audio" && m.media_url) return { kind: "audio", url: m.media_url };
  if ((type === "image" || type === "video" || type === "document") && m.media_url) {
    return {
      kind: "media",
      mediatype: type,
      media: m.media_url,
      ...(m.caption ? { caption: m.caption } : {}),
      ...(m.file_name ? { fileName: m.file_name } : {}),
      ...(m.media_mime_type ? { mimetype: m.media_mime_type } : {}),
    };
  }
  const text = String(m.content ?? m.caption ?? "").trim();
  return text ? { kind: "text", text } : null;
}
