import { matchesSearch } from "@/lib/conv-search";

export type ForwardTarget = { id: string; name: string | null; phone: string };
type Conv = {
  contact_id: string | null;
  instance_id: string | null;
  contacts: { name: string | null; phone: string | null } | null;
};

/** Contatos das conversas do número escolhido, da mais recente para a mais antiga, sem repetir. */
export function recentTargets(convs: Conv[], instanceId: string, excludeContactId: string | null): ForwardTarget[] {
  const byId = new Map<string, ForwardTarget>();
  for (const c of convs) {
    if (c.instance_id !== instanceId || !c.contact_id || !c.contacts?.phone) continue;
    if (c.contact_id === excludeContactId || byId.has(c.contact_id)) continue;
    byId.set(c.contact_id, { id: c.contact_id, name: c.contacts.name, phone: c.contacts.phone });
  }
  return [...byId.values()];
}

/** Resultado da busca: primeiro quem já tem conversa, depois os demais contatos. */
export function searchTargets(recent: ForwardTarget[], contacts: ForwardTarget[], query: string): ForwardTarget[] {
  const hits = recent.filter((t) => matchesSearch(t, query));
  const seen = new Set(hits.map((t) => t.id));
  return [...hits, ...contacts.filter((t) => !seen.has(t.id))];
}

/** O telefone é gravado só com números: "(38) 99999-0001" precisa ir sem a formatação. */
export function contactQuery(query: string): string {
  const digits = query.replace(/\D/g, "");
  return digits.length >= 3 && /^[\d\s()+.-]+$/.test(query) ? digits : query.trim();
}
