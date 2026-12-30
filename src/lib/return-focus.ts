/**
 * Devolve o foco a quem abriu a janela. O Radix só faz isso quando a janela tem um botão próprio (Trigger);
 * aqui quase todas abrem por estado, e o foco ia para o corpo da página.
 */
const openers = new WeakMap<Element, HTMLElement>();
const DIALOG = '[role="dialog"], [role="alertdialog"]';

export function rememberOpener(dialog: Element | null) {
  const active = document.activeElement;
  if (!dialog || !(active instanceof HTMLElement) || active === document.body || dialog.contains(active)) return;
  // Item de menu some junto com o menu: quem fica é o botão que o abriu.
  const menu = active.closest('[role="menu"]');
  const trigger = menu ? document.getElementById(menu.getAttribute("aria-labelledby") ?? "") : null;
  openers.set(dialog, trigger ?? active);
}

export function returnFocus(dialog: Element | null, event: Event) {
  const active = document.activeElement;
  // A ação já levou o foco a outro lugar (abriu uma conversa, outra janela): não puxa de volta.
  if (active && active !== document.body && !dialog?.contains(active)) {
    // Esta janela abriu outra e fechou: a nova herda para onde voltar.
    const next = active.closest(DIALOG);
    const opener = dialog && openers.get(dialog);
    if (next && opener && !openers.has(next)) openers.set(next, opener);
    return event.preventDefault();
  }
  let target = dialog ? openers.get(dialog) : undefined;
  // Janela aberta de dentro de outra que já fechou: volta para quem abriu a primeira.
  while (target && !target.isConnected) {
    const host = target.closest(DIALOG);
    target = host ? openers.get(host) : undefined;
  }
  if (!target) return;
  event.preventDefault();
  target.focus({ preventScroll: true });
}
