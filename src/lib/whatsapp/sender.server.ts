// Envio de mensagens independente do provedor (Evolution ou Meta Cloud API). Só servidor.
// Os erros já saem traduzidos para o usuário.
import { translateEvolutionError } from "@/lib/evolution-errors";

export type Provider = "evolution" | "meta";
export type SendResult = { remoteId: string | null };
export type MediaKind = "image" | "video" | "document";

export type InstanceSendRow = {
  id: string;
  provider: Provider;
  instance_name: string | null;
  meta_phone_number_id: string | null;
  meta_access_token: string | null;
  /** Credenciais próprias da Evolution (opcionais); sem elas vale a configuração global. */
  evolution_url?: string | null;
  evolution_apikey?: string | null;
};

/** Mensagem citada na resposta: id no WhatsApp, quem enviou e o conteúdo (a Evolution pede; ver `quotedContent`). */
export type QuotedRef = { remoteId: string; fromMe: boolean; remoteJid?: string | null; message: Record<string, unknown> };

const evolutionQuoted = (q?: QuotedRef) =>
  q
    ? {
        key: { id: q.remoteId, fromMe: q.fromMe, ...(q.remoteJid ? { remoteJid: q.remoteJid } : {}) },
        message: q.message,
      }
    : undefined;
const metaContext = (q?: QuotedRef) => (q ? { context: { message_id: q.remoteId } } : {});

export interface Sender {
  provider: Provider;
  sendText(to: string, text: string, quoted?: QuotedRef): Promise<SendResult>;
  sendMedia(to: string, m: { mediatype: MediaKind; url: string; caption?: string; fileName?: string; mimeType?: string }, quoted?: QuotedRef): Promise<SendResult>;
  sendAudio(to: string, url: string, quoted?: QuotedRef): Promise<SendResult>;
  sendTemplate(to: string, t: { name: string; language: string; components: Array<Record<string, unknown>> }): Promise<SendResult>;
  /** true/false se o provedor sabe dizer; null quando não verifica (Meta). */
  checkNumber(to: string): Promise<boolean | null>;
}

/** Lê a instância com service role (o token não tem GRANT). Chame só depois de validar acesso via RLS. */
export async function loadSendInstance(instanceId: string): Promise<InstanceSendRow> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data, error } = await supabaseAdmin
    .from("instances")
    .select("id, provider, instance_name, meta_phone_number_id, meta_access_token, evolution_url, evolution_apikey")
    .eq("id", instanceId)
    .maybeSingle();
  if (error || !data) throw new Error("Instância não encontrada");
  return data as InstanceSendRow;
}

export async function getSender(instance: string | InstanceSendRow): Promise<Sender> {
  const row = typeof instance === "string" ? await loadSendInstance(instance) : instance;
  return row.provider === "meta" ? metaSender(row) : evolutionSender(row);
}

function evolutionSender(row: InstanceSendRow): Sender {
  const name = row.instance_name;
  if (!name) throw new Error("Instância indisponível");
  // P13: número com servidor Evolution próprio usa as credenciais dele (mesma regra do webhook).
  const configFor = async (global: () => Promise<{ url: string; apikey: string }>) =>
    row.evolution_url && row.evolution_apikey
      ? { url: String(row.evolution_url).replace(/\/$/, ""), apikey: String(row.evolution_apikey) }
      : global();
  const run = async (fn: (ev: typeof import("@/lib/evolution.server").evolution, cfg: any) => Promise<any>) => {
    const { evolution, getEvolutionConfig } = await import("@/lib/evolution.server");
    try {
      const res = await fn(evolution, await configFor(getEvolutionConfig));
      return { remoteId: (res?.key?.id ?? res?.messageId ?? null) as string | null };
    } catch (e) {
      throw new Error(translateEvolutionError(e));
    }
  };
  return {
    provider: "evolution",
    sendText: (to, text, q) => run((ev, cfg) => ev.sendText(cfg, name, to, text, evolutionQuoted(q))),
    sendMedia: (to, m, q) =>
      run((ev, cfg) =>
        ev.sendMedia(cfg, name, {
          number: to,
          mediatype: m.mediatype,
          media: m.url,
          ...(m.caption ? { caption: m.caption } : {}),
          ...(m.fileName ? { fileName: m.fileName } : {}),
          ...(m.mimeType ? { mimetype: m.mimeType } : {}),
          ...(q ? { quoted: evolutionQuoted(q) } : {}),
        }),
      ),
    sendAudio: (to, url, q) => run((ev, cfg) => ev.sendWhatsAppAudio(cfg, name, to, url, evolutionQuoted(q))),
    sendTemplate: async () => {
      throw new Error("Templates aprovados só existem em instâncias da API oficial da Meta.");
    },
    async checkNumber(to) {
      const { evolution, getEvolutionConfig } = await import("@/lib/evolution.server");
      try {
        const res = await evolution.checkNumbers(await configFor(getEvolutionConfig), name, [to]);
        const entry = Array.isArray(res)
          ? res.find((r) => (r?.number ?? "").replace(/\D/g, "") === to || (r?.jid ?? "").startsWith(to)) ?? res[0]
          : null;
        return entry ? entry.exists !== false : null;
      } catch (e) {
        throw new Error(translateEvolutionError(e));
      }
    },
  };
}

function metaSender(row: InstanceSendRow): Sender {
  const pnid = row.meta_phone_number_id;
  const token = row.meta_access_token;
  if (!pnid || !token) throw new Error("Instância da Meta sem Phone Number ID ou token. Configure em Instâncias.");
  const run = async (payload: Record<string, unknown>) => {
    const { meta, translateMetaError } = await import("@/lib/whatsapp/meta.server");
    try {
      const res = await meta.send(token, pnid, payload);
      return { remoteId: res?.messages?.[0]?.id ?? null };
    } catch (e) {
      throw new Error(translateMetaError(e));
    }
  };
  return {
    provider: "meta",
    sendText: (to, text, q) =>
      run({ to, type: "text", text: { body: text, preview_url: true }, ...metaContext(q) }),
    sendMedia: (to, m, q) =>
      run({
        to,
        ...metaContext(q),
        type: m.mediatype,
        [m.mediatype]: {
          link: m.url,
          ...(m.caption && m.mediatype !== "document" ? { caption: m.caption } : {}),
          ...(m.mediatype === "document" ? { filename: m.fileName ?? "arquivo", ...(m.caption ? { caption: m.caption } : {}) } : {}),
        },
      }),
    sendAudio: (to, url, q) => run({ to, type: "audio", audio: { link: url }, ...metaContext(q) }),
    sendTemplate: (to, t) =>
      run({ to, type: "template", template: { name: t.name, language: { code: t.language }, components: t.components } }),
    checkNumber: async () => null,
  };
}
