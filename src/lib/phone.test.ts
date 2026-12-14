import { describe, expect, it } from "vitest";
import { contactDisplayName, formatPhoneDisplay, phoneKey, phoneVariants, pickByPhone, toWaNumber } from "./phone";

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

describe("phoneVariants", () => {
  it("cobre +, 55 e nono dígito", () => {
    const v = phoneVariants("+5533999990000");
    expect(v).toEqual(expect.arrayContaining(["+5533999990000", "5533999990000", "33999990000", "553399990000", "3399990000"]));
    expect(phoneVariants("553399990000")).toContain("5533999990000");
  });
  it("não inventa nono dígito em telefone fixo nem em outro país", () => {
    expect(phoneVariants("553332710000")).not.toContain("5533932710000");
    expect(phoneVariants("+15614184138")).toEqual(["+15614184138", "15614184138"]);
    expect(phoneVariants("")).toEqual([]);
  });
});

describe("phoneKey e pickByPhone", () => {
  it("dá a mesma chave para todos os formatos do número", () => {
    for (const p of ["+5533999990000", "5533999990000", "33999990000", "553399990000", "+553399990000", "3399990000"]) {
      expect(phoneKey(p)).toBe("553399990000");
      for (const v of phoneVariants(p)) expect(phoneKey(v)).toBe("553399990000");
    }
  });
  it("não confunde números diferentes, fixos, outros países e grupos", () => {
    expect(phoneKey("553332710000")).toBe("553332710000");
    expect(phoneKey("+15614184138")).toBe("15614184138");
    expect(phoneKey("5533999990001")).not.toBe(phoneKey("5533999990000"));
    expect(phoneKey("120363407485857714@g.us")).toBe("120363407485857714@g.us");
    expect(phoneVariants("120363407485857714@g.us")).toEqual(["120363407485857714@g.us"]);
  });
  it("prefere o telefone idêntico", () => {
    const rows = [{ phone: "+5533999990000" }, { phone: "553399990000" }];
    expect(pickByPhone(rows, "553399990000")).toBe(rows[1]);
    expect(pickByPhone(rows, "33999990000")).toBe(rows[0]);
    expect(pickByPhone([], "1")).toBeNull();
  });
});

it("mantém o id do grupo inteiro ao enviar", () => {
  expect(toWaNumber("553387271847-1542054674@g.us")).toBe("553387271847-1542054674@g.us");
  expect(toWaNumber("120363423632755198@g.us")).toBe("120363423632755198@g.us");
});
