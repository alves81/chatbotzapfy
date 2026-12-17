import { useSyncExternalStore } from "react";

const KEY = "inbox:show_groups";
const subs = new Set<() => void>();

/** Preferência "Mostrar grupos" do Atendimento, por navegador. Também decide se grupos geram avisos. */
export function getShowGroups() {
  return typeof window !== "undefined" && window.localStorage.getItem(KEY) === "1";
}

export function setShowGroups(value: boolean) {
  window.localStorage.setItem(KEY, value ? "1" : "0");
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

export function useShowGroups() {
  return useSyncExternalStore(subscribe, getShowGroups, () => false);
}
