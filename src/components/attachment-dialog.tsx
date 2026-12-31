import { useEffect, useState } from "react";
import { FileText, Music, Video, X } from "lucide-react";
import { AudioPlayer } from "@/components/audio-player";
import { QuotePreview, type Quote } from "@/components/quote-preview";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { attachmentsTitle, type Attachment } from "@/lib/attachments";
import { keepIfDirty } from "@/lib/keep-dialog";

/** Conferência antes de enviar: um ou vários arquivos, cada um com a própria legenda. */
export function AttachmentDialog({
  items,
  sending,
  replyTo,
  onCaption,
  onRemove,
  onCancel,
  onSend,
}: {
  items: Attachment[];
  /** Posição do que está sendo enviado, ou null. */
  sending: { current: number; total: number } | null;
  replyTo: Quote | null;
  onCaption: (id: string, caption: string) => void;
  onRemove: (id: string) => void;
  onCancel: () => void;
  onSend: () => void;
}) {
  const [shownId, setShownId] = useState<string | null>(null);
  const item = items.find((i) => i.id === shownId) ?? items[0];
  // Durante o envio, a prévia acompanha o arquivo que está saindo.
  useEffect(() => { if (sending) setShownId(null); }, [sending]);
  const many = items.length > 1;

  return (
    <Dialog open={!!item} onOpenChange={(o) => { if (!o && !sending) onCancel(); }}>
      <DialogContent {...keepIfDirty(!!sending || many || items.some((i) => i.caption.trim()))}>
        <DialogHeader>
          <DialogTitle>{attachmentsTitle(items)}</DialogTitle>
        </DialogHeader>
        {replyTo && <QuotePreview quote={replyTo} prefix="Respondendo a " className="rounded-md border bg-accent px-3 py-2" />}
        {item && <Preview item={item} />}
        {item && (item.kind === "image" || item.kind === "video") && (
          <Textarea
            key={item.id}
            rows={2}
            placeholder={many ? "Legenda deste arquivo (opcional)" : "Legenda (opcional)"}
            aria-label={many ? `Legenda de ${item.file.name}` : "Legenda"}
            value={item.caption}
            disabled={!!sending}
            onChange={(e) => onCaption(item.id, e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing) return;
              e.preventDefault();
              if (!sending) onSend();
            }}
          />
        )}
        {many && (
          <ul className="flex min-w-0 gap-2 overflow-x-auto pb-1 pt-2" aria-label="Arquivos para enviar">
            {items.map((i, n) => (
              <li key={i.id} className="relative shrink-0 pr-2">
                <button
                  type="button"
                  aria-current={i.id === item?.id}
                  aria-label={`Ver ${i.file.name}, ${n + 1} de ${items.length}`}
                  title={i.file.name}
                  onClick={() => setShownId(i.id)}
                  className={`grid h-14 w-14 place-items-center overflow-hidden rounded-md border-2 bg-muted text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${i.id === item?.id ? "border-primary" : "border-transparent"}`}
                >
                  {i.kind === "image" ? (
                    <img src={i.previewUrl} alt="" className="h-full w-full object-cover" />
                  ) : i.kind === "video" ? (
                    <Video className="h-5 w-5" aria-hidden="true" />
                  ) : i.kind === "audio" ? (
                    <Music className="h-5 w-5" aria-hidden="true" />
                  ) : (
                    <FileText className="h-5 w-5" aria-hidden="true" />
                  )}
                </button>
                {!sending && (
                  <button
                    type="button"
                    aria-label={`Tirar ${i.file.name}`}
                    title="Tirar"
                    onClick={() => onRemove(i.id)}
                    className="absolute -top-2 right-0 grid h-6 w-6 place-items-center rounded-full border bg-background text-foreground shadow-sm hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onCancel} disabled={!!sending}>
            Cancelar
          </Button>
          <Button onClick={onSend} disabled={!!sending} aria-live="polite">
            {!sending ? (many ? `Enviar ${items.length}` : "Enviar") : sending.total > 1 ? `Enviando ${sending.current} de ${sending.total}…` : "Enviando…"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Preview({ item }: { item: Attachment }) {
  if (item.kind === "image") return <img src={item.previewUrl} alt="" className="max-h-72 w-full rounded object-contain" />;
  if (item.kind === "video") return <video key={item.id} src={item.previewUrl} controls className="max-h-72 w-full rounded" />;
  if (item.kind === "audio") {
    return (
      <div className="min-w-0 space-y-2 rounded border p-3">
        <p className="truncate text-sm font-medium" title={item.file.name}>{item.file.name}</p>
        <AudioPlayer key={item.id} src={item.previewUrl} />
        <p className="text-xs text-muted-foreground">O WhatsApp não aceita legenda em áudio.</p>
      </div>
    );
  }
  return (
    <div className="flex min-w-0 items-center gap-2 rounded border p-3 text-sm">
      <FileText className="h-5 w-5 shrink-0" aria-hidden="true" />
      <div className="min-w-0">
        <p className="truncate font-medium" title={item.file.name}>{item.file.name}</p>
        <p className="text-xs text-muted-foreground">{(item.file.size / 1024).toFixed(1)} KB</p>
      </div>
    </div>
  );
}
