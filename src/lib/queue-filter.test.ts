import { describe, expect, it } from "vitest";
import { filterByQueue, NO_QUEUE, queueSegments } from "./queue-filter";

const fila = (queue_id: string | null) => ({ queue_id, queues: queue_id ? { name: `Fila ${queue_id}`, color: "#111" } : null });
const rows = [fila(null), fila(null), fila(null), fila("a"), fila("b"), fila("b")];

describe("filtro por fila", () => {
  it("mostra só a fila escolhida, todas, ou as sem fila", () => {
    expect(filterByQueue(rows, "b")).toHaveLength(2);
    expect(filterByQueue(rows, NO_QUEUE)).toHaveLength(3);
    expect(filterByQueue(rows, null)).toBe(rows);
  });
  it("ordena pela quantidade e deixa 'Sem fila' por último", () => {
    expect(queueSegments(rows, null).map((s) => [s.name, s.count])).toEqual([["Fila b", 2], ["Fila a", 1], ["Sem fila", 3]]);
  });
  it("não muda a ordem quando uma fila empatada é escolhida", () => {
    const empate = [fila("b"), fila("a")];
    const ordem = (sel: string | null) => queueSegments(empate, sel ? { id: sel, name: `Fila ${sel}`, color: null } : null).map((s) => s.id);
    expect(ordem(null)).toEqual(["a", "b"]);
    expect(ordem("b")).toEqual(["a", "b"]);
  });
  it("mantém a fila escolhida na barra mesmo vazia", () => {
    expect(queueSegments([fila("a")], { id: "z", name: "Suporte", color: null })).toContainEqual({ id: "z", name: "Suporte", color: null, count: 0 });
  });
});
