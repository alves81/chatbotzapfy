import { Reply } from "lucide-react";
import { mediaKind } from "@/components/last-message";
import { cn } from "@/lib/utils";

export type Quote = { type: string | null; text: string; imageUrl?: string | null; mine: boolean };

/** Mensagem citada: quem enviou, o tipo da mídia (com miniatura, se for foto) e o texto. */
export function QuotePreview({ quote, prefix = "", className }: { quote: Quote; prefix?: string; className?: string }) {
  const media = mediaKind(quote.type);
  const Icon = media?.icon;
  return (
    <div className={cn("flex min-w-0 items-center gap-2 text-xs", className)}>
      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-1 font-medium text-primary">
          <Reply className="h-3 w-3 shrink-0" aria-hidden />
          {prefix}
          {quote.mine ? (prefix ? "você" : "Você") : prefix ? "cliente" : "Cliente"}
        </p>
        <p className="line-clamp-2 text-muted-foreground dark:text-white/70">
          {Icon && <Icon className="mr-1 inline h-3.5 w-3.5 align-text-bottom" aria-hidden />}
          {media ? (quote.text ? `${media.label}: ${quote.text}` : media.label) : quote.text}
        </p>
      </div>
      {quote.imageUrl && <img src={quote.imageUrl} alt="" className="h-9 w-9 shrink-0 rounded object-cover" />}
    </div>
  );
}
