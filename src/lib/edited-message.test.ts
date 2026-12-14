import { describe, expect, it } from "vitest";
import { authorCandidates, decryptEdit, encryptedEditOf } from "../../supabase/functions/_shared/edited-message";

const b64 = (b: Uint8Array) => Buffer.from(b).toString("base64");
/** Campo de bytes do protobuf: tag, tamanho e conteúdo. */
function field(n: number, body: string | Uint8Array): Uint8Array {
  const data = typeof body === "string" ? new TextEncoder().encode(body) : body;
  const varint = (v: number): number[] => (v < 128 ? [v] : [(v & 127) | 128, ...varint(v >>> 7)]);
  return Uint8Array.from([...varint((n << 3) | 2), ...varint(data.length), ...data]);
}

const secret = crypto.getRandomValues(new Uint8Array(32));
const author = "219181425410270@lid";

async function encrypt(edited: Uint8Array) {
  const info = new TextEncoder().encode(`ID1${author}${author}Message Edit`);
  const base = await crypto.subtle.importKey("raw", secret, "HKDF", false, ["deriveKey"]);
  const key = await crypto.subtle.deriveKey({ name: "HKDF", hash: "SHA-256", salt: new Uint8Array(), info }, base, { name: "AES-GCM", length: 256 }, false, ["encrypt"]);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const plain = field(12, field(14, edited));
  return { encPayload: b64(new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, plain.slice()))), encIv: b64(iv), targetId: "ID1" };
}

describe("mensagem editada", () => {
  it("lê o texto novo: simples, com link e legenda de foto, vídeo e documento", async () => {
    const long = "ação ".repeat(60);
    for (const [edited, text] of [
      [field(1, "oi, corrigido"), "oi, corrigido"],
      [field(6, field(1, long)), long],
      [field(3, field(3, "legenda")), "legenda"],
      [field(9, field(7, "vídeo")), "vídeo"],
      [field(53, field(1, field(7, field(20, "contrato")))), "contrato"],
    ] as const) {
      const r = await decryptEdit(await encrypt(edited), b64(secret), ["553398424285@s.whatsapp.net", author]);
      expect(r).toEqual({ remoteId: "ID1", text, at: null });
    }
  });

  it("aceita os bytes como a Evolution manda no webhook", async () => {
    const e = await encrypt(field(1, "novo"));
    const wire = (b: string) => Object.fromEntries([...Buffer.from(b, "base64")].entries());
    const edit = { targetId: "ID1", encPayload: wire(e.encPayload), encIv: wire(e.encIv) };
    expect((await decryptEdit(edit, wire(b64(secret)), [author]))?.text).toBe("novo");
  });

  it("devolve null com autor ou segredo errado", async () => {
    const edit = await encrypt(field(1, "x"));
    expect(await decryptEdit(edit, b64(secret), ["1@lid"])).toBeNull();
    expect(await decryptEdit(edit, b64(new Uint8Array(32)), [author])).toBeNull();
  });

  it("reconhece só o aviso de edição", () => {
    const s = { encPayload: "a", encIv: "b", targetMessageKey: { id: "ID1" } };
    expect(encryptedEditOf({ secretEncryptedMessage: { ...s, secretEncType: 2 } })?.targetId).toBe("ID1");
    expect(encryptedEditOf({ secretEncryptedMessage: { ...s, secretEncType: "MESSAGE_EDIT" } })?.targetId).toBe("ID1");
    expect(encryptedEditOf({ secretEncryptedMessage: { ...s, secretEncType: 1 } })).toBeNull();
    expect(encryptedEditOf({ conversation: "oi" })).toBeNull();
  });

  it("acha o autor em grupo, conversa direta e mensagem própria", () => {
    expect(authorCandidates({ participant: "1:12@lid", participantAlt: "2@s.whatsapp.net", remoteJid: "g@g.us" })).toEqual(["1@lid", "2@s.whatsapp.net"]);
    expect(authorCandidates({ remoteJid: "1@lid", remoteJidAlt: "2@s.whatsapp.net", participant: "" })).toEqual(["1@lid", "2@s.whatsapp.net"]);
    expect(authorCandidates({ fromMe: true, remoteJid: "1@lid" }, "9@s.whatsapp.net")).toEqual(["9@s.whatsapp.net"]);
  });
});
