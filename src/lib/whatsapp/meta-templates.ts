// Templates aprovados da Meta: variáveis posicionais {{1}}, {{2}}… e montagem dos parâmetros de envio.

export type TemplateVariable = { source: "nome" | "telefone" | "fixo"; value?: string };
export type TemplateContext = { nome?: string | null; telefone?: string | null };

type Component = { type?: string; format?: string; text?: string };

const VAR_RE = /\{\{\s*(\d+)\s*\}\}/g;

function bodyText(components: unknown): string {
  const list = Array.isArray(components) ? (components as Component[]) : [];
  return list.find((c) => String(c?.type).toUpperCase() === "BODY")?.text ?? "";
}

/** Maior índice de variável no corpo (a Meta exige todos de 1..N). */
export function countBodyVariables(components: unknown): number {
  let max = 0;
  for (const m of bodyText(components).matchAll(VAR_RE)) max = Math.max(max, Number(m[1]));
  return max;
}

/** Formato do cabeçalho de mídia (IMAGE/VIDEO/DOCUMENT) ou null. */
export function headerMediaFormat(components: unknown): "image" | "video" | "document" | null {
  const list = Array.isArray(components) ? (components as Component[]) : [];
  const f = String(list.find((c) => String(c?.type).toUpperCase() === "HEADER")?.format ?? "").toUpperCase();
  if (f === "IMAGE") return "image";
  if (f === "VIDEO") return "video";
  if (f === "DOCUMENT") return "document";
  return null;
}

export function resolveVariables(vars: unknown, count: number, ctx: TemplateContext): string[] {
  const list = Array.isArray(vars) ? (vars as TemplateVariable[]) : [];
  return Array.from({ length: count }, (_, i) => {
    const v = list[i];
    const val =
      v?.source === "telefone" ? ctx.telefone : v?.source === "fixo" ? v.value : ctx.nome;
    // A Meta recusa parâmetro vazio
    return String(val ?? "").trim() || "-";
  });
}

/** `components` do POST /messages (type=template). */
export function buildTemplateComponents(
  components: unknown,
  vars: unknown,
  ctx: TemplateContext,
  headerMediaUrl?: string | null,
): Array<Record<string, unknown>> {
  const out: Array<Record<string, unknown>> = [];
  const media = headerMediaFormat(components);
  if (media) {
    if (!headerMediaUrl) throw new Error("Este template exige uma mídia no cabeçalho (defina a URL da mídia no template).");
    out.push({ type: "header", parameters: [{ type: media, [media]: { link: headerMediaUrl } }] });
  }
  const values = resolveVariables(vars, countBodyVariables(components), ctx);
  if (values.length) out.push({ type: "body", parameters: values.map((text) => ({ type: "text", text })) });
  return out;
}

/** Texto do corpo com as variáveis preenchidas (para gravar na conversa). */
export function renderTemplateBody(components: unknown, vars: unknown, ctx: TemplateContext): string {
  const text = bodyText(components);
  const values = resolveVariables(vars, countBodyVariables(components), ctx);
  return text.replace(VAR_RE, (_, n) => values[Number(n) - 1] ?? "");
}
