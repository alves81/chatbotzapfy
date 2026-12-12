import { describe, expect, it } from "vitest";
import { ACCESS_DISABLED_MSG, banDuration, isAccessDisabled } from "./access";
import { friendlyError } from "./friendly-error";

describe("usuário desativado", () => {
  it("reconhece só o erro de acesso desativado", () => {
    expect(isAccessDisabled(new Error(ACCESS_DISABLED_MSG))).toBe(true);
    expect(isAccessDisabled(new Error("Sem permissão"))).toBe(false);
    expect(isAccessDisabled(null)).toBe(false);
  });
  it("mostra a mensagem certa no login bloqueado e nas telas", () => {
    expect(friendlyError(new Error("User is banned"), "x")).toBe(ACCESS_DISABLED_MSG);
    expect(friendlyError(new Error(ACCESS_DISABLED_MSG), "x")).toBe(ACCESS_DISABLED_MSG);
  });
  it("bloqueia ao desativar e libera ao reativar", () => {
    expect(banDuration(false)).toBe("876000h");
    expect(banDuration(true)).toBe("none");
  });
});
