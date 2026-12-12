// Interpretação do nó `message` da Evolution/Baileys. Funções puras (sem APIs do Deno), testadas no vitest.

export type ExtractedMessage = {
  message_type: string;
  content: string | null;
  media_mime_type: string | null;
  file_name: string | null;
  caption: string | null;
  remote_url: string | null;
  inline_b64: string | null;
};

/** Nós técnicos do WhatsApp: não são mensagem de ninguém e não devem aparecer no Atendimento. */
const TECHNICAL = new Set([
  "senderKeyDistributionMessage",
  "messageContextInfo",
  "protocolMessage",
  "secretEncryptedMessage",
  "encReactionMessage",
  "encCommentMessage",
  "pollUpdateMessage",
  "albumMessage", // só o cabeçalho do álbum; cada foto chega na sua própria mensagem
  "messageHistoryNotice",
  "messageHistoryBundle",
  "keepInChatMessage",
  "pinInChatMessage",
  "deviceSentMessage",
  "base64",
]);

/** Envelopes que guardam a mensagem de verdade em `.message`. */
const WRAPPERS = [
  "associatedChildMessage",
  "ephemeralMessage",
  "viewOnceMessage",
  "viewOnceMessageV2",
  "viewOnceMessageV2Extension",
  "documentWithCaptionMessage",
  "deviceSentMessage",
];

function unwrap(m: any): any {
  for (let depth = 0; depth < 4; depth++) {
    const key = WRAPPERS.find((k) => m?.[k]?.message);
    if (!key) return m;
    m = m[key].message;
  }
  return m;
}

const text = (message_type: string, content: string): ExtractedMessage => ({
  message_type, content, media_mime_type: null, file_name: null, caption: null, remote_url: null, inline_b64: null,
});

const lines = (...parts: unknown[]) =>
  parts.map((p) => String(p ?? "").trim()).filter(Boolean).join("\n");

function contactLine(c: any): string {
  const phone = String(c?.vcard ?? "").match(/waid=(\d+)/)?.[1] ?? String(c?.vcard ?? "").match(/TEL[^:\n]*:([+\d\s()-]+)/)?.[1]?.trim();
  const tel = phone ? (/^\d+$/.test(phone) ? `+${phone}` : phone) : "";
  return [c?.displayName || "sem nome", tel].filter(Boolean).join(" · ");
}

/** Texto de modelos, botões e listas enviados por empresas. */
function businessText(m: any): string {
  const tpl = m.templateMessage;
  if (tpl) {
    const h = tpl.hydratedTemplate ?? tpl.hydratedFourRowTemplate;
    if (h) return lines(h.hydratedTitleText, h.hydratedContentText, h.hydratedFooterText);
    const i = tpl.interactiveMessageTemplate;
    if (i) return lines(i.header?.title, i.body?.text, i.footer?.text);
  }
  if (m.interactiveMessage) return lines(m.interactiveMessage.header?.title, m.interactiveMessage.body?.text, m.interactiveMessage.footer?.text);
  if (m.buttonsMessage) return lines(m.buttonsMessage.text, m.buttonsMessage.contentText, m.buttonsMessage.footerText);
  if (m.listMessage) return lines(m.listMessage.title, m.listMessage.description, m.listMessage.footerText);
  return "";
}

/** Opção que a pessoa tocou em botão ou lista. */
function choiceText(m: any): string {
  return lines(
    m.buttonsResponseMessage?.selectedDisplayText ??
      m.templateButtonReplyMessage?.selectedDisplayText ??
      m.listResponseMessage?.title ??
      m.interactiveResponseMessage?.body?.text,
  );
}

/** Converte a mensagem da Evolution; `null` = aviso técnico, deve ser ignorado. */
export function extractMessage(msg: any): ExtractedMessage | null {
  const outer = msg?.message ?? {};
  const m = unwrap(outer) ?? {};
  if (m.conversation) return text("text", m.conversation);
  if (m.extendedTextMessage?.text) return text("text", m.extendedTextMessage.text);

  // Evolution v2 with webhookBase64=true may attach base64 either at message root
  // or inside the specific media node. Capture both.
  const rootB64: string | null = outer.base64 ?? m.base64 ?? msg?.base64 ?? null;
  const media = (message_type: string, n: any, mime: string | null): ExtractedMessage => ({
    message_type,
    content: null,
    media_mime_type: n.mimetype ?? mime,
    file_name: n.fileName ?? null,
    caption: n.caption || null,
    remote_url: n.url ?? null,
    inline_b64: n.base64 ?? rootB64,
  });
  if (m.imageMessage) return media("image", m.imageMessage, "image/jpeg");
  if (m.videoMessage) return media("video", m.videoMessage, "video/mp4");
  if (m.ptvMessage) return media("video", m.ptvMessage, "video/mp4");
  if (m.audioMessage) return media("audio", m.audioMessage, "audio/ogg");
  if (m.documentMessage) return media("document", m.documentMessage, null);
  if (m.stickerMessage) return media("sticker", m.stickerMessage, "image/webp");

  const loc = m.locationMessage ?? m.liveLocationMessage;
  if (loc) return { ...text("location", `${loc.degreesLatitude},${loc.degreesLongitude}`), caption: loc.name || loc.caption || null };

  if (m.reactionMessage) {
    const emoji = String(m.reactionMessage.text ?? "").trim();
    return emoji ? text("reaction", emoji) : null; // vazio = a pessoa retirou a reação
  }
  if (m.contactMessage) return text("text", `Contato: ${contactLine(m.contactMessage)}`);
  if (m.contactsArrayMessage) {
    return text("text", lines("Contatos:", ...(m.contactsArrayMessage.contacts ?? []).map(contactLine)));
  }
  const choice = choiceText(m);
  if (choice) return text("interactive", choice);
  const business = businessText(m);
  if (business) return text("template", business);
  const poll = m.pollCreationMessage ?? m.pollCreationMessageV2 ?? m.pollCreationMessageV3;
  if (poll) return text("text", lines(`Enquete: ${poll.name ?? ""}`, ...(poll.options ?? []).map((o: any) => `- ${o?.optionName ?? ""}`)));

  const kinds = Object.keys(m);
  const unknown = kinds.find((k) => !TECHNICAL.has(k));
  if (unknown) return text("unknown", `[mensagem não suportada: ${unknown}]`);
  if (kinds.length) return null;
  // Sem conteúdo: aviso de sistema (entrou no grupo etc.) é ignorado; o que não deu para ler é mostrado.
  const stub = msg?.messageStubType;
  if (stub && stub !== 2 && stub !== "CIPHERTEXT") return null;
  return text("unknown", "[mensagem não disponível: veja no celular]");
}

/**
 * O que mandar para a Evolution baixar a mídia. Basta a chave, exceto em envelopes (foto de álbum,
 * visualização única): neles ela responde "not of the media type", e é preciso mandar a mensagem já aberta.
 */
export function downloadRef(msg: any): { key: any; message?: any } {
  const inner = unwrap(msg?.message ?? {});
  return inner === msg?.message ? { key: msg.key } : { key: msg.key, message: inner };
}

/** Id no WhatsApp da mensagem citada ou que recebeu a reação. */
export function quotedIdOf(msg: any): string | null {
  const m = unwrap(msg?.message ?? {}) ?? {};
  const id =
    m.reactionMessage?.key?.id ??
    msg?.contextInfo?.stanzaId ??
    Object.values(m).map((n: any) => n?.contextInfo?.stanzaId).find(Boolean);
  return id ? String(id) : null;
}
