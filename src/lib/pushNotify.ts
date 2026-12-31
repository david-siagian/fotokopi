import { eq, inArray } from "drizzle-orm";
import type { Db } from "../db/client";
import { pushSubscriptions, settings } from "../db/schema";
import { generateVapidKeys, sendPush, type VapidKeys } from "./webpush";

const KEY = "vapid_keys";
export const VAPID_SUBJECT = "mailto:admin@fotokopi.party";

/** Kunci VAPID dibuat sekali saat pertama dipakai dan disimpan di tabel settings (tanpa secret tambahan). */
export async function getVapidKeys(db: Db): Promise<VapidKeys> {
  const read = async () => (await db.select({ v: settings.value }).from(settings).where(eq(settings.key, KEY)))[0]?.v;
  let raw = await read();
  if (!raw) {
    // Dua permintaan bersamaan: yang kalah INSERT OR IGNORE ikut memakai kunci pemenang.
    await db.insert(settings).values({ key: KEY, value: JSON.stringify(await generateVapidKeys()) }).onConflictDoNothing();
    raw = await read();
  }
  return JSON.parse(raw!) as VapidKeys;
}

/** Kirim notifikasi ke semua perangkat admin yang berlangganan; langganan yang sudah mati dibersihkan. */
export async function notifyAdmins(db: Db, message: { title: string; body: string; url?: string }) {
  const subs = await db.select().from(pushSubscriptions);
  if (!subs.length) return;
  const keys = await getVapidKeys(db);
  const dead: number[] = [];
  await Promise.allSettled(
    subs.map(async (s) => {
      try {
        const r = await sendPush(s, { ...message, url: message.url ?? "/dashboard/pesanan" }, keys, VAPID_SUBJECT);
        if (r.gone) dead.push(s.id);
      } catch (e) {
        console.error("push", e);
      }
    }),
  );
  if (dead.length) await db.delete(pushSubscriptions).where(inArray(pushSubscriptions.id, dead));
}
