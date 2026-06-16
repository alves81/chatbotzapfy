/**
 * Evolution API client — runs on the server only.
 * Reads global credentials from secrets:
 *   - EVOLUTION_API_URL
 *   - EVOLUTION_API_KEY
 */

export type EvolutionConfig = { url: string; apikey: string };

export function getEvolutionConfig(): EvolutionConfig {
  const url = process.env.EVOLUTION_API_URL;
  const apikey = process.env.EVOLUTION_API_KEY;
  if (!url || !apikey) {
    throw new Error(
      "Evolution API não configurada. Defina os secrets EVOLUTION_API_URL e EVOLUTION_API_KEY."
    );
  }
  return { url: url.replace(/\/$/, ""), apikey };
}

async function call<T>(
  cfg: EvolutionConfig,
  path: string,
  init: RequestInit = {}
): Promise<T> {
  const res = await fetch(`${cfg.url}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      apikey: cfg.apikey,
      ...(init.headers ?? {}),
    },
  });
  const text = await res.text();
  let body: unknown = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = text;
  }
  if (!res.ok) {
    const msg =
      (body && typeof body === "object" && "message" in body
        ? String((body as { message: unknown }).message)
        : text) || `Evolution HTTP ${res.status}`;
    throw new Error(msg);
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
};

export function mapState(state: string | undefined): "connected" | "connecting" | "disconnected" {
  if (state === "open") return "connected";
  if (state === "connecting") return "connecting";
  return "disconnected";
}
