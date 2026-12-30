import { PENDING_COLOR } from "@/lib/labels";
import { Link, useRouterState } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Bell, Inbox, KanbanSquare, Menu, Users } from "lucide-react";
import { useSidebar } from "@/components/ui/sidebar";
import { conversationStatusCounts } from "@/lib/inbox.functions";
import { listNotifications } from "@/lib/team-insights.functions";
import { useShowGroups } from "@/lib/show-groups";
import { cn } from "@/lib/utils";

const ITEMS = [
  { title: "Atender", url: "/conversations", icon: Inbox, badge: "pending" },
  { title: "Contatos", url: "/contacts", icon: Users },
  { title: "Funil", url: "/pipeline", icon: KanbanSquare },
  { title: "Avisos", url: "/notifications", icon: Bell, badge: "unread" },
] as const;

const itemClass =
  "relative flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 text-xs text-muted-foreground focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring";

/** Barra inferior do celular: as telas do dia a dia do atendente; o resto fica em "Menu". */
export function MobileNav() {
  const pathname = useRouterState({ select: (r) => r.location.pathname });
  const { setOpenMobile } = useSidebar();
  // Mesmas chaves do app-sidebar: no celular o menu lateral fechado não é montado, então a barra alimenta os contadores.
  const countsFn = useServerFn(conversationStatusCounts);
  const notifFn = useServerFn(listNotifications);
  const showGroups = useShowGroups();
  const { data: counts } = useQuery({
    queryKey: ["inbox-counts", "sidebar"],
    queryFn: () => countsFn({ data: {} }),
    refetchInterval: 60000,
  });
  const { data: notif } = useQuery({
    queryKey: ["notifications", "badge", showGroups],
    queryFn: () => notifFn({ data: { only_unread: true, limit: 200, show_groups: showGroups } }),
    refetchInterval: 60000,
  });
  const badges = { pending: (counts as any)?.pending ?? 0, unread: notif?.unread ?? 0 };

  return (
    <nav
      aria-label="Navegação principal"
      className="fixed inset-x-0 bottom-0 z-30 flex border-t bg-background pb-[env(safe-area-inset-bottom)] md:hidden"
    >
      {ITEMS.map((item) => {
        const active = pathname.startsWith(item.url);
        const count = "badge" in item ? badges[item.badge] : 0;
        return (
          <Link
            key={item.url}
            to={item.url}
            aria-current={active ? "page" : undefined}
            className={cn(itemClass, active && "font-semibold text-primary")}
          >
            <span className="relative">
              <item.icon className="h-5 w-5" aria-hidden />
              {count > 0 && (
                <span className={`absolute -top-1.5 left-3 rounded-full px-1.5 text-xs font-semibold leading-4 tabular-nums ${"badge" in item && item.badge === "pending" ? PENDING_COLOR : "bg-destructive text-destructive-foreground"}`}>
                  {count > 99 ? "99+" : count}
                  <span className="sr-only">{"badge" in item && item.badge === "pending" ? " pendentes" : " não lidas"}</span>
                </span>
              )}
            </span>
            {item.title}
          </Link>
        );
      })}
      <button type="button" onClick={() => setOpenMobile(true)} className={itemClass}>
        <Menu className="h-5 w-5" aria-hidden />
        Menu
      </button>
    </nav>
  );
}
