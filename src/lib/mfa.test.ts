import { describe, expect, it, vi } from "vitest";

vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
import { needsCode } from "./mfa";
import { friendlyError } from "./friendly-error";

const token = (claims: object) => `x.${Buffer.from(JSON.stringify(claims)).toString("base64url")}.y`;
const session = (aal: string | undefined, ...status: string[]) => ({
  access_token: token({ aal, nome: "João ÿ?>" }),
  user: { factors: status.map((s) => ({ status: s })) },
});

describe("needsCode", () => {
  it("pede o código a quem ativou e entrou só com a senha", () => {
    expect(needsCode(session("aal1", "verified"))).toBe(true);
    expect(needsCode(session("aal1", "unverified", "verified"))).toBe(true);
  });
  it("não pede a quem já confirmou, não ativou ou parou no meio da ativação", () => {
    expect(needsCode(session("aal2", "verified"))).toBe(false);
    expect(needsCode(session("aal1"))).toBe(false);
    expect(needsCode(session("aal1", "unverified"))).toBe(false);
    expect(needsCode({ access_token: token({ aal: "aal1" }), user: {} })).toBe(false);
    expect(needsCode(null)).toBe(false);
  });
  it("na dúvida sobre o token, pede o código", () => {
    expect(needsCode(session(undefined, "verified"))).toBe(true);
    expect(needsCode({ access_token: "quebrado", user: { factors: [{ status: "verified" }] } })).toBe(true);
  });
});

it("explica código errado em português", () => {
  expect(friendlyError(new Error("Invalid TOTP code entered"), "x")).toMatch(/^Código incorreto/);
});
