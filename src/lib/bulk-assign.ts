export type TransferKind = "user" | "queue";
export type Moved = { id: string; from: string | null };

/** Nota interna da transferência em massa, no mesmo texto da transferência de uma conversa só. */
export function transferNote(a: { by: string; kind: TransferKind; from: string | null; to: string; comment?: string }) {
  const [label, none] = a.kind === "user" ? ["Responsável", "ninguém"] : ["Fila", "sem fila"];
  const reason = a.comment?.trim();
  return `Conversa transferida por ${a.by}. ${label}: ${a.from ?? none} → ${a.to}${reason ? `\nMotivo: ${reason}` : ""}`;
}

/** Quem volta para onde, para desfazer com uma consulta por origem. */
export function byOrigin(moved: Moved[]): [string | null, string[]][] {
  const groups = new Map<string | null, string[]>();
  for (const m of moved) groups.set(m.from, [...(groups.get(m.from) ?? []), m.id]);
  return [...groups];
}
