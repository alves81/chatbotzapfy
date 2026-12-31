import { describe, expect, it } from "vitest";
import { byOrigin, transferNote } from "./bulk-assign";

describe("transferNote", () => {
  it("diz de quem para quem, com o motivo", () => {
    expect(transferNote({ by: "Ana", kind: "user", from: "Pedro", to: "Carla", comment: " queda de rede " })).toBe(
      "Conversa transferida por Ana. Responsável: Pedro → Carla\nMotivo: queda de rede",
    );
  });
  it("mostra quando não havia responsável ou fila", () => {
    expect(transferNote({ by: "Ana", kind: "user", from: null, to: "Carla" })).toBe("Conversa transferida por Ana. Responsável: ninguém → Carla");
    expect(transferNote({ by: "Ana", kind: "queue", from: null, to: "Suporte", comment: " " })).toBe("Conversa transferida por Ana. Fila: sem fila → Suporte");
  });
});

describe("byOrigin", () => {
  it("junta as conversas pela origem, inclusive as que não tinham", () => {
    expect(byOrigin([{ id: "1", from: "a" }, { id: "2", from: null }, { id: "3", from: "a" }])).toEqual([["a", ["1", "3"]], [null, ["2"]]]);
  });
});
