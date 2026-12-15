/** Mesmo texto no servidor e no navegador: a tela usa esta mensagem para encerrar a sessão. */
export const ACCESS_DISABLED_MSG = "Seu acesso foi desativado. Fale com o administrador da sua empresa.";

/** O perfil não pôde ser lido: falta o código das duas etapas, ou o usuário foi removido. */
export const SESSION_INCOMPLETE_MSG = "Sua sessão precisa ser confirmada. Entre de novo.";

export function isSessionIncomplete(e: unknown): boolean {
  return String((e as { message?: unknown } | null)?.message ?? "").includes(SESSION_INCOMPLETE_MSG);
}

export function isAccessDisabled(e: unknown): boolean {
  return String((e as { message?: unknown } | null)?.message ?? "").includes(ACCESS_DISABLED_MSG);
}

/** Bloqueio no serviço de login: impede entrar e renovar a sessão. "none" libera. */
export function banDuration(isActive: boolean): string {
  return isActive ? "none" : "876000h";
}
