export type ConnState = "open" | "connecting" | "close" | string | undefined;
export type QrResult = { qrcode: string | null; state: ConnState };

/**
 * Busca o QR sem abrir conexão em paralelo. Na Evolution, `connect` só devolve o código quando a
 * instância está "connecting", mas abre outra conexão quando está "close", e ela mesma já tenta
 * voltar sozinha a cada poucos segundos. Duas conexões com a mesma sessão se derrubam.
 * `renew` (releitura automática da janela) nunca inicia conexão.
 */
export async function readInstanceQr(opts: {
  getState: () => Promise<ConnState>;
  connect: () => Promise<string | null | undefined>;
  renew?: boolean;
  wait?: (ms: number) => Promise<void>;
}): Promise<QrResult> {
  const wait = opts.wait ?? ((ms) => new Promise<void>((r) => setTimeout(r, ms)));
  let state = await opts.getState();
  if (!opts.renew) {
    for (let i = 0; i < 4 && state !== "open" && state !== "connecting"; i++) {
      await wait(1500);
      state = await opts.getState();
    }
  }
  if (state === "open" || (opts.renew && state !== "connecting")) return { qrcode: null, state };
  const qrcode = (await opts.connect()) ?? null;
  return { qrcode, state: await opts.getState() };
}
