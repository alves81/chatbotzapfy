/** Tipo de mídia do WhatsApp a partir da extensão do link (resposta automática com mídia). */
export type MediaKind = "image" | "video" | "audio" | "document";

const EXT: Record<string, MediaKind> = {
  jpg: "image", jpeg: "image", png: "image", webp: "image", gif: "image",
  mp4: "video", "3gp": "video", mov: "video",
  mp3: "audio", ogg: "audio", opus: "audio", m4a: "audio", aac: "audio", amr: "audio",
};

export function mediaKindFromUrl(url: string): MediaKind {
  let path = url;
  try {
    path = new URL(url).pathname;
  } catch {
    // não é URL absoluta: usa o texto como veio
  }
  const ext = path.split("?")[0].split("#")[0].split(".").pop()?.toLowerCase() ?? "";
  return EXT[ext] ?? "document";
}

export function fileNameFromUrl(url: string): string {
  try {
    const name = decodeURIComponent(new URL(url).pathname.split("/").pop() ?? "");
    return name || "arquivo";
  } catch {
    return "arquivo";
  }
}
