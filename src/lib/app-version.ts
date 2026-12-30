// Preenchida no build (vite.config.ts); igual no navegador e no servidor do mesmo pacote.
declare const __APP_VERSION__: string | undefined;

export const APP_VERSION = typeof __APP_VERSION__ === "undefined" ? "dev" : __APP_VERSION__;
