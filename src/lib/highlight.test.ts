import { describe, expect, it } from "vitest";
import { searchExcerpt, splitHighlight } from "./highlight";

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

describe("searchExcerpt", () => {
  it("texto curto fica inteiro; longo começa perto do que bateu", () => {
    expect(searchExcerpt(["quero o boleto"], "boleto")).toBe("quero o boleto");
    expect(searchExcerpt(["bom dia, tudo bem com vocês? preciso da segunda via do boleto de maio"], "boleto")).toBe("…via do boleto de maio");
  });
  it("usa a transcrição quando o texto não bate e junta quebras de linha", () => {
    expect(searchExcerpt(["[audio]", "a luz\n\nvermelha"], "vermelha")).toBe("a luz vermelha");
  });
  it("sem ocorrência exata, devolve o começo", () => {
    expect(searchExcerpt([null, "100% ok"], "100_ ok")).toBe("100% ok");
    expect(searchExcerpt([null], "x")).toBe("");
  });
});
