import { AlertTriangle, RotateCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { friendlyError } from "@/lib/friendly-error";
import { cn } from "@/lib/utils";

/** Falha ao carregar dados: diz o que houve e oferece tentar de novo. */
export function ErrorState({
  error,
  what,
  onRetry,
  className,
}: {
  error: unknown;
  /** O que não carregou, ex.: "as métricas". */
  what: string;
  onRetry?: () => void;
  className?: string;
}) {
  return (
    <div role="alert" className={cn("flex flex-wrap items-center gap-3 rounded-md border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm", className)}>
      <AlertTriangle className="h-4 w-4 shrink-0 text-destructive" aria-hidden="true" />
      <p className="min-w-0 flex-1">
        <span className="font-medium">Não foi possível carregar {what}.</span>{" "}
        <span className="text-muted-foreground">{friendlyError(error, "Tente de novo em instantes.")}</span>
      </p>
      {onRetry && (
        <Button size="sm" variant="outline" onClick={onRetry}>
          <RotateCw className="h-3.5 w-3.5" /> Tentar de novo
        </Button>
      )}
    </div>
  );
}
