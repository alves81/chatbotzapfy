import { describe, expect, it } from "vitest";
import { contactDisplayName, formatPhoneDisplay } from "./phone";

describe("formatPhoneDisplay", () => {
  it("formata celular e fixo do Brasil com e sem DDI", () => {
    expect(formatPhoneDisplay("5531900000001")).toBe("+55 (31) 90000-0001");
    expect(formatPhoneDisplay("+553132221111")).toBe("+55 (31) 3222-1111");
    expect(formatPhoneDisplay("31987654321")).toBe("+55 (31) 98765-4321");
  });
  it("mantém outros países com o DDI separado", () => {
    expect(formatPhoneDisplay("+15614184138")).toBe("+1 5614184138");
  });
  it("devolve o valor original quando não há dígitos", () => {
    expect(formatPhoneDisplay("")).toBe("");
    expect(formatPhoneDisplay(null)).toBe("");
    expect(formatPhoneDisplay("grupo")).toBe("grupo");
    expect(formatPhoneDisplay("120363042211155")).toBe("120363042211155");
  });
});

import { plural } from "./utils";

describe("plural", () => {
  it("usa singular só para 1", () => {
    expect(plural(1, "erro", "erros")).toBe("1 erro");
    expect(plural(0, "erro", "erros")).toBe("0 erros");
    expect(plural(3, "membro", "membros")).toBe("3 membros");
  });
});

describe("contactDisplayName", () => {
  it("usa o nome quando existe e o telefone formatado quando o nome é só número", () => {
    expect(contactDisplayName("Ana Paula", "5531900000001")).toBe("Ana Paula");
    expect(contactDisplayName("553384043810", "553384043810")).toBe("+55 (33) 8404-3810");
    expect(contactDisplayName(null, "5531900000001")).toBe("+55 (31) 90000-0001");
  });
});
