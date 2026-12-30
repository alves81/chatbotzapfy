import { describe, expect, it, vi } from "vitest";
import { inChunks, IDS_PER_QUERY } from "./in-chunks";

const ids = Array.from({ length: 120 }, (_, i) => String(i));

describe("inChunks", () => {
  it("divide a lista, junta tudo e não repete id", async () => {
    const query = vi.fn(async (part: string[]) => ({ data: part.map((id) => ({ id })), error: null }));
    const rows = await inChunks([...ids, "0", "1"], query);
    expect(query).toHaveBeenCalledTimes(3);
    expect(Math.max(...query.mock.calls.map(([p]) => p.length))).toBe(IDS_PER_QUERY);
    expect(rows.map((r) => r.id)).toEqual(ids);
  });
  it("lista vazia não consulta", async () => {
    const query = vi.fn();
    expect(await inChunks([], query)).toEqual([]);
    expect(query).not.toHaveBeenCalled();
  });
  it("um lote com erro não vira resultado pela metade", async () => {
    await expect(
      inChunks(ids, async (part) => (part.includes("60") ? { data: null, error: { message: "502" } } : { data: part, error: null })),
    ).rejects.toThrow("502");
  });
});
