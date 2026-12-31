import { describe, expect, it } from "vitest";
import { attachmentsTitle, MAX_FILE_BYTES, selectFiles } from "./attachments";

const f = (name: string, size = 10) => ({ name, size });

describe("anexos", () => {
  it("aceita vários, na ordem em que vieram", () => {
    expect(selectFiles([f("a"), f("b")])).toEqual({ accepted: [f("a"), f("b")], warnings: [] });
  });
  it("tira só os grandes demais e diz quais", () => {
    const r = selectFiles([f("a"), f("filme.mp4", MAX_FILE_BYTES + 1)]);
    expect(r.accepted).toEqual([f("a")]);
    expect(r.warnings).toEqual(['"filme.mp4" tem mais de 50 MB e ficou de fora.']);
  });
  it("para em 10 e avisa", () => {
    const r = selectFiles(Array.from({ length: 12 }, (_, i) => f(`${i}`)));
    expect(r.accepted).toHaveLength(10);
    expect(r.warnings[0]).toMatch(/10 primeiros de 12/);
  });
  it("título diz o tipo de um arquivo ou a quantidade", () => {
    expect(attachmentsTitle([{ kind: "image" }])).toBe("Enviar imagem");
    expect(attachmentsTitle([{ kind: "image" }, { kind: "document" }])).toBe("Enviar 2 arquivos");
  });
});
