import { evolution, getEvolutionConfig, type EvolutionConfig } from "@/lib/evolution.server";
import { bestPhoto, isWhatsAppPhoto, photoExpiry, photoJids } from "@/lib/contact-photo";

const LIST_TTL_MS = 10 * 60_000;
const NO_PHOTO_TTL_MS = 24 * 60 * 60_000;
const ERROR_TTL_MS = 15 * 60_000;
// Folga para o link não vencer com a tela aberta.
const EXPIRY_MARGIN_MS = 60 * 60_000;
const LOOKUPS_PER_CALL = 20;
const PARALLEL = 4;

type PhotoRow = { id: string; remote_jid: string | null; contacts: { phone: string | null } | null };

const lists = new Map<string, { until: number; photos: Promise<Map<string, string>> }>();
const looked = new Map<string, { until: number; url: string | null }>();

function knownPhotos(cfg: EvolutionConfig, instanceName: string) {
  const cached = lists.get(instanceName);
  if (cached && cached.until > Date.now()) return cached.photos;
  const photos = evolution.findContacts(cfg, instanceName).then((rows) => {
    const map = new Map<string, string>();
    for (const r of Array.isArray(rows) ? rows : []) {
      if (r.remoteJid && isWhatsAppPhoto(r.profilePicUrl)) map.set(r.remoteJid, r.profilePicUrl);
    }
    return map;
  });
  lists.set(instanceName, { until: Date.now() + LIST_TTL_MS, photos });
  photos.catch(() => lists.delete(instanceName));
  return photos;
}

/**
 * Fotos das conversas de uma instância da Evolution. Usa o que ela já guarda e só consulta o
 * WhatsApp para links vencidos ou ausentes, poucos por vez. "pending" indica que ainda há o que consultar.
 */
export async function photosForInstance(instanceName: string, rows: PhotoRow[]) {
  const cfg = await getEvolutionConfig();
  const known = await knownPhotos(cfg, instanceName);
  const valid = Date.now() + EXPIRY_MARGIN_MS;
  const photos: Record<string, string> = {};
  const missing: { id: string; key: string; jid: string }[] = [];
  for (const row of rows) {
    const jids = photoJids(row.remote_jid, row.contacts?.phone);
    if (!jids.length) continue;
    const key = `${instanceName}|${jids[0]}`;
    const seen = looked.get(key);
    const url = bestPhoto([...jids.map((j) => known.get(j)), seen?.url], valid);
    if (url) photos[row.id] = url;
    else if (!seen || seen.until <= Date.now()) missing.push({ id: row.id, key, jid: jids[0] });
  }
  const batch = missing.slice(0, LOOKUPS_PER_CALL);
  for (let i = 0; i < batch.length; i += PARALLEL) {
    await Promise.all(
      batch.slice(i, i + PARALLEL).map(async ({ id, key, jid }) => {
        try {
          const url = (await evolution.profilePicture(cfg, instanceName, jid))?.profilePictureUrl;
          const photo = isWhatsAppPhoto(url) && photoExpiry(url) > valid ? url : null;
          looked.set(key, { url: photo, until: photo ? photoExpiry(photo) - EXPIRY_MARGIN_MS : Date.now() + NO_PHOTO_TTL_MS });
          if (photo) photos[id] = photo;
        } catch {
          looked.set(key, { url: null, until: Date.now() + ERROR_TTL_MS });
        }
      }),
    );
  }
  return { photos, pending: missing.length > batch.length };
}
