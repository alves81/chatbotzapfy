/** Com cerca de 90 ids na consulta, o cabeçalho da resposta passa do limite do nginx e vem erro 502. */
export const IDS_PER_QUERY = 50;

export const chunk = <T>(list: T[], size = IDS_PER_QUERY): T[][] =>
  Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, (i + 1) * size));

type Result<T> = PromiseLike<{ data: T[] | null; error: { message: string } | null }>;

/** Consulta por lista de ids em lotes. Falha se um lote falhar: resultado pela metade pareceria verdadeiro. */
export async function inChunks<T>(ids: string[], query: (ids: string[]) => Result<T>): Promise<T[]> {
  const parts = await Promise.all(chunk([...new Set(ids)]).map(query));
  const failed = parts.find((p) => p.error);
  if (failed) throw new Error(failed.error!.message);
  return parts.flatMap((p) => p.data ?? []);
}
