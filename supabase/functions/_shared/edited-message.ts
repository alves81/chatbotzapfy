/**
 * Mensagem editada no WhatsApp. O texto novo chega criptografado (secretEncryptedMessage); a chave sai do segredo
 * que veio junto com a mensagem original. Funções puras (só WebCrypto), testadas no vitest.
 */
export type EncryptedEdit = { encPayload: WireBytes; encIv: WireBytes; targetId: string };
export type EditedMessage = { remoteId: string; text: string | null; at: string | null };

const MESSAGE_EDIT = 2; // secretEncType

/** A edição criptografada, ou null se o aviso for de outro tipo. */
export function encryptedEditOf(message: any): EncryptedEdit | null {
  const s = message?.secretEncryptedMessage;
  const type = s?.secretEncType;
  if (!s || (type !== MESSAGE_EDIT && type !== "MESSAGE_EDIT")) return null;
  if (!s.encPayload || !s.encIv || !s.targetMessageKey?.id) return null;
  return { encPayload: s.encPayload, encIv: s.encIv, targetId: String(s.targetMessageKey.id) };
}

/** Possíveis autores: o WhatsApp usa ora o id interno (@lid), ora o telefone. */
export function authorCandidates(key: any, sender?: string | null): string[] {
  const jids = key?.participant || key?.participantAlt
    ? [key.participant, key.participantAlt]
    : key?.fromMe
      ? [sender]
      : [key?.remoteJid, key?.remoteJidAlt];
  return [...new Set(jids.filter(Boolean).map((j: unknown) => String(j).replace(/:\d+@/, "@")))];
}

/** Bytes no webhook da Evolution: {"0":219,"1":94,…}. Aceita também base64, lista e Buffer em JSON. */
export type WireBytes = string | number[] | { type: "Buffer"; data: number[] } | Record<string, number>;

function bytes(v: WireBytes): Uint8Array<ArrayBuffer> {
  if (typeof v === "string") return Uint8Array.from(atob(v), (c) => c.charCodeAt(0));
  if (Array.isArray(v)) return Uint8Array.from(v);
  if (Array.isArray((v as { data?: unknown }).data)) return Uint8Array.from((v as { data: number[] }).data);
  const o = v as Record<string, number>;
  return Uint8Array.from({ length: Object.keys(o).length }, (_, i) => o[i]);
}

export async function decryptEdit(
  edit: EncryptedEdit,
  secret: WireBytes,
  authors: string[],
): Promise<EditedMessage | null> {
  const base = await crypto.subtle.importKey("raw", bytes(secret), "HKDF", false, ["deriveKey"]);
  for (const author of authors) {
    const info = new TextEncoder().encode(`${edit.targetId}${author}${author}Message Edit`);
    const key = await crypto.subtle.deriveKey(
      { name: "HKDF", hash: "SHA-256", salt: new Uint8Array(), info },
      base,
      { name: "AES-GCM", length: 256 },
      false,
      ["decrypt"],
    );
    try {
      const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: bytes(edit.encIv) }, key, bytes(edit.encPayload));
      return readEdit(new Uint8Array(plain), edit.targetId);
    } catch {
      // Autor errado: tenta o próximo.
    }
  }
  return null;
}

// Números dos campos no protobuf do WhatsApp (Message e ProtocolMessage).
const MSG = { conversation: 1, image: 3, extendedText: 6, document: 7, video: 9, protocol: 12 };
const ENVELOPES = [37, 40, 53, 55, 58]; // viewOnce, ephemeral, documentWithCaption, viewOnceV2, edited
const PROTOCOL = { edited: 14, timestampMs: 15 };

function readEdit(buf: Uint8Array, remoteId: string): EditedMessage | null {
  const protocol = fields(unwrap(buf)).get(MSG.protocol);
  if (!(protocol instanceof Uint8Array)) return null;
  const p = fields(protocol);
  const edited = p.get(PROTOCOL.edited);
  const ms = Number(p.get(PROTOCOL.timestampMs) ?? 0);
  const text = edited instanceof Uint8Array ? textOf(unwrap(edited)) : null;
  return text === null ? null : { remoteId, text, at: ms ? new Date(ms).toISOString() : null };
}

function unwrap(buf: Uint8Array): Uint8Array {
  for (let depth = 0; depth < 4; depth++) {
    const f = fields(buf);
    const envelope = ENVELOPES.map((n) => f.get(n)).find((v) => v instanceof Uint8Array) as Uint8Array | undefined;
    const inner = envelope && fields(envelope).get(1);
    if (!(inner instanceof Uint8Array)) return buf;
    buf = inner;
  }
  return buf;
}

function textOf(buf: Uint8Array): string | null {
  const f = fields(buf);
  const str = (v: unknown) => (v instanceof Uint8Array ? new TextDecoder().decode(v) : null);
  const inside = (field: number, textField: number) => {
    const node = f.get(field);
    return node instanceof Uint8Array ? (str(fields(node).get(textField)) ?? "") : null;
  };
  return (
    str(f.get(MSG.conversation)) ??
    inside(MSG.extendedText, 1) ??
    inside(MSG.image, 3) ??
    inside(MSG.video, 7) ??
    inside(MSG.document, 20)
  );
}

/** Leitor mínimo de protobuf: campo → número (varint) ou bytes. */
function fields(buf: Uint8Array): Map<number, bigint | Uint8Array> {
  const out = new Map<number, bigint | Uint8Array>();
  let i = 0;
  const varint = () => {
    let value = 0n;
    for (let shift = 0n; ; shift += 7n) {
      if (i >= buf.length) throw new Error("protobuf incompleto");
      const b = buf[i++];
      value |= BigInt(b & 127) << shift;
      if (b < 128) return value;
    }
  };
  while (i < buf.length) {
    const tag = Number(varint());
    const wire = tag & 7;
    if (wire === 0) out.set(tag >>> 3, varint());
    else if (wire === 1) i += 8;
    else if (wire === 5) i += 4;
    else if (wire === 2) {
      const size = Number(varint());
      out.set(tag >>> 3, buf.subarray(i, i + size));
      i += size;
    } else throw new Error(`protobuf: tipo ${wire}`);
  }
  return out;
}
