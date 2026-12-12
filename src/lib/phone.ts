// Shared phone helpers — client-safe (no server imports).
//
// Storage convention:
//   - Phones saved via the country selector are stored with a leading "+"
//     followed by the full international digits (e.g. "+15614184138").
//   - Legacy phones (Brazilian, no country code) are digits-only,
//     10 or 11 digits (e.g. "11987654321"). We keep them working by
//     assuming Brazil at send time.

export type Country = {
  code: string; // ISO2
  name: string;
  dial: string; // digits only, no "+"
  flag: string;
};

export const COUNTRIES: Country[] = [
  { code: "BR", name: "Brasil", dial: "55", flag: "🇧🇷" },
  { code: "US", name: "Estados Unidos", dial: "1", flag: "🇺🇸" },
  { code: "PT", name: "Portugal", dial: "351", flag: "🇵🇹" },
  { code: "AR", name: "Argentina", dial: "54", flag: "🇦🇷" },
  { code: "MX", name: "México", dial: "52", flag: "🇲🇽" },
  { code: "CL", name: "Chile", dial: "56", flag: "🇨🇱" },
  { code: "CO", name: "Colômbia", dial: "57", flag: "🇨🇴" },
  { code: "PE", name: "Peru", dial: "51", flag: "🇵🇪" },
  { code: "UY", name: "Uruguai", dial: "598", flag: "🇺🇾" },
  { code: "PY", name: "Paraguai", dial: "595", flag: "🇵🇾" },
  { code: "ES", name: "Espanha", dial: "34", flag: "🇪🇸" },
  { code: "FR", name: "França", dial: "33", flag: "🇫🇷" },
  { code: "DE", name: "Alemanha", dial: "49", flag: "🇩🇪" },
  { code: "IT", name: "Itália", dial: "39", flag: "🇮🇹" },
  { code: "GB", name: "Reino Unido", dial: "44", flag: "🇬🇧" },
  { code: "CA", name: "Canadá", dial: "1", flag: "🇨🇦" },
  { code: "JP", name: "Japão", dial: "81", flag: "🇯🇵" },
  { code: "CN", name: "China", dial: "86", flag: "🇨🇳" },
];

export function findCountryByDial(dial: string): Country | undefined {
  return COUNTRIES.find((c) => c.dial === dial);
}

/** Detect country from a stored phone value (best-effort). */
export function detectCountry(stored: string | null | undefined): Country | undefined {
  if (!stored) return undefined;
  const s = String(stored).trim();
  const digits = s.replace(/\D/g, "");
  const isExplicit = s.startsWith("+");
  // Prefer longest dial match
  const sorted = [...COUNTRIES].sort((a, b) => b.dial.length - a.dial.length);
  if (isExplicit) {
    return sorted.find((c) => digits.startsWith(c.dial));
  }
  // Legacy Brazilian if 10-11 digits and no country code
  if (digits.length === 10 || digits.length === 11) return findCountryByDial("55");
  return sorted.find((c) => digits.startsWith(c.dial));
}

/** Local (national) part after removing detected dial code. */
export function stripDial(stored: string | null | undefined, country?: Country): string {
  const digits = String(stored ?? "").replace(/\D/g, "");
  const c = country ?? detectCountry(stored) ?? findCountryByDial("55")!;
  const explicit = String(stored ?? "").trim().startsWith("+");
  if (explicit && digits.startsWith(c.dial)) return digits.slice(c.dial.length);
  // Legacy Brazilian without prefix — treat digits as national
  if (!explicit && c.dial === "55" && (digits.length === 10 || digits.length === 11)) return digits;
  if (digits.startsWith(c.dial)) return digits.slice(c.dial.length);
  return digits;
}

/** Build a stored value from country + local digits. Always uses "+" prefix. */
export function buildStoredPhone(country: Country, localDigits: string): string {
  const local = String(localDigits).replace(/\D/g, "");
  return `+${country.dial}${local}`;
}

/**
 * Returns true when the stored phone is a legacy Brazilian phone (no country code).
 * Used to show a warning suggesting the user re-save with the country selector.
 */
export function isLegacyBrazilian(stored: string | null | undefined): boolean {
  const s = String(stored ?? "").trim();
  if (s.startsWith("+")) return false;
  const digits = s.replace(/\D/g, "");
  return digits.length === 10 || digits.length === 11;
}

/** Full international digits (no "+") suitable for the WhatsApp API. */
export function toWaNumber(stored: string | null | undefined): string {
  const s = String(stored ?? "").trim();
  const digits = s.replace(/\D/g, "");
  if (s.startsWith("+")) return digits;
  // Legacy retro-compat: 10/11 digits = Brazilian
  if (digits.length === 10 || digits.length === 11) return `55${digits}`;
  return digits;
}

/**
 * Formas em que o mesmo número pode estar gravado: com e sem "+", sem o 55 e, no Brasil,
 * com e sem o nono dígito (o WhatsApp identifica muitos números sem ele).
 */
export function phoneVariants(stored: string | null | undefined): string[] {
  const wa = toWaNumber(stored);
  if (!wa) return [];
  const forms = [wa];
  if (/^55\d{2}9\d{8}$/.test(wa)) forms.push(wa.slice(0, 4) + wa.slice(5));
  else if (/^55\d{2}[6-9]\d{7}$/.test(wa)) forms.push(`${wa.slice(0, 4)}9${wa.slice(4)}`);
  return [...new Set([String(stored).trim(), ...forms.flatMap((f) => [f, `+${f}`, ...(f.startsWith("55") ? [f.slice(2)] : [])])])];
}

/** Telefone para exibição: "+55 (31) 90000-0001"; outros países: "+1 5614184138". */
export function formatPhoneDisplay(stored: string | null | undefined): string {
  const raw = String(stored ?? "").trim();
  const digits = raw.replace(/\D/g, "");
  // IDs de grupo do WhatsApp (18+ dígitos) não são telefone.
  if (!digits || digits.length > 13) return raw;
  const legacy = !raw.startsWith("+") && (digits.length === 10 || digits.length === 11);
  const br = legacy ? `55${digits}` : digits;
  if (br.startsWith("55") && (br.length === 12 || br.length === 13)) {
    const ddd = br.slice(2, 4);
    const local = br.slice(4);
    const cut = local.length - 4;
    return `+55 (${ddd}) ${local.slice(0, cut)}-${local.slice(cut)}`;
  }
  const country = detectCountry(raw.startsWith("+") ? raw : `+${digits}`);
  return country ? `+${country.dial} ${digits.slice(country.dial.length)}` : raw;
}

/** Nome para exibir: usa o telefone formatado quando o nome está vazio ou é só o número. */
export function contactDisplayName(name: string | null | undefined, phone: string | null | undefined): string {
  const n = String(name ?? "").trim();
  if (n && !/^\+?[\d\s()-]+$/.test(n)) return n;
  return formatPhoneDisplay(n || phone);
}
