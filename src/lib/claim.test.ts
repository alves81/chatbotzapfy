import { describe, expect, it } from "vitest";
import { canClaim, claimsOnReply } from "./claim";

const c = (status: string, assigned_user_id: string | null = null, is_group = false) => ({ status, assigned_user_id, is_group });

describe("pegar atendimento", () => {
  it("vale para toda conversa sem dono, menos as fechadas", () => {
    expect(canClaim(c("pending"))).toBe(true);
    expect(canClaim(c("open"))).toBe(true);
    expect(canClaim(c("closed"))).toBe(false);
    expect(canClaim(c("open", "ana"))).toBe(false);
    expect(canClaim(undefined)).toBe(false);
  });
  it("grupo aberto fica sem dono normalmente", () => {
    expect(canClaim(c("open", null, true))).toBe(false);
    expect(canClaim(c("pending", null, true))).toBe(true);
  });
  it("responder só pega a pendente sem dono", () => {
    expect(claimsOnReply(c("pending"))).toBe(true);
    expect(claimsOnReply(c("open"))).toBe(false);
    expect(claimsOnReply(c("pending", "ana"))).toBe(false);
    expect(claimsOnReply(c("pending", null, true))).toBe(false);
  });
});
