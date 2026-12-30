import { FileText, ImageIcon, MapPin, Mic, Sticker, Video } from "lucide-react";

/** Mídia sem legenda fica gravada em `last_message` como "[audio]", "[image]"… */
const MEDIA = {
  "[image]": { icon: ImageIcon, label: "Foto" },
  "[video]": { icon: Video, label: "Vídeo" },
  "[audio]": { icon: Mic, label: "Áudio" },
  "[document]": { icon: FileText, label: "Documento" },
  "[sticker]": { icon: Sticker, label: "Figurinha" },
  "[location]": { icon: MapPin, label: "Localização" },
};

/** Ícone e nome do tipo de mídia; `undefined` para texto e tipos sem rótulo. */
export function mediaKind(type: string | null | undefined) {
  return MEDIA[`[${type}]` as keyof typeof MEDIA] as (typeof MEDIA)[keyof typeof MEDIA] | undefined;
}

/** O mesmo texto da prévia, sem ícone, para avisos. */
export function lastMessageText(text: string) {
  return MEDIA[text as keyof typeof MEDIA]?.label ?? text;
}

/** Prévia da última mensagem na lista de conversas. */
export function LastMessage({ text }: { text: string | null | undefined }) {
  const media = MEDIA[text as keyof typeof MEDIA];
  if (!media) return <span className="truncate">{text || "Sem mensagens"}</span>;
  const Icon = media.icon;
  return (
    <span className="flex min-w-0 items-center gap-1">
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span className="truncate">{media.label}</span>
    </span>
  );
}
