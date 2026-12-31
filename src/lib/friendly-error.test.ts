import { describe, expect, it } from "vitest";
import { friendlyError } from "./friendly-error";

describe("friendlyError", () => {
  it("traduz erros conhecidos do Supabase e da rede", () => {
    expect(friendlyError({ message: "Invalid login credentials" }, "x")).toMatch(/E-mail ou senha incorretos/);
    expect(friendlyError(new TypeError("Failed to fetch"), "x")).toMatch(/Sem conexão/);
    expect(friendlyError({ message: "duplicate key value violates unique constraint" }, "x")).toMatch(/Já existe/);
  });
  it("mantém mensagens já em português", () => {
    expect(friendlyError(new Error("Instância não encontrada"), "x")).toBe("Instância não encontrada");
  });
  it("não mostra o JSON da validação do servidor", () => {
    const big = JSON.stringify([{ origin: "string", code: "too_big", maximum: 4000, inclusive: true, path: ["text"], message: "Too big" }], null, 2);
    expect(friendlyError(new Error(big), "Falha ao enviar")).toBe("Texto longo demais. O limite é de 4.000 caracteres.");
    const other = JSON.stringify([{ code: "invalid_format", format: "uuid", path: ["id"], message: "Invalid UUID" }], null, 2);
    expect(friendlyError(new Error(other), "Falha ao enviar")).toBe("Falha ao enviar");
  });
  it("usa o texto padrão para erro técnico desconhecido ou vazio", () => {
    expect(friendlyError(new Error("Cannot read properties of undefined"), "Falha ao salvar")).toBe("Falha ao salvar");
    expect(friendlyError(null, "Falha ao salvar")).toBe("Falha ao salvar");
  });
});
