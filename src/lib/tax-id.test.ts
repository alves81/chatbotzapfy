import { describe, expect, it } from "vitest";
import { formatTaxId } from "./tax-id";

describe("formatTaxId", () => {
  it("formata CPF e CNPJ, com ou sem pontuação", () => {
    expect(formatTaxId("11122233344")).toBe("111.222.333-44");
    expect(formatTaxId("111.222.333-44")).toBe("111.222.333-44");
    expect(formatTaxId("11222333000144")).toBe("11.222.333/0001-44");
  });
  it("não mexe no que não reconhece", () => {
    expect(formatTaxId(" 12345 ")).toBe("12345");
    expect(formatTaxId("isento")).toBe("isento");
  });
});
