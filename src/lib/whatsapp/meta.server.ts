// Cliente da WhatsApp Cloud API (Graph API da Meta). Só servidor.

export const DEFAULT_GRAPH_VERSION = "v21.0";

export async function getMetaSettings(): Promise<{ graphVersion: string; appSecret: string | null; verifyToken: string | null }> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data } = await supabaseAdmin
    .from("platform_settings")
    .select("meta_graph_version, meta_app_secret, meta_verify_token")
    .eq("id", true)
    .maybeSingle();
  return {
    graphVersion: (data as any)?.meta_graph_version || DEFAULT_GRAPH_VERSION,
    appSecret: (data as any)?.meta_app_secret ?? null,
    verifyToken: (data as any)?.meta_verify_token ?? null,
  };
}

export class MetaApiError extends Error {
  constructor(message: string, public status: number, public code?: number) {
    super(message);
  }
}

export async function graph<T>(token: string, path: string, init: RequestInit = {}, version?: string): Promise<T> {
  const v = version ?? (await getMetaSettings()).graphVersion;
  let res: Response;
  try {
    res = await fetch(`https://graph.facebook.com/${v}${path}`, {
      ...init,
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}`, ...(init.headers ?? {}) },
    });
  } catch (e) {
    console.error("meta fetch failed:", path, e);
    throw new MetaApiError(`network error: ${e instanceof Error ? e.message : String(e)}`, 0);
  }
  const text = await res.text();
  let body: any = null;
  try { body = text ? JSON.parse(text) : null; } catch { body = text; }
  if (!res.ok) {
    console.error("meta HTTP", res.status, path, text?.slice(0, 2000));
    const err = body?.error ?? {};
    throw new MetaApiError(String(err.error_data?.details ?? err.message ?? text ?? "").slice(0, 400), res.status, err.code);
  }
  return body as T;
}

export function translateMetaError(raw: unknown): string {
  if (!(raw instanceof MetaApiError)) return raw instanceof Error ? raw.message : String(raw ?? "Erro desconhecido");
  switch (raw.code) {
    case 131047: return "Fora da janela de 24h da Meta: envie um template aprovado.";
    case 190: return "Token da Meta inválido ou expirado. Atualize o token da instância.";
    case 131026: return "Mensagem não entregue: o número não tem WhatsApp ou não aceita mensagens.";
    case 131030: return "Número não está na lista de destinatários permitidos do número de teste da Meta.";
    case 132000: return "Quantidade de variáveis diferente da exigida pelo template.";
    case 132001: return "Template não encontrado ou não aprovado neste idioma.";
    case 131056: case 130429: case 80007: return "Limite de envio da Meta atingido. Aguarde alguns minutos.";
    case 100: return `Parâmetro inválido na Meta: ${raw.message}`;
  }
  if (raw.status === 0) return "Não foi possível conectar à Meta. Tente novamente em alguns instantes.";
  if (raw.status === 401 || raw.status === 403) return "Falha na autenticação com a Meta. Verifique o token da instância.";
  return `Erro da Meta: ${raw.message || raw.status}`;
}

type MetaSendResponse = { messages?: Array<{ id?: string }> };

export const meta = {
  send(token: string, phoneNumberId: string, payload: Record<string, unknown>) {
    return graph<MetaSendResponse>(token, `/${encodeURIComponent(phoneNumberId)}/messages`, {
      method: "POST",
      body: JSON.stringify({ messaging_product: "whatsapp", recipient_type: "individual", ...payload }),
    });
  },
  phoneNumber(token: string, phoneNumberId: string) {
    return graph<{ id: string; display_phone_number?: string; verified_name?: string; quality_rating?: string }>(
      token,
      `/${encodeURIComponent(phoneNumberId)}?fields=display_phone_number,verified_name,quality_rating`,
    );
  },
  async templates(token: string, wabaId: string) {
    const all: any[] = [];
    let path: string | null =
      `/${encodeURIComponent(wabaId)}/message_templates?fields=id,name,language,status,category,components&limit=100`;
    while (path) {
      const page: { data?: any[]; paging?: { next?: string; cursors?: { after?: string } } } = await graph(token, path);
      all.push(...(page.data ?? []));
      const after = page.paging?.next ? page.paging?.cursors?.after : null;
      path = after
        ? `/${encodeURIComponent(wabaId)}/message_templates?fields=id,name,language,status,category,components&limit=100&after=${encodeURIComponent(after)}`
        : null;
    }
    return all as Array<{ id: string; name: string; language: string; status: string; category: string; components: unknown }>;
  },
};

export function metaWebhookUrl(): string {
  const base = (process.env.SUPABASE_URL ?? "").replace(/\/$/, "");
  return `${base}/functions/v1/meta-webhook`;
}
