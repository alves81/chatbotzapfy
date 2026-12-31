export type AttachmentKind = "image" | "video" | "document" | "audio";
export type Attachment = { id: string; file: File; kind: AttachmentKind; previewUrl: string; caption: string };

export const MAX_FILES = 10;
export const MAX_FILE_BYTES = 50 * 1024 * 1024;

/** Separa o que dá para enviar do que ficou de fora, com o motivo pronto para mostrar. */
export function selectFiles<T extends { name: string; size: number }>(files: T[]): { accepted: T[]; warnings: string[] } {
  const big = files.filter((f) => f.size > MAX_FILE_BYTES);
  const fits = files.filter((f) => f.size <= MAX_FILE_BYTES);
  const warnings: string[] = [];
  if (big.length === 1) warnings.push(`"${big[0].name}" tem mais de 50 MB e ficou de fora.`);
  else if (big.length) warnings.push(`${big.length} arquivos têm mais de 50 MB e ficaram de fora.`);
  if (fits.length > MAX_FILES) warnings.push(`Entraram os ${MAX_FILES} primeiros de ${fits.length} arquivos. Envie os outros depois.`);
  return { accepted: fits.slice(0, MAX_FILES), warnings };
}

const NAMES: Record<AttachmentKind, string> = { image: "imagem", video: "vídeo", audio: "áudio", document: "documento" };

export const attachmentsTitle = (list: Pick<Attachment, "kind">[]) =>
  list.length > 1 ? `Enviar ${list.length} arquivos` : `Enviar ${NAMES[list[0]?.kind ?? "document"]}`;
