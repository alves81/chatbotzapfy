import { createServerFn } from "@tanstack/react-start";
import { APP_VERSION } from "@/lib/app-version";

/** Versão que está no servidor. Sem login: não revela nada além do número do pacote. */
export const getAppVersion = createServerFn({ method: "GET" }).handler(async () => ({ version: APP_VERSION }));
