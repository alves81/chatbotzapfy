import { useEffect, useRef, useState, type ReactNode } from "react";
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
  lead,
  className,
}: {
  segments: QueueSegment[];
  selectedId: string | null;
  onSelect: (segment: QueueSegment | null) => void;
  /** Outro filtro, antes das filas, na mesma linha. */
  lead?: ReactNode;
  className?: string;
}) {
  const rowRef = useRef<HTMLDivElement>(null);
  const [more, setMore] = useState(false);
  // Uma linha só: as filas que não cabem ficam à direita, ao rolar, com o fim esmaecido.
  useEffect(() => {
    const row = rowRef.current;
    if (!row) return;
    const measure = () => setMore(row.scrollWidth - row.scrollLeft - row.clientWidth > 4);
    const wheel = (e: WheelEvent) => {
      if (e.deltaX || row.scrollWidth <= row.clientWidth) return;
      e.preventDefault();
      row.scrollLeft += e.deltaY;
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(row);
    row.addEventListener("scroll", measure);
    row.addEventListener("wheel", wheel, { passive: false });
    return () => {
      observer.disconnect();
      row.removeEventListener("scroll", measure);
      row.removeEventListener("wheel", wheel);
    };
  }, [segments]);
  useEffect(() => {
    rowRef.current?.querySelector('[aria-pressed="true"]')?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [selectedId]);
  return (
    <div className={cn("space-y-1.5", className)}>
      <div className="flex h-1.5 gap-0.5" aria-hidden="true">
        {segments.filter((s) => s.count > 0).map((s) => (
          <span
            key={s.id}
            className={cn("rounded-full ring-1 ring-inset ring-black/10", selectedId && selectedId !== s.id && "opacity-25")}
            style={{ flexGrow: s.count, backgroundColor: s.color || "var(--color-muted-foreground)" }}
          />
        ))}
      </div>
      <div className="flex items-center gap-1">
      {lead}
      <div
        ref={rowRef}
        className={cn(
          "-mr-1.5 flex min-w-0 flex-1 overflow-x-auto py-0.5 [scrollbar-width:none]",
          !lead && "-ml-1.5",
          more && "[mask-image:linear-gradient(to_right,black_calc(100%-2rem),transparent)]",
        )}
        role="group"
        aria-label="Filtrar por fila"
      >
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
                "inline-flex min-h-6 max-w-full shrink-0 items-center gap-1 rounded-md px-1.5 text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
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
    </div>
  );
}
