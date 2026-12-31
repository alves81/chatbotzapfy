import { describe, expect, it } from "vitest";
import { canClaim, canStart, claimsOnReopen, claimsOnReply, reopenHint, reopensOnReply } from "./claim";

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
  it("inicia só a pendente que já é da pessoa", () => {
    expect(canStart(c("pending", "eu"), "eu")).toBe(true);
    expect(canStart(c("pending", "ana"), "eu")).toBe(false);
    expect(canStart(c("pending"), "eu")).toBe(false);
    expect(canStart(c("open", "eu"), "eu")).toBe(false);
    expect(canStart(c("pending", null), undefined)).toBe(false);
  });
  it("responder só pega a pendente sem dono", () => {
    expect(claimsOnReply(c("pending"))).toBe(true);
    expect(claimsOnReply(c("open"))).toBe(false);
    expect(claimsOnReply(c("pending", "ana"))).toBe(false);
    expect(claimsOnReply(c("pending", null, true))).toBe(false);
  });
  it("responder a uma fechada reabre e só muda o responsável se não houver um", () => {
    expect(reopensOnReply(c("closed", "ana"))).toBe(true);
    expect(reopensOnReply(c("open"))).toBe(false);
    expect(claimsOnReopen(c("closed"))).toBe(true);
    expect(claimsOnReopen(c("closed", "ana"))).toBe(false);
    expect(claimsOnReopen(c("closed", null, true))).toBe(false);
    expect(claimsOnReopen(c("pending"))).toBe(false);
  });
  it("a faixa diz com quem a conversa fica", () => {
    expect(reopenHint(c("closed"), "eu", undefined)).toContain("você como responsável");
    expect(reopenHint(c("closed", "ana"), "eu", "Ana")).toContain("continua com Ana");
    expect(reopenHint(c("closed", "eu"), "eu", "Eu")).toBe("Enviar uma mensagem reabre a conversa.");
    expect(reopenHint(c("closed", null, true), "eu", undefined)).toBe("Enviar uma mensagem reabre a conversa.");
  });
});
