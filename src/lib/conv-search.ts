/** Sem acento e sem maiúscula: "joao" encontra "João". */
const plain = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** Nome, telefone (com ou sem formatação) ou última mensagem contém o que foi digitado. */
export function matchesSearch(
  row: { name?: string | null; phone?: string | null; lastMessage?: string | null },
  query: string,
): boolean {
  const term = plain(query.trim());
  if (!term) return true;
  if ([row.name, row.phone, row.lastMessage].some((v) => plain(v ?? "").includes(term))) return true;
  const digits = term.replace(/\D/g, "");
  return digits.length >= 3 && /^[\d\s()+.-]+$/.test(term) && (row.phone ?? "").replace(/\D/g, "").includes(digits);
}

/** Quantas mensagens do cliente chegaram depois da última que o atendente viu. */
export function countNewAfter(messages: { id: string; fromMe: boolean }[], seenId: string | null): number {
  const i = messages.findIndex((m) => m.id === seenId);
  return i < 0 ? 0 : messages.slice(i + 1).filter((m) => !m.fromMe).length;
}

/** Contagem das abas a partir das próprias linhas (resultados da busca). */
export function countByStatus(rows: { status: string | null }[]) {
  const n = (s: string) => rows.filter((r) => r.status === s).length;
  return { open: n("open"), pending: n("pending"), closed: n("closed"), all: rows.length };
}
