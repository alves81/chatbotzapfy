export type QuotableMessage = {
  message_type: string | null;
  content?: string | null;
  caption?: string | null;
  file_name?: string | null;
  media_mime_type?: string | null;
};

/**
 * Conteúdo da mensagem citada no formato da Evolution (Baileys). Com o tipo certo, o cliente vê
 * "Foto", "Áudio" etc. na citação, e não um texto como "[audio]".
 */
export function quotedContent(m: QuotableMessage): Record<string, unknown> {
  const text = String(m.content ?? m.caption ?? "").slice(0, 500);
  const caption = text ? { caption: text } : {};
  const mimetype = m.media_mime_type ? { mimetype: m.media_mime_type } : {};
  switch (m.message_type) {
    case "image":
      return { imageMessage: { ...mimetype, ...caption } };
    case "video":
      return { videoMessage: { ...mimetype, ...caption } };
    case "audio":
      return { audioMessage: { ...mimetype, ptt: true } };
    case "document": {
      const fileName = m.file_name || "Documento";
      return { documentMessage: { ...mimetype, ...caption, fileName, title: fileName } };
    }
    case "sticker":
      return { stickerMessage: { ...mimetype } };
    case "location":
      return { locationMessage: text ? { name: text } : {} };
    default:
      return { conversation: text || "Mensagem" };
  }
}
