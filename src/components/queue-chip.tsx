import { cn } from "@/lib/utils";

type QueueLike = { name: string; color?: string | null };

/** Fila como um tubo colorido do código de fibras, sempre com o nome escrito. */
export function QueueChip({ queue, className }: { queue: QueueLike; className?: string }) {
  return (
    <span className={cn("inline-flex min-w-0 items-center gap-1.5 text-xs font-medium text-foreground", className)}>
      <span
        aria-hidden="true"
        className="h-2 w-3.5 shrink-0 rounded-full ring-1 ring-inset ring-black/10"
        style={{ backgroundColor: queue.color || "var(--color-muted-foreground)" }}
      />
      <span className="truncate">{queue.name}</span>
    </span>
  );
}

/** Faixa segmentada com a proporção de conversas por fila, como fibras dentro de um tubo. */
export function QueueFiberBar({
  segments,
  className,
}: {
  segments: { id: string; name: string; color?: string | null; count: number }[];
  className?: string;
}) {
  const shown = segments.filter((s) => s.count > 0);
  const total = shown.reduce((a, s) => a + s.count, 0);
  if (!total) return null;
  return (
    <div className={cn("space-y-1.5", className)}>
      <div className="flex h-1.5 gap-0.5" role="img" aria-label={shown.map((s) => `${s.name}: ${s.count}`).join(", ")}>
        {shown.map((s) => (
          <span
            key={s.id}
            className="rounded-full ring-1 ring-inset ring-black/10"
            style={{ flexGrow: s.count, backgroundColor: s.color || "var(--color-muted-foreground)" }}
          />
        ))}
      </div>
      <div className="flex flex-wrap gap-x-3 gap-y-1">
        {shown.map((s) => (
          <span key={s.id} className="inline-flex items-center gap-1 text-xs text-muted-foreground">
            <QueueChip queue={s} className="font-normal text-muted-foreground" />
            <span className="tabular-nums text-foreground">{s.count}</span>
          </span>
        ))}
      </div>
    </div>
  );
}
