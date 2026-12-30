/** Guarda um valor por conversa (rascunho, nota, citação). Vazio apaga a entrada. */
export function withEntry<T>(map: Record<string, T>, id: string, value: T | null): Record<string, T> {
  if (value === null || value === "") {
    if (!(id in map)) return map;
    const { [id]: _removed, ...rest } = map;
    return rest;
  }
  return map[id] === value ? map : { ...map, [id]: value };
}
