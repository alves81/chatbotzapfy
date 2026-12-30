import { useEffect, useRef } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { APP_VERSION } from "@/lib/app-version";
import { getAppVersion } from "@/lib/app-version.functions";

const CHECK_MS = 60_000;
const APPLY_MS = 5_000;
export const IDLE_MS = 30_000;
const TRIED_KEY = "app:versao-tentada";
const NOT_TEXT = ["checkbox", "radio", "range", "button", "submit", "file", "color"];

type Guard = { busy: boolean; save?: () => void };
const guards = new Set<Guard>();

/** Tela com trabalho que se perderia ao recarregar: "busy" adia a atualização; "save" guarda o que deve voltar. */
export function useUpdateGuard(busy: boolean, save?: () => void) {
  const guard = useRef<Guard>({ busy, save }).current;
  guard.busy = busy;
  guard.save = save;
  useEffect(() => {
    guards.add(guard);
    return () => void guards.delete(guard);
  }, [guard]);
}

/** A mesma versão só é tentada uma vez, para não recarregar sem parar se vier página velha de um cache. */
export function isNewVersion(server: string | undefined, current: string, tried: string | null) {
  return !!server && current !== "dev" && server !== current && server !== tried;
}

export function canReload(s: { idleMs: number; busy: boolean; typed: boolean; dialog: boolean; playing: boolean }) {
  return s.idleMs >= IDLE_MS && !s.busy && !s.typed && !s.dialog && !s.playing;
}

/** Recarrega a tela sozinha quando uma versão nova é publicada, sem interromper quem está usando. */
export function useAutoUpdate() {
  const qc = useQueryClient();
  const fetchVersion = useServerFn(getAppVersion);
  useEffect(() => {
    if (APP_VERSION === "dev") return;
    let next: string | null = null;
    let touched = Date.now();
    const fields = new Set<HTMLInputElement | HTMLTextAreaElement>();

    const onTouch = () => { touched = Date.now(); };
    const onInput = (e: Event) => {
      const t = e.target;
      if (t instanceof HTMLTextAreaElement || (t instanceof HTMLInputElement && !NOT_TEXT.includes(t.type))) fields.add(t);
    };
    const hasTypedText = () => {
      for (const f of fields) if (!f.isConnected) fields.delete(f);
      return [...fields].some((f) => f.value.trim() !== "");
    };
    const apply = () => {
      if (!next) return;
      const free = canReload({
        idleMs: Date.now() - touched,
        busy: qc.isMutating() > 0 || [...guards].some((g) => g.busy),
        typed: hasTypedText(),
        dialog: !!document.querySelector("[role=dialog], [role=alertdialog], [role=menu]"),
        playing: [...document.querySelectorAll<HTMLMediaElement>("audio, video")].some((m) => !m.paused),
      });
      if (!free) return;
      sessionStorage.setItem(TRIED_KEY, next);
      guards.forEach((g) => g.save?.());
      window.location.reload();
    };
    const check = async () => {
      try {
        const { version } = await fetchVersion();
        next = isNewVersion(version, APP_VERSION, sessionStorage.getItem(TRIED_KEY)) ? version : null;
      } catch {
        // Sem rede ou servidor reiniciando: tenta na próxima.
      }
      apply();
    };
    const onVisible = () => { if (!document.hidden) void check(); };

    const touchEvents = ["pointerdown", "keydown", "wheel", "touchmove"] as const;
    touchEvents.forEach((e) => window.addEventListener(e, onTouch, { passive: true, capture: true }));
    document.addEventListener("input", onInput, true);
    document.addEventListener("visibilitychange", onVisible);
    const checkTimer = setInterval(check, CHECK_MS);
    const applyTimer = setInterval(apply, APPLY_MS);
    return () => {
      touchEvents.forEach((e) => window.removeEventListener(e, onTouch, { capture: true }));
      document.removeEventListener("input", onInput, true);
      document.removeEventListener("visibilitychange", onVisible);
      clearInterval(checkTimer);
      clearInterval(applyTimer);
    };
  }, [qc, fetchVersion]);
}
