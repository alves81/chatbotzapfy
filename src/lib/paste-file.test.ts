import { describe, expect, it } from "vitest";
import { hasFolder, kindOfFile, pastedFiles } from "./paste-file";

const png = new File(["x"], "image.png", { type: "image/png" });
const area = (files: File[], text = "") => ({ files, getData: (t: string) => (t === "text/plain" ? text : "") });

describe("colar arquivo", () => {
  it("reconhece o tipo de envio", () => {
    expect(["image/png", "image/svg+xml", "video/mp4", "audio/ogg", "application/pdf", ""].map(kindOfFile)).toEqual([
      "image", "document", "video", "audio", "document", "document",
    ]);
  });
  it("pega a imagem copiada", () => {
    expect(pastedFiles(area([png]))).toEqual([png]);
  });
  it("reconhece pasta arrastada", () => {
    const item = (isDirectory: boolean) => ({ kind: "file", webkitGetAsEntry: () => ({ isDirectory }) });
    expect(hasFolder([item(false), item(true)])).toBe(true);
    expect(hasFolder([item(false), { kind: "string" }])).toBe(false);
  });
  it("deixa o texto ser colado normalmente", () => {
    expect(pastedFiles(area([], "oi"))).toEqual([]);
    expect(pastedFiles(area([png], "A1\tB1"))).toEqual([]);
    expect(pastedFiles(null)).toEqual([]);
  });
});
