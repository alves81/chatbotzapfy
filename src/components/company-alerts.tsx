import { useEffect, useSyncExternalStore } from "react";
import { toast } from "sonner";
import { useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { getShowGroups } from "@/lib/show-groups";

export type CompanyAlert = { id: string; company_id: string; conversation_id: string; kind: "new" | "closed"; at: string };

let alerts: CompanyAlert[] = [];
let unread = 0;
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());
const subscribe = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };

// Conversas que o próprio usuário acabou de fechar ou reabrir: ele já viu o aviso com "Desfazer".
const ownChanges = new Map<string, number>();
export function markOwnChange(ids: string[]) {
  const until = Date.now() + 15_000;
  for (const id of ids) ownChanges.set(id, until);
}
function isOwnChange(id: string) {
  const until = ownChanges.get(id);
  if (until !== undefined && until < Date.now()) ownChanges.delete(id);
  return ownChanges.has(id);
}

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

/** Asks permission for system notifications (shown while the app is in a background tab). */
export async function enableBrowserAlerts() {
  if (typeof Notification === "undefined") { toast.error("Este navegador não suporta alertas."); return; }
  const r = await Notification.requestPermission();
  if (r === "granted") toast.success("Alertas do navegador ativados");
  else toast.error("Alertas bloqueados. Libere nas configurações do navegador.");
}

function systemAlert(title: string) {
  if (typeof document === "undefined" || !document.hidden) return;
  if (typeof Notification !== "undefined" && Notification.permission === "granted") {
    try { new Notification(title, { body: "Zapin", tag: "zapfy-conv" }); } catch { /* ignore */ }
  }
}

/** Shows the unread count in the browser tab title and app icon badge. */
export function useUnreadBadge(count: number) {
  useEffect(() => {
    const base = document.title.replace(/^\(\d+\)\s*/, "");
    document.title = count > 0 ? `(${count}) ${base}` : base;
    const n = navigator as any;
    if (count > 0) n.setAppBadge?.(count).catch?.(() => {}); else n.clearAppBadge?.().catch?.(() => {});
  }, [count]);
}

/** Listens for conversations arriving or closing; mount once (in the sidebar). */
export function useCompanyAlertsListener(enabled: boolean) {
  const qc = useQueryClient();
  useEffect(() => {
    if (!enabled) return;
    const muted = (c: any) => !!c?.is_group && !getShowGroups();
    const refresh = () => qc.invalidateQueries({ queryKey: ["notifications"] });
    const ch = supabase
      .channel("company-alerts")
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "conversations" }, (p: any) => {
        if (muted(p.new)) return;
        pushAlert({ company_id: p.new.company_id, conversation_id: p.new.id, kind: "new" });
        toast.info("Nova conversa chegou no Atendimento"); systemAlert("Nova conversa chegou"); refresh();
      })
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "conversations" }, (p: any) => {
        if (muted(p.new)) return;
        const was = p.old?.status, now = p.new?.status;
        if (now === "closed" && was !== "closed") {
          pushAlert({ company_id: p.new.company_id, conversation_id: p.new.id, kind: "closed" });
          if (!isOwnChange(p.new.id)) { toast("Uma conversa foi fechada"); systemAlert("Uma conversa foi fechada"); }
          refresh();
        } else if (was === "closed" && now === "pending" && !isOwnChange(p.new.id)) {
          pushAlert({ company_id: p.new.company_id, conversation_id: p.new.id, kind: "new" });
          toast.info("Conversa fechada voltou a receber mensagem"); systemAlert("Conversa voltou a receber mensagem"); refresh();
        }
      })
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [enabled, qc]);
}
