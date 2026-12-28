import { useSyncExternalStore } from "react";

const KEY = "menu:pinned";
const subs = new Set<() => void>();

/** Menu lateral sempre aberto, por navegador. Sem isso ele fica reduzido e abre só ao passar o mouse. */
export function getSidebarPinned() {
  return typeof window !== "undefined" && window.localStorage.getItem(KEY) === "1";
}

export function toggleSidebarPinned() {
  window.localStorage.setItem(KEY, getSidebarPinned() ? "0" : "1");
  subs.forEach((f) => f());
}

function subscribe(f: () => void) {
  subs.add(f);
  window.addEventListener("storage", f);
  return () => {
    subs.delete(f);
    window.removeEventListener("storage", f);
  };
}

export function useSidebarPinned() {
  return useSyncExternalStore(subscribe, getSidebarPinned, () => false);
}

// Depois de escolher uma função o menu recolhe e só reabre quando o mouse sair dele.
// Fica fora do React porque cada tela monta o seu próprio menu.
const RAIL_PX = 48;
let blocked = false;

export function isPeekBlocked() {
  return blocked;
}

export function blockPeekUntilPointerLeaves() {
  if (blocked) return;
  blocked = true;
  const onMove = (e: PointerEvent) => {
    if (e.clientX <= RAIL_PX) return;
    blocked = false;
    window.removeEventListener("pointermove", onMove);
  };
  window.addEventListener("pointermove", onMove);
}
