// Reconhece o mesmo telefone gravado em formatos diferentes. Funções puras, usadas pelo webhook (Deno) e pelo app.

/** Full international digits (no "+") suitable for the WhatsApp API. */
export function toWaNumber(stored: string | null | undefined): string {
  const s = String(stored ?? "").trim();
  if (s.endsWith("@g.us")) return s; // Grupo: o id antigo tem hífen, que não pode sair.
  const digits = s.replace(/\D/g, "");
  if (s.startsWith("+")) return digits;
  // Legacy retro-compat: 10/11 digits = Brazilian
  if (digits.length === 10 || digits.length === 11) return `55${digits}`;
  return digits;
}

/** Chave única do número: igual para todos os formatos (celular do Brasil sem o nono dígito; grupo = o próprio id). */
export function phoneKey(stored: string | null | undefined): string {
  const s = String(stored ?? "").trim();
  if (s.includes("@")) return s;
  const wa = toWaNumber(s);
  return /^55\d{2}9[6-9]\d{7}$/.test(wa) ? wa.slice(0, 4) + wa.slice(5) : wa;
}

/**
 * Formas em que o mesmo número pode estar gravado: com e sem "+", sem o 55 e, no Brasil,
 * com e sem o nono dígito (o WhatsApp identifica muitos números sem ele).
 */
export function phoneVariants(stored: string | null | undefined): string[] {
  const s = String(stored ?? "").trim();
  if (!s || s.includes("@")) return s ? [s] : [];
  const key = phoneKey(s);
  if (!key) return [];
  const forms = [key];
  if (/^55\d{2}[6-9]\d{7}$/.test(key)) forms.push(`${key.slice(0, 4)}9${key.slice(4)}`);
  return [...new Set([s, ...forms.flatMap((f) => [f, `+${f}`, ...(/^55\d{10,11}$/.test(f) ? [f.slice(2)] : [])])])];
}

/** Entre contatos do mesmo número, prefere o telefone idêntico; senão, o primeiro da lista. */
export function pickByPhone<T extends { phone: string | null }>(rows: T[] | null | undefined, phone: string): T | null {
  return rows?.find((r) => r.phone === phone) ?? rows?.[0] ?? null;
}
