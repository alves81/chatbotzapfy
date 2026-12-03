import { useEffect, useSyncExternalStore } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";

export type CompanyAlert = { id: string; company_id: string; conversation_id: string; kind: "new" | "closed"; at: string };

let alerts: CompanyAlert[] = [];
let unread = 0;
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());
const subscribe = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };

export function pushAlert(a: Omit<CompanyAlert, "id" | "at">) {
  alerts = [{ ...a, id: crypto.randomUUID(), at: new Date().toISOString() }, ...alerts].slice(0, 50);
  unread++;
  emit();
}
export function markAlertsRead() { if (unread) { unread = 0; emit(); } }
export function useCompanyAlerts() {
  const list = useSyncExternalStore(subscribe, () => alerts, () => alerts);
  const count = useSyncExternalStore(subscribe, () => unread, () => 0);
  return { alerts: list, unread: count };
}

/** Listens for conversations arriving or closing; mount once (in the sidebar). */
export function useCompanyAlertsListener(enabled: boolean) {
  useEffect(() => {
    if (!enabled) return;
    const ch = supabase
      .channel("company-alerts")
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "conversations" }, (p: any) => {
        pushAlert({ company_id: p.new.company_id, conversation_id: p.new.id, kind: "new" });
        toast.info("Nova conversa chegou no Atendimento");
      })
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "conversations" }, (p: any) => {
        const was = p.old?.status, now = p.new?.status;
        if (now === "closed" && was !== "closed") {
          pushAlert({ company_id: p.new.company_id, conversation_id: p.new.id, kind: "closed" });
          toast("Uma conversa foi fechada");
        } else if (was === "closed" && now === "pending") {
          pushAlert({ company_id: p.new.company_id, conversation_id: p.new.id, kind: "new" });
          toast.info("Conversa fechada voltou a receber mensagem");
        }
      })
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [enabled]);
}
