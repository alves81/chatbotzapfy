// Parsing puro do webhook da WhatsApp Cloud API (sem APIs do Deno: testado no vitest).

export type MetaInboundMessage = {
  kind: "message";
  phoneNumberId: string;
  remoteId: string;
  from: string;
  name: string | null;
  timestamp: string;
  message_type: string;
  content: string | null;
  caption: string | null;
  mediaId: string | null;
  mime: string | null;
  fileName: string | null;
  /** Id da mensagem citada (context.id), quando o cliente responde a uma mensagem. */
  quotedRemoteId: string | null;
};

export type MetaStatusEvent = {
  kind: "status";
  phoneNumberId: string;
  remoteId: string;
  status: "sent" | "delivered" | "read" | "error";
  error: string | null;
};

export type MetaEvent = MetaInboundMessage | MetaStatusEvent;

export function mapMetaStatus(s: unknown): MetaStatusEvent["status"] | null {
  switch (String(s ?? "").toLowerCase()) {
    case "sent": return "sent";
    case "delivered": return "delivered";
    case "read": return "read";
    case "failed": return "error";
    default: return null;
  }
}

function tsToIso(ts: unknown): string {
  const n = Number(ts);
  return Number.isFinite(n) && n > 0 ? new Date(n * 1000).toISOString() : new Date().toISOString();
}

function parseMessage(m: any): Pick<MetaInboundMessage, "message_type" | "content" | "caption" | "mediaId" | "mime" | "fileName"> {
  const base = { content: null, caption: null, mediaId: null, mime: null, fileName: null };
  const t = String(m?.type ?? "");
  switch (t) {
    case "text":
      return { ...base, message_type: "text", content: m.text?.body ?? "" };
    case "image":
    case "video":
    case "audio":
    case "document":
    case "sticker": {
      const node = m[t] ?? {};
      return {
        ...base,
        message_type: t,
        caption: node.caption ?? null,
        mediaId: node.id ?? null,
        mime: node.mime_type ?? null,
        fileName: t === "document" ? node.filename ?? null : null,
      };
    }
    case "location": {
      const l = m.location ?? {};
      return { ...base, message_type: "location", content: `${l.latitude},${l.longitude}`, caption: l.name ?? l.address ?? null };
    }
    case "reaction":
      return { ...base, message_type: "reaction", content: m.reaction?.emoji ?? "" };
    case "button":
      // Resposta a botão de template: vira texto para o chatbot/respostas automáticas.
      return { ...base, message_type: "text", content: m.button?.text ?? m.button?.payload ?? "" };
    case "interactive": {
      const r = m.interactive?.button_reply ?? m.interactive?.list_reply ?? {};
      return { ...base, message_type: "text", content: r.title ?? r.id ?? "" };
    }
    case "contacts": {
      const c = (m.contacts ?? [])[0] ?? {};
      const phone = c.phones?.[0]?.phone ?? c.phones?.[0]?.wa_id ?? "";
      return { ...base, message_type: "text", content: `Contato: ${c.name?.formatted_name ?? ""} ${phone}`.trim() };
    }
    default:
      return { ...base, message_type: "unknown", content: `[mensagem não suportada: ${t || "?"}]` };
  }
}

/** Extrai mensagens recebidas e status de um POST do webhook (objeto whatsapp_business_account). */
export function parseMetaWebhook(payload: any): MetaEvent[] {
  if (payload?.object !== "whatsapp_business_account") return [];
  const out: MetaEvent[] = [];
  for (const entry of payload.entry ?? []) {
    for (const change of entry?.changes ?? []) {
      if (change?.field !== "messages") continue;
      const v = change.value ?? {};
      const phoneNumberId = String(v.metadata?.phone_number_id ?? "");
      if (!phoneNumberId) continue;
      const names = new Map<string, string>();
      for (const c of v.contacts ?? []) if (c?.wa_id) names.set(String(c.wa_id), c.profile?.name ?? null);
      for (const m of v.messages ?? []) {
        if (!m?.id || !m?.from) continue;
        out.push({
          kind: "message",
          phoneNumberId,
          remoteId: String(m.id),
          from: String(m.from).replace(/\D/g, ""),
          name: names.get(String(m.from)) ?? null,
          timestamp: tsToIso(m.timestamp),
          quotedRemoteId: m.context?.id ? String(m.context.id) : null,
          ...parseMessage(m),
        });
      }
      for (const s of v.statuses ?? []) {
        const status = mapMetaStatus(s?.status);
        if (!s?.id || !status) continue;
        const err = (s.errors ?? [])[0];
        out.push({
          kind: "status",
          phoneNumberId,
          remoteId: String(s.id),
          status,
          error: err ? `${err.code ?? ""} ${err.error_data?.details ?? err.title ?? err.message ?? ""}`.trim() : null,
        });
      }
    }
  }
  return out;
}

function hexToBytes(hex: string): Uint8Array<ArrayBuffer> | null {
  if (!/^[0-9a-f]+$/i.test(hex) || hex.length % 2) return null;
  const out = new Uint8Array(new ArrayBuffer(hex.length / 2));
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return out;
}

/** Confere o header X-Hub-Signature-256 ("sha256=<hex>") com HMAC-SHA256(appSecret, corpo bruto). */
export async function verifySignature(rawBody: string, header: string | null, appSecret: string): Promise<boolean> {
  if (!header || !appSecret) return false;
  const sig = hexToBytes(header.replace(/^sha256=/i, "").trim());
  if (!sig) return false;
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", enc.encode(appSecret), { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
  return crypto.subtle.verify("HMAC", key, sig, enc.encode(rawBody));
}
