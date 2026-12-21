import { describe, expect, it } from "vitest";
import { splitHighlight } from "./highlight";

describe("splitHighlight", () => {
  it("marca todas as ocorrências, sem diferenciar maiúsculas", () => {
    expect(splitHighlight("Boleto pago? o BOLETO venceu", "boleto")).toEqual([
      { text: "Boleto", hit: true },
      { text: " pago? o ", hit: false },
      { text: "BOLETO", hit: true },
      { text: " venceu", hit: false },
    ]);
  });
  it("trata símbolos da busca como texto", () => {
    expect(splitHighlight("custa R$ 99,90 (à vista)", "(à vista)").filter((p) => p.hit)).toEqual([{ text: "(à vista)", hit: true }]);
  });
  it("busca curta ou sem resultado devolve o texto inteiro", () => {
    expect(splitHighlight("oi", "o")).toEqual([{ text: "oi", hit: false }]);
    expect(splitHighlight("oi", "xyz")).toEqual([{ text: "oi", hit: false }]);
  });
});
