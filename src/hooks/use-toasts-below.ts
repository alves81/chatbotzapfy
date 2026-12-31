import { useLayoutEffect, type RefObject } from "react";

/** Avisos abrem sobre o começo desta área, e não sobre o cabeçalho, a busca e os botões acima dela. */
export function useToastsBelow(area: RefObject<HTMLElement | null> | null) {
  useLayoutEffect(() => {
    const el = area?.current;
    if (!el) return;
    const { style } = document.documentElement;
    const place = () => {
      const box = el.getBoundingClientRect();
      if (!box.width) return;
      style.setProperty("--toast-top", `${Math.round(box.top) + 8}px`);
      style.setProperty("--toast-right", `${Math.round(window.innerWidth - box.right) + 16}px`);
    };
    place();
    const observer = new ResizeObserver(place);
    observer.observe(el);
    window.addEventListener("resize", place);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", place);
      style.removeProperty("--toast-top");
      style.removeProperty("--toast-right");
    };
  }, [area]);
}
