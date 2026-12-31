import { useSyncExternalStore } from "react";

const KEY = "inbox:sound_off";
const subs = new Set<() => void>();

/** Som de mensagem nova do Atendimento, por navegador. Silenciado, o aviso na tela continua. */
export function isSoundOn() {
  return typeof window === "undefined" || window.localStorage.getItem(KEY) !== "1";
}

export function setSoundOn(on: boolean) {
  if (on) window.localStorage.removeItem(KEY);
  else window.localStorage.setItem(KEY, "1");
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

export function useSoundOn() {
  return useSyncExternalStore(subscribe, isSoundOn, () => true);
}

/** Bipe curto de mensagem recebida. */
export function beep() {
  if (!isSoundOn()) return;
  try {
    const ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
    const oscillator = ctx.createOscillator();
    const gain = ctx.createGain();
    oscillator.connect(gain);
    gain.connect(ctx.destination);
    oscillator.frequency.value = 880;
    gain.gain.value = 0.05;
    oscillator.start();
    oscillator.stop(ctx.currentTime + 0.15);
    setTimeout(() => ctx.close(), 300);
  } catch {
    // navegador sem áudio liberado
  }
}
