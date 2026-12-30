import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import type { Session, User } from "@supabase/supabase-js";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { ACCESS_DISABLED_MSG, SESSION_INCOMPLETE_MSG, isAccessDisabled, isSessionIncomplete } from "@/lib/access";
import { needsCode } from "@/lib/mfa";
import { clearResume } from "@/lib/inbox-resume";
import { outbox } from "@/lib/outbox";

/** Ao sair, nada do que era do atendente fica no navegador. */
const clearInboxWork = () => {
  outbox.clear();
  clearResume();
};

export type AppRole = "super_admin" | "admin" | "supervisor" | "operator";

export type AppUser = {
  id: string;
  email: string;
  name: string;
  role: AppRole;
  company_id: string;
  is_active: boolean;
  avatar_url: string | null;
};

type AuthContextValue = {
  session: Session | null;
  user: User | null;
  profile: AppUser | null;
  loading: boolean;
  /** Senha certa, falta o código do celular. */
  codePending: boolean;
  signOut: () => Promise<void>;
  hasRole: (role: AppRole) => boolean;
  hasAnyRole: (roles: AppRole[]) => boolean;
  refresh: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

async function fetchProfile(userId: string): Promise<AppUser | null> {
  const { data, error } = await supabase
    .from("users")
    .select("id, email, name, role, company_id, is_active, avatar_url")
    .eq("id", userId)
    .maybeSingle();
  if (error || !data) return null;
  return data as AppUser;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<AppUser | null>(null);
  const [loading, setLoading] = useState(true);

  const queryClient = useQueryClient();

  const endSession = (reason: string) => {
    toast.error(reason, { id: "access-disabled" });
    setProfile(null);
    void supabase.auth.signOut({ scope: "local" }).then(clearInboxWork);
  };

  const loadProfile = async (s: Session | null) => {
    const uid = s?.user.id;
    if (!uid || needsCode(s)) {
      setProfile(null);
      return;
    }
    const p = await fetchProfile(uid);
    if (p && !p.is_active) return endSession(ACCESS_DISABLED_MSG);
    setProfile(p);
  };

  useEffect(() => {
    const { data: sub } = supabase.auth.onAuthStateChange((_event, s) => {
      setSession(s);
      // defer fetch to avoid deadlock in callback
      setTimeout(() => {
        void loadProfile(s);
      }, 0);
    });

    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      loadProfile(data.session).finally(() => setLoading(false));
    });

    return () => sub.subscription.unsubscribe();
  }, []);

  // Com o sistema aberto, a primeira consulta recusada encerra a sessão.
  useEffect(
    () =>
      queryClient.getQueryCache().subscribe((event) => {
        if (event.type !== "updated" || event.action.type !== "failed") return;
        if (isAccessDisabled(event.action.error)) endSession(ACCESS_DISABLED_MSG);
        else if (isSessionIncomplete(event.action.error)) endSession(SESSION_INCOMPLETE_MSG);
      }),
    [queryClient],
  );

  const value: AuthContextValue = {
    session,
    user: session?.user ?? null,
    profile,
    loading,
    codePending: needsCode(session),
    signOut: async () => {
      await supabase.auth.signOut();
      setProfile(null);
      clearInboxWork();
    },
    hasRole: (role) => profile?.role === role,
    hasAnyRole: (roles) => !!profile && roles.includes(profile.role),
    refresh: async () => {
      if (session) await loadProfile(session);
    },
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
