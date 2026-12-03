import { transcribeAudio, GatewayError } from "@lovable.dev/ai-gateway";

/** Downloads an audio file from the media bucket and returns its transcript (pt-BR friendly). */
export async function transcribeStoredAudio(storagePath: string, mime: string | null): Promise<string> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data: blob, error } = await supabaseAdmin.storage.from("media").download(storagePath);
  if (error || !blob) throw new Error("Não foi possível ler o áudio para transcrever");
  const ext = (mime ?? blob.type ?? "audio/webm").split("/")[1]?.split(";")[0] || "webm";
  const file = new File([blob], `audio.${ext}`, { type: mime ?? blob.type ?? "audio/webm" });
  try {
    const res = await transcribeAudio({
      model: "openai/gpt-transcribe",
      file,
      response_format: "json",
      prompt: "Transcreva fielmente em português do Brasil.",
    });
    const text = typeof res === "string" ? res : (res as { text?: string }).text ?? "";
    return text.trim();
  } catch (e) {
    if (e instanceof GatewayError) {
      console.error("transcription failed", e.code, e.ids);
      if (e.code === "payment_required") throw new Error("Créditos de IA esgotados. Tente mais tarde.");
      if (e.code === "rate_limited") throw new Error("Muitas transcrições agora. Tente em instantes.");
    }
    throw new Error("Falha ao transcrever o áudio");
  }
}

/** Extracts the storage path from a Supabase signed URL of the media bucket. */
export function storagePathFromSignedUrl(url: string): string | null {
  const m = url.match(/\/object\/sign\/media\/([^?]+)/);
  return m ? decodeURIComponent(m[1]) : null;
}
