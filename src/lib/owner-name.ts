/**
 * Nome curto de cada atendente para a lista: o primeiro nome; se ele se repete na equipe,
 * o último; se ainda repete, o nome inteiro.
 */
export function shortNames(users: { id: string; name: string | null }[]): Map<string, string> {
  const words = users.map((u) => ({ id: u.id, w: (u.name ?? "").trim().split(/\s+/).filter(Boolean) }));
  const count = (pick: (w: string[]) => string | undefined) => {
    const n = new Map<string, number>();
    for (const { w } of words) {
      const k = pick(w)?.toLocaleLowerCase("pt-BR");
      if (k) n.set(k, (n.get(k) ?? 0) + 1);
    }
    return (v: string | undefined) => !!v && n.get(v.toLocaleLowerCase("pt-BR")) === 1;
  };
  const uniqueFirst = count((w) => w[0]);
  const uniqueLast = count((w) => w.at(-1));
  return new Map(
    words.map(({ id, w }) => [id, uniqueFirst(w[0]) ? w[0] : uniqueLast(w.at(-1)) ? w.at(-1)! : w.join(" ") || "Sem nome"]),
  );
}
