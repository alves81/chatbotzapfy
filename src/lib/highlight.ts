export type HighlightPart = { text: string; hit: boolean };

/** Divide o texto nos trechos que batem com a busca, sem diferenciar maiúsculas. */
export function splitHighlight(text: string, term: string): HighlightPart[] {
  const t = term.trim();
  if (!text || t.length < 2) return [{ text, hit: false }];
  const re = new RegExp(t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi");
  const parts: HighlightPart[] = [];
  let last = 0;
  for (const m of text.matchAll(re)) {
    const at = m.index ?? 0;
    if (at > last) parts.push({ text: text.slice(last, at), hit: false });
    parts.push({ text: m[0], hit: true });
    last = at + m[0].length;
  }
  if (last < text.length) parts.push({ text: text.slice(last), hit: false });
  return parts.length ? parts : [{ text, hit: false }];
}
