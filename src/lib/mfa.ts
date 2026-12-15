import type { Session } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";

export const CODE_FALLBACK = "Não foi possível confirmar o código agora. Aguarde um minuto e tente de novo.";

type SessionLike = { access_token: string; user: { factors?: { status: string }[] } };

function tokenLevel(token: string): string | null {
  try {
    const payload = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    return JSON.parse(atob(payload)).aal ?? null;
  } catch {
    return null;
  }
}

/** Entrou só com a senha, mas a conta pede o código do celular. O banco também barra (migration 0017). */
export function needsCode(session: SessionLike | null): boolean {
  if (!session?.user.factors?.some((f) => f.status === "verified")) return false;
  return tokenLevel(session.access_token) !== "aal2";
}

export const activeFactorId = (session: Session | null): string | null =>
  session?.user.factors?.find((f) => f.status === "verified")?.id ?? null;

export async function verifyCode(factorId: string, code: string): Promise<void> {
  const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId, code });
  if (error) throw error;
}
