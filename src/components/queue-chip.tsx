import { X } from "lucide-react";
import type { QueueSegment } from "@/lib/queue-filter";
import { cn } from "@/lib/utils";

type QueueLike = { name: string; color?: string | null };

/** Fila: ponto colorido + nome (a cor nunca aparece sozinha). */
export function QueueChip({ queue, className }: { queue: QueueLike; className?: string }) {
  return (
    <span className={cn("inline-flex min-w-0 items-center gap-1.5 text-xs font-medium text-foreground", className)}>
      <span
        aria-hidden="true"
        className="h-2 w-2 shrink-0 rounded-full ring-1 ring-inset ring-black/10"
        style={{ backgroundColor: queue.color || "var(--color-muted-foreground)" }}
      />
      <span className="truncate">{queue.name}</span>
    </span>
  );
}

/** Faixa com a proporção de conversas por fila; a legenda filtra a lista, e clicar de novo mostra todas. */
export function QueueFiberBar({
  segments,
  selectedId,
  onSelect,
  className,
}: {
  segments: QueueSegment[];
  selectedId: string | null;
  onSelect: (segment: QueueSegment | null) => void;
  className?: string;
}) {
  return (
    <div className={cn("space-y-1", className)}>
      <div className="flex h-1.5 gap-0.5" aria-hidden="true">
        {segments.filter((s) => s.count > 0).map((s) => (
          <span
            key={s.id}
            className={cn("rounded-full ring-1 ring-inset ring-black/10", selectedId && selectedId !== s.id && "opacity-25")}
            style={{ flexGrow: s.count, backgroundColor: s.color || "var(--color-muted-foreground)" }}
          />
        ))}
      </div>
      <div className="-mx-1.5 flex flex-wrap" role="group" aria-label="Filtrar por fila">
        {segments.map((s) => {
          const on = s.id === selectedId;
          return (
            <button
              key={s.id}
              type="button"
              aria-pressed={on}
              title={on ? "Mostrar todas as filas" : `Mostrar só ${s.name}`}
              onClick={() => onSelect(on ? null : s)}
              className={cn(
                "inline-flex min-h-6 max-w-full items-center gap-1 rounded-md px-1.5 text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                on ? "bg-foreground text-background" : "text-muted-foreground hover:bg-muted hover:text-foreground",
              )}
            >
              <QueueChip queue={s} className={cn("text-inherit", !on && "font-normal")} />
              <span className={cn("tabular-nums", !on && "text-foreground")}>{s.count}</span>
              {on && <X className="h-3 w-3 shrink-0" aria-hidden="true" />}
            </button>
          );
        })}
      </div>
    </div>
  );
}
