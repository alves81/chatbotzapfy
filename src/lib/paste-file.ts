export type PastedKind = "image" | "video" | "audio" | "document";

/** Tipo de envio no WhatsApp para um arquivo. SVG vai como documento: o WhatsApp não o mostra como foto. */
export function kindOfFile(type: string): PastedKind {
  if (type.startsWith("image/") && type !== "image/svg+xml") return "image";
  if (type.startsWith("video/")) return "video";
  if (type.startsWith("audio/")) return "audio";
  return "document";
}

type DragItems = ArrayLike<{ kind: string; webkitGetAsEntry?: () => { isDirectory: boolean } | null }>;

/** Pasta arrastada chega como um arquivo vazio; precisa ser reconhecida antes de abrir a prévia. */
export function hasFolder(items: DragItems): boolean {
  return Array.from(items).some((i) => i.kind === "file" && !!i.webkitGetAsEntry?.()?.isDirectory);
}

/** Arquivos colados. Word e Excel copiam o texto junto com uma imagem dele: nesse caso vale o texto. */
export function pastedFiles(data: { files: ArrayLike<File>; getData: (type: string) => string } | null): File[] {
  if (!data?.files.length || data.getData("text/plain").trim()) return [];
  return Array.from(data.files);
}
