import { describe, expect, it } from "vitest";
import { micErrorText } from "./mic-error";

const err = (name: string, message = "") => Object.assign(new Error(message), { name });

describe("micErrorText", () => {
  it("explica como liberar no navegador, sem culpar o administrador", () => {
    const r = micErrorText(err("NotAllowedError", "Permission denied"));
    expect(r.title).toMatch(/navegador está bloqueando/);
    expect(`${r.title} ${r.help}`).not.toMatch(/administrador/);
  });
  it("separa o bloqueio do sistema, a falta e o uso por outro programa", () => {
    expect(micErrorText(err("NotAllowedError", "Permission denied by system")).title).toMatch(/computador/);
    expect(micErrorText(err("NotFoundError")).title).toMatch(/Nenhum microfone/);
    expect(micErrorText(err("NotReadableError")).title).toMatch(/ocupado/);
  });
  it("tem texto para qualquer outro caso", () => {
    expect(micErrorText(new TypeError("Cannot read properties of undefined")).title).toMatch(/Não foi possível/);
    expect(micErrorText(null).title).toMatch(/Não foi possível/);
  });
});
