// Recursos ligáveis por ambiente (definidos no build). Sem a variável = ligado (comportamento original do Lovable).
const off = (v: unknown) => String(v ?? "").trim().toLowerCase() === "false";

export const FEATURES = {
  /** Transcrição de áudio (Lovable AI Gateway). */
  transcription: !off(import.meta.env.VITE_TRANSCRIPTION_ENABLED),
  /** Aba "Criar conta" no login (cadastro público de empresa). */
  signup: !off(import.meta.env.VITE_SIGNUP_ENABLED),
} as const;
