// Converte erros técnicos (Supabase, rede, Postgres) em mensagens pt-BR com o que fazer.
// Mensagens já escritas em português pelas server functions passam como estão.

import { ACCESS_DISABLED_MSG } from "./access";

const RULES: [RegExp, string][] = [
  [/invalid login credentials/i, "E-mail ou senha incorretos. Confira e tente de novo, ou use \"Esqueci a senha\"."],
  [/user is banned/i, ACCESS_DISABLED_MSG],
  [/invalid totp code/i, "Código incorreto. Digite o que está aparecendo agora no aplicativo."],
  [/email not confirmed/i, "Este e-mail ainda não foi confirmado. Abra o link enviado para a sua caixa de entrada."],
  [/user already registered|already been registered/i, "Já existe uma conta com este e-mail. Entre ou use \"Esqueci a senha\"."],
  [/password should be at least|weak password/i, "A senha é curta demais. Use pelo menos 6 caracteres."],
  [/rate limit|too many requests|429/i, "Muitas tentativas seguidas. Aguarde um minuto e tente de novo."],
  [/jwt expired|invalid jwt|refresh token|session.*(expired|missing)|not authenticated/i, "Sua sessão expirou. Entre novamente."],
  [/permission denied|row-level security|unauthorized|forbidden|\b40[13]\b/i, "Você não tem permissão para fazer isso. Fale com o administrador da sua empresa."],
  [/duplicate key|unique constraint|already exists/i, "Já existe um registro com esses dados."],
  [/violates foreign key/i, "Este item está em uso por outros registros e não pode ser alterado assim."],
  [/failed to fetch|networkerror|network request failed|load failed|ECONNREFUSED|ETIMEDOUT|timeout/i, "Sem conexão com o servidor. Verifique a internet e tente de novo."],
  [/\b50[0234]\b|internal server error|bad gateway|service unavailable/i, "O servidor não respondeu. Tente de novo em instantes."],
];

// Texto sem acentos e com palavras típicas de erro em inglês: não mostrar cru.
const LOOKS_TECHNICAL = /\b(error|failed|invalid|cannot|undefined|null|exception|unexpected|not found|violates|column|relation)\b/i;

export function friendlyError(e: unknown, fallback: string): string {
  const msg = String((e as { message?: unknown } | null)?.message ?? (typeof e === "string" ? e : "")).trim();
  if (!msg) return fallback;
  // Validação do servidor (zod) chega como uma lista em JSON: nunca mostrar crua.
  if (/^\[\s*\{/.test(msg)) {
    const max = /"too_big"/.test(msg) && /"string"/.test(msg) ? /"maximum":\s*(\d+)/.exec(msg) : null;
    return max ? `Texto longo demais. O limite é de ${Number(max[1]).toLocaleString("pt-BR")} caracteres.` : fallback;
  }
  for (const [re, text] of RULES) if (re.test(msg)) return text;
  if (LOOKS_TECHNICAL.test(msg) && !/[À-ú]/.test(msg)) return fallback;
  return msg;
}
