export type LoadState = "ready" | "loading" | "offline" | "failed";

/**
 * O que mostrar no lugar dos dados. "Vazio" só vale depois de carregar de verdade ("ready").
 * `failures` é quantas vezes a consulta já desistiu: a nova tentativa volta a consulta para
 * "carregando", e sem isso a tela ficaria alternando entre erro e carregando.
 */
export function loadState(s: { hasData: boolean; online: boolean; failures: number }): LoadState {
  if (s.hasData) return "ready";
  if (!s.online) return "offline";
  return s.failures > 0 ? "failed" : "loading";
}
