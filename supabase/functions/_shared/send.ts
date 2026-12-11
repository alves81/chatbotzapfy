// Envio de texto pelo provedor da instância (chatbot, respostas automáticas, IA) + espelho na conversa.
import { supabase } from "./db.ts";

export async function getGlobalEvolution(): Promise<{ url: string; apikey: string } | null> {
  const { data } = await supabase
    .from("platform_settings")
    .select("evolution_url, evolution_api_key")
    .eq("id", true)
    .maybeSingle();
  if (data?.evolution_url && data?.evolution_api_key) {
    return { url: String(data.evolution_url).replace(/\/$/, ""), apikey: String(data.evolution_api_key) };
  }
  const url = Deno.env.get("EVOLUTION_API_URL");
  const apikey = Deno.env.get("EVOLUTION_API_KEY");
  if (url && apikey) return { url: url.replace(/\/$/, ""), apikey };
  return null;
}

export async function getGraphVersion(): Promise<string> {
  const { data } = await supabase.from("platform_settings").select("meta_graph_version").eq("id", true).maybeSingle();
  return (data as any)?.meta_graph_version || "v21.0";
}

async function sendViaEvolution(instance: any, number: string, text: string): Promise<string | null> {
  const global = await getGlobalEvolution();
  const url = instance.evolution_url ?? global?.url;
  const apikey = instance.evolution_apikey ?? global?.apikey;
  if (!url || !apikey) {
    console.warn("sendText: evolution not configured");
    return null;
  }
  try {
    const res = await fetch(
      `${String(url).replace(/\/$/, "")}/message/sendText/${encodeURIComponent(instance.instance_name)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json", apikey },
        body: JSON.stringify({ number, text }),
      },
    );
    if (!res.ok) {
      console.warn("sendText failed:", res.status, await res.text().catch(() => ""));
      return null;
    }
    const body: any = await res.json().catch(() => null);
    return body?.key?.id ?? body?.messageId ?? null;
  } catch (e) {
    console.error("sendText error:", e);
    return null;
  }
}

async function sendViaMeta(instance: any, to: string, text: string): Promise<string | null> {
  if (!instance.meta_phone_number_id || !instance.meta_access_token) {
    console.warn("sendText: meta instance without phone_number_id/token");
    return null;
  }
  try {
    const v = await getGraphVersion();
    const res = await fetch(`https://graph.facebook.com/${v}/${encodeURIComponent(instance.meta_phone_number_id)}/messages`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${instance.meta_access_token}` },
      body: JSON.stringify({ messaging_product: "whatsapp", recipient_type: "individual", to, type: "text", text: { body: text } }),
    });
    if (!res.ok) {
      console.warn("meta sendText failed:", res.status, await res.text().catch(() => ""));
      return null;
    }
    const body: any = await res.json().catch(() => null);
    return body?.messages?.[0]?.id ?? null;
  } catch (e) {
    console.error("meta sendText error:", e);
    return null;
  }
}

/** `remoteJid` pode ser um JID da Evolution (5531…@s.whatsapp.net) ou o wa_id da Meta. */
export type SendOrigin = "bot" | "automation" | "ai";

export async function sendText(
  instance: any,
  conversation_id: string,
  remoteJid: string,
  text: string,
  origin: SendOrigin = "bot",
) {
  const number = remoteJid.split("@")[0];
  const remoteId =
    instance.provider === "meta" ? await sendViaMeta(instance, number, text) : await sendViaEvolution(instance, number, text);
  // Mirror the outgoing message into our DB so it appears in the inbox
  const ts = new Date().toISOString();
  await supabase.from("messages").insert({
    company_id: instance.company_id,
    conversation_id,
    from_me: true,
    origin,
    message_type: "text",
    content: text,
    status: "sent",
    remote_message_id: remoteId,
    timestamp: ts,
  });
  await supabase.from("conversations").update({ last_message: text.slice(0, 200), last_message_at: ts }).eq("id", conversation_id);
}
