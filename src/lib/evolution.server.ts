/**
 * Evolution API client — runs on the server only.
 * Reads credentials from platform_settings table (set by super_admin via UI),
 * falling back to env secrets EVOLUTION_API_URL / EVOLUTION_API_KEY.
 */

export type EvolutionConfig = { url: string; apikey: string };

export async function getEvolutionConfig(): Promise<EvolutionConfig> {
  // Try DB first
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data } = await supabaseAdmin
      .from("platform_settings")
      .select("evolution_url, evolution_api_key")
      .eq("id", true)
      .maybeSingle();
    if (data?.evolution_url && data?.evolution_api_key) {
      return { url: String(data.evolution_url).replace(/\/$/, ""), apikey: String(data.evolution_api_key) };
    }
  } catch {
    // ignore and try env
  }
  const url = process.env.EVOLUTION_API_URL;
  const apikey = process.env.EVOLUTION_API_KEY;
  if (!url || !apikey) {
    throw new Error(
      "Evolution API não configurada. Peça ao super admin para configurar URL e API key em Configurações → Evolution."
    );
  }
  return { url: url.replace(/\/$/, ""), apikey };
}

async function call<T>(
  cfg: EvolutionConfig,
  path: string,
  init: RequestInit = {}
): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${cfg.url}${path}`, {
      ...init,
      headers: {
        "Content-Type": "application/json",
        apikey: cfg.apikey,
        ...(init.headers ?? {}),
      },
    });
  } catch (e) {
    // Network/DNS/timeout — log detail server-side, throw a short marker for the translator.
    console.error("evolution fetch failed:", path, e);
    throw new Error(`network error: ${e instanceof Error ? e.message : String(e)}`);
  }
  const text = await res.text();
  let body: unknown = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = text;
  }
  if (!res.ok) {
    // Log the FULL technical payload for support/debug; expose a compact marker for translation.
    console.error("evolution HTTP", res.status, path, text?.slice(0, 2000));
    const marker =
      body && typeof body === "object" && "message" in body
        ? JSON.stringify((body as any).message).slice(0, 400)
        : (text || "").slice(0, 400);
    throw new Error(`HTTP ${res.status} ${marker}`);
  }
  return body as T;
}

export const evolution = {
  createInstance(cfg: EvolutionConfig, instanceName: string) {
    return call<{ instance: { instanceName: string; status: string }; qrcode?: { base64?: string } }>(
      cfg,
      "/instance/create",
      {
        method: "POST",
        body: JSON.stringify({
          instanceName,
          qrcode: true,
          integration: "WHATSAPP-BAILEYS",
        }),
      }
    );
  },
  connect(cfg: EvolutionConfig, instanceName: string) {
    return call<{ base64?: string; code?: string; pairingCode?: string | null }>(
      cfg,
      `/instance/connect/${encodeURIComponent(instanceName)}`,
      { method: "GET" }
    );
  },
  connectionState(cfg: EvolutionConfig, instanceName: string) {
    return call<{ instance: { state: string } }>(
      cfg,
      `/instance/connectionState/${encodeURIComponent(instanceName)}`,
      { method: "GET" }
    );
  },
  logout(cfg: EvolutionConfig, instanceName: string) {
    return call<unknown>(cfg, `/instance/logout/${encodeURIComponent(instanceName)}`, {
      method: "DELETE",
    });
  },
  delete(cfg: EvolutionConfig, instanceName: string) {
    return call<unknown>(cfg, `/instance/delete/${encodeURIComponent(instanceName)}`, {
      method: "DELETE",
    });
  },
  sendText(cfg: EvolutionConfig, instanceName: string, number: string, text: string, quoted?: Record<string, unknown>) {
    return call<unknown>(cfg, `/message/sendText/${encodeURIComponent(instanceName)}`, {
      method: "POST",
      body: JSON.stringify({ number, text, ...(quoted ? { quoted } : {}) }),
    });
  },
  sendMedia(
    cfg: EvolutionConfig,
    instanceName: string,
    payload: {
      number: string;
      mediatype: "image" | "video" | "document";
      media: string;
      caption?: string;
      fileName?: string;
      mimetype?: string;
      quoted?: Record<string, unknown>;
    }
  ) {
    return call<any>(cfg, `/message/sendMedia/${encodeURIComponent(instanceName)}`, {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },
  sendWhatsAppAudio(cfg: EvolutionConfig, instanceName: string, number: string, audioUrl: string, quoted?: Record<string, unknown>) {
    return call<any>(cfg, `/message/sendWhatsAppAudio/${encodeURIComponent(instanceName)}`, {
      method: "POST",
      body: JSON.stringify({ number, audio: audioUrl, ...(quoted ? { quoted } : {}) }),
    });
  },
  async checkNumbers(cfg: EvolutionConfig, instanceName: string, numbers: string[]) {
    return call<Array<{ exists?: boolean; jid?: string; number?: string }>>(
      cfg,
      `/chat/whatsappNumbers/${encodeURIComponent(instanceName)}`,
      { method: "POST", body: JSON.stringify({ numbers }) },
    );
  },
  /** Contatos que a Evolution já guarda, com o link da foto de perfil. */
  findContacts(cfg: EvolutionConfig, instanceName: string) {
    return call<Array<{ remoteJid?: string; profilePicUrl?: string | null }>>(
      cfg,
      `/chat/findContacts/${encodeURIComponent(instanceName)}`,
      { method: "POST", body: JSON.stringify({ where: {} }), signal: AbortSignal.timeout(15_000) },
    );
  },
  profilePicture(cfg: EvolutionConfig, instanceName: string, number: string) {
    return call<{ profilePictureUrl?: string | null }>(
      cfg,
      `/chat/fetchProfilePictureUrl/${encodeURIComponent(instanceName)}`,
      { method: "POST", body: JSON.stringify({ number }), signal: AbortSignal.timeout(8_000) },
    );
  },
  setWebhook(cfg: EvolutionConfig, instanceName: string, url: string, token?: string) {
    const events = [
      "MESSAGES_UPSERT",
      "MESSAGES_UPDATE",
      "MESSAGES_EDITED",
      "CONNECTION_UPDATE",
      "QRCODE_UPDATED",
    ];
    // Evolution v2 expects a nested `webhook` object; v1 accepts flat fields.
    // Sending both shapes keeps it compatible across versions.
    const payload: Record<string, unknown> = {
      webhook: {
        url,
        enabled: true,
        webhookByEvents: false,
        webhookBase64: true,
        events,
        ...(token ? { headers: { apikey: token, authorization: `Bearer ${token}` } } : {}),
      },
      url,
      enabled: true,
      webhookByEvents: false,
      webhookBase64: true,
      events,
    };
    return call<unknown>(cfg, `/webhook/set/${encodeURIComponent(instanceName)}`, {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },
};

export function getWebhookUrl(): string {
  const base = (process.env.SUPABASE_URL ?? "").replace(/\/$/, "");
  return `${base}/functions/v1/evolution-webhook`;
}

export function mapState(state: string | undefined): "connected" | "connecting" | "disconnected" {
  if (state === "open") return "connected";
  if (state === "connecting") return "connecting";
  return "disconnected";
}
