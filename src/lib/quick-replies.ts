export type QuickReply = { id: string; name: string; body: string };

/** Texto após "/" no início do rascunho, ou null se não é um comando de resposta rápida. */
export function quickReplyQuery(draft: string): string | null {
  const m = /^\/(\S*)$/.exec(draft);
  return m ? m[1].toLowerCase() : null;
}

const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

export function filterQuickReplies(list: QuickReply[], query: string, limit = 50): QuickReply[] {
  const q = norm(query);
  const starts = list.filter((r) => norm(r.name).startsWith(q));
  const contains = list.filter((r) => !starts.includes(r) && (norm(r.name).includes(q) || norm(r.body).includes(q)));
  return [...starts, ...contains].slice(0, limit);
}

/** Preenche {{nome}} com o primeiro nome do contato (vazio se não houver nome). */
export function fillQuickReply(body: string, contactName: string | null | undefined): string {
  const first = (contactName ?? "").trim().split(/\s+/)[0] ?? "";
  return body.replaceAll("{{nome}}", first).replace(/\s+([,!.?])/g, "$1");
}
