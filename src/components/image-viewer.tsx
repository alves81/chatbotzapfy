import { useEffect, useRef, useState } from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { rememberOpener, returnFocus } from "@/lib/return-focus";
import { ChevronLeft, ChevronRight, Download, Forward, X, ZoomIn, ZoomOut } from "lucide-react";

export type ViewerImage = { id: string; src: string; caption: string | null; author: string; when: string };

const MAX_ZOOM = 5;
const FIT = { scale: 1, x: 0, y: 0 };
const BUTTON =
  "inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-white/80 transition-colors hover:bg-white/15 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white disabled:pointer-events-none disabled:opacity-30";

/** Foto em tela cheia: clique ou roda do mouse dá zoom, arrastar move, setas trocam de foto, Esc fecha. */
export function ImageViewer({
  images,
  openId,
  onOpenIdChange,
  onForward,
}: {
  images: ViewerImage[];
  openId: string | null;
  onOpenIdChange: (id: string | null) => void;
  onForward: (id: string) => void;
}) {
  const index = images.findIndex((i) => i.id === openId);
  const image = images[index];
  const [view, setView] = useState(FIT);
  const areaRef = useRef<HTMLDivElement | null>(null);
  const drag = useRef<{ x: number; y: number; moved: boolean } | null>(null);
  const thumbRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    setView(FIT);
    thumbRef.current?.scrollIntoView({ block: "nearest", inline: "center" });
  }, [openId]);

  const go = (step: number) => {
    const next = images[index + step];
    if (next) onOpenIdChange(next.id);
  };

  /** Muda o zoom mantendo parado o ponto da foto que está sob o cursor. */
  const zoomTo = (target: number, clientX?: number, clientY?: number) =>
    setView((v) => {
      const scale = Math.min(MAX_ZOOM, Math.max(1, target));
      if (scale === 1) return FIT;
      const box = areaRef.current?.getBoundingClientRect();
      const px = box && clientX !== undefined ? clientX - box.left - box.width / 2 : 0;
      const py = box && clientY !== undefined ? clientY - box.top - box.height / 2 : 0;
      const ratio = scale / v.scale;
      return { scale, x: px - (px - v.x) * ratio, y: py - (py - v.y) * ratio };
    });

  return (
    <DialogPrimitive.Root open={!!image} onOpenChange={(o) => !o && onOpenIdChange(null)}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/90" />
        <DialogPrimitive.Content
          onOpenAutoFocus={(e) => rememberOpener(e.currentTarget as Element)}
          onCloseAutoFocus={(e) => returnFocus(e.currentTarget as Element, e)}
          aria-describedby={undefined}
          className="fixed inset-0 z-50 flex flex-col text-white outline-none"
          onKeyDown={(e) => {
            if (e.key === "ArrowLeft") go(-1);
            else if (e.key === "ArrowRight") go(1);
            else if (e.key === "+" || e.key === "=") zoomTo(view.scale * 1.5);
            else if (e.key === "-") zoomTo(view.scale / 1.5);
            else return;
            e.preventDefault();
            e.stopPropagation();
          }}
        >
          {image && (
            <>
              <header className="flex items-center gap-1 px-3 py-2">
                <div className="min-w-0 flex-1">
                  <DialogPrimitive.Title className="truncate text-sm font-medium">{image.author}</DialogPrimitive.Title>
                  <p className="truncate text-xs text-white/70">
                    {image.when} · {index + 1} de {images.length}
                  </p>
                </div>
                <button type="button" className={BUTTON} title="Diminuir" aria-label="Diminuir" disabled={view.scale === 1} onClick={() => zoomTo(view.scale / 1.5)}>
                  <ZoomOut className="h-5 w-5" />
                </button>
                <button type="button" className={BUTTON} title="Ampliar" aria-label="Ampliar" disabled={view.scale >= MAX_ZOOM} onClick={() => zoomTo(view.scale * 1.5)}>
                  <ZoomIn className="h-5 w-5" />
                </button>
                <button type="button" className={BUTTON} title="Encaminhar" aria-label="Encaminhar" onClick={() => onForward(image.id)}>
                  <Forward className="h-5 w-5" />
                </button>
                <a className={BUTTON} title="Baixar" aria-label="Baixar" href={image.src} download target="_blank" rel="noreferrer">
                  <Download className="h-5 w-5" />
                </a>
                <DialogPrimitive.Close className={BUTTON} title="Fechar" aria-label="Fechar">
                  <X className="h-5 w-5" />
                </DialogPrimitive.Close>
              </header>

              <div
                ref={areaRef}
                className="relative flex min-h-0 flex-1 touch-none select-none items-center justify-center overflow-hidden"
                onClick={(e) => e.target === e.currentTarget && onOpenIdChange(null)}
                onWheel={(e) => zoomTo(view.scale * (e.deltaY < 0 ? 1.2 : 1 / 1.2), e.clientX, e.clientY)}
              >
                <img
                  key={image.id}
                  src={image.src}
                  alt={image.caption ?? "Foto"}
                  draggable={false}
                  className={`max-h-full max-w-full object-contain sm:px-16 ${view.scale > 1 ? "cursor-grab active:cursor-grabbing" : "cursor-zoom-in"}`}
                  style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.scale})` }}
                  onPointerDown={(e) => {
                    e.currentTarget.setPointerCapture(e.pointerId);
                    drag.current = { x: e.clientX, y: e.clientY, moved: false };
                  }}
                  onPointerMove={(e) => {
                    const d = drag.current;
                    if (!d) return;
                    const dx = e.clientX - d.x;
                    const dy = e.clientY - d.y;
                    if (!d.moved && Math.hypot(dx, dy) < 5) return;
                    drag.current = { x: e.clientX, y: e.clientY, moved: true };
                    setView((v) => (v.scale > 1 ? { ...v, x: v.x + dx, y: v.y + dy } : v));
                  }}
                  onPointerCancel={() => (drag.current = null)}
                  onPointerUp={(e) => {
                    const moved = drag.current?.moved;
                    drag.current = null;
                    if (!moved) zoomTo(view.scale > 1 ? 1 : 2.5, e.clientX, e.clientY);
                  }}
                />
                {index > 0 && (
                  <button type="button" className={`${BUTTON} absolute left-2 bg-black/50`} title="Foto anterior" aria-label="Foto anterior" onClick={() => go(-1)}>
                    <ChevronLeft className="h-6 w-6" />
                  </button>
                )}
                {index < images.length - 1 && (
                  <button type="button" className={`${BUTTON} absolute right-2 bg-black/50`} title="Próxima foto" aria-label="Próxima foto" onClick={() => go(1)}>
                    <ChevronRight className="h-6 w-6" />
                  </button>
                )}
              </div>

              {image.caption && (
                <p className="mx-auto max-h-24 max-w-[70ch] overflow-y-auto whitespace-pre-wrap px-4 py-2 text-center text-sm">{image.caption}</p>
              )}
              {images.length > 1 && (
                <div className="flex gap-1.5 overflow-x-auto px-3 py-2">
                  {images.map((i) => (
                    <button
                      key={i.id}
                      ref={i.id === image.id ? thumbRef : undefined}
                      type="button"
                      aria-label={`Foto de ${i.author}, ${i.when}`}
                      aria-current={i.id === image.id}
                      onClick={() => onOpenIdChange(i.id)}
                      className={`h-14 w-14 shrink-0 overflow-hidden rounded transition-opacity first:ml-auto last:mr-auto focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white ${
                        i.id === image.id ? "opacity-100 ring-2 ring-white" : "opacity-50 hover:opacity-90"
                      }`}
                    >
                      <img src={i.src} alt="" loading="lazy" className="h-full w-full object-cover" />
                    </button>
                  ))}
                </div>
              )}
            </>
          )}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
