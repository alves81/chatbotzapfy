import { phoneKey, phoneVariants } from "@/lib/phone";

/** Endereços do contato no WhatsApp: o da conversa e o telefone com e sem o nono dígito. */
export function photoJids(remoteJid: string | null | undefined, phone: string | null | undefined): string[] {
  const jid = String(remoteJid ?? "").trim();
  if (jid.endsWith("@g.us")) return [jid];
  const key = phoneKey(phone);
  if (key.endsWith("@g.us")) return [key];
  const numbers = phoneVariants(phone).filter((v) => /^\d{8,15}$/.test(v) && v.length >= key.length);
  return [...new Set([...(jid.includes("@") ? [jid] : []), ...numbers.map((n) => `${n}@s.whatsapp.net`)])];
}

/** Só aceita foto hospedada no próprio WhatsApp. */
export function isWhatsAppPhoto(url: unknown): url is string {
  if (typeof url !== "string") return false;
  try {
    const u = new URL(url);
    return u.protocol === "https:" && u.hostname.endsWith(".whatsapp.net");
  } catch {
    return false;
  }
}

/** Vencimento do link em milissegundos (parâmetro "oe", em hexadecimal). Sem ele, 0. */
export function photoExpiry(url: string): number {
  const oe = url.match(/[?&]oe=([0-9a-f]+)/i)?.[1];
  return oe ? parseInt(oe, 16) * 1000 : 0;
}

/** Entre os links conhecidos, o que vence por último e ainda vale. */
export function bestPhoto(urls: (string | null | undefined)[], now: number): string | null {
  let best: string | null = null;
  for (const u of urls) {
    if (!u || photoExpiry(u) <= now) continue;
    if (!best || photoExpiry(u) > photoExpiry(best)) best = u;
  }
  return best;
}
