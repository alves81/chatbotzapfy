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

/** Trecho em volta da primeira ocorrência, no texto que a contém. Começa perto dela para caber numa linha da lista. */
export function searchExcerpt(texts: (string | null | undefined)[], term: string): string {
  const flat = texts.map((t) => (t ?? "").replace(/\s+/g, " ").trim()).filter(Boolean);
  for (const text of flat) {
    const parts = splitHighlight(text, term);
    const i = parts.findIndex((p) => p.hit);
    if (i < 0) continue;
    const before = i ? parts[0].text : "";
    // Duas palavras antes dão contexto sem empurrar o achado para fora da linha.
    const lead = before.length > 18 ? `…${before.split(" ").slice(-3).join(" ").slice(-24)}` : before;
    return (lead + text.slice(before.length)).slice(0, 160);
  }
  return (flat[0] ?? "").slice(0, 160);
}
