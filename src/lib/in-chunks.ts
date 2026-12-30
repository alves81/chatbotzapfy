/** Com cerca de 90 ids na consulta, o cabeçalho da resposta passa do limite do nginx e vem erro 502. */
export const IDS_PER_QUERY = 50;
/** Lotes simultâneos, para uma lista de milhares não ocupar todas as conexões do banco. */
const AT_ONCE = 5;

export const chunk = <T>(list: T[], size = IDS_PER_QUERY): T[][] =>
  Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, (i + 1) * size));

type Result<T> = PromiseLike<{ data: T[] | null; error: { message: string } | null }>;

/** Consulta por lista de ids em lotes. Falha se um lote falhar: resultado pela metade pareceria verdadeiro. */
export async function inChunks<T>(ids: string[], query: (ids: string[]) => Result<T>): Promise<T[]> {
  const rows: T[] = [];
  for (const wave of chunk(chunk([...new Set(ids)]), AT_ONCE)) {
    const parts = await Promise.all(wave.map(query));
    const failed = parts.find((p) => p.error);
    if (failed) throw new Error(failed.error!.message);
    rows.push(...parts.flatMap((p) => p.data ?? []));
  }
  return rows;
}
