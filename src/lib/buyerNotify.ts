import { waitUntil } from "cloudflare:workers";
import { and, eq, exists, inArray, isNotNull, isNull, not } from "drizzle-orm";
import type { Db } from "../db/client";
import { orderPushSubscriptions, sales } from "../db/schema";
import { getVapidKeys, VAPID_SUBJECT } from "./pushNotify";
import { sendPush } from "./webpush";

/**
 * Setelah status item berubah: kabari pembeli yang seluruh item pesanannya sudah siap.
 * Jalan di belakang layar; gagal kirim tidak boleh menggagalkan aksi admin.
 */
export function notifyReadyBuyers(db: Db, saleIds: number[]) {
  if (saleIds.length) waitUntil(send(db, saleIds).catch((e) => console.error("push pembeli", e)));
}

async function send(db: Db, saleIds: number[]) {
  const itemsOfOrder = (ready: boolean) =>
    db
      .select({ id: sales.id })
      .from(sales)
      .where(
        and(
          eq(sales.notifyToken, orderPushSubscriptions.token),
          isNull(sales.cancelledAt),
          ready ? isNotNull(sales.readyAt) : isNull(sales.readyAt),
        ),
      );
  // Hapus sekaligus ambil: tiap langganan hanya terkirim sekali walau admin mengetuk dua kali.
  const subs = await db
    .delete(orderPushSubscriptions)
    .where(
      and(
        inArray(
          orderPushSubscriptions.token,
          db.select({ token: sales.notifyToken }).from(sales).where(and(inArray(sales.id, saleIds), isNotNull(sales.notifyToken))),
        ),
        exists(itemsOfOrder(true)),
        not(exists(itemsOfOrder(false))),
      ),
    )
    .returning();
  if (!subs.length) return;

  const keys = await getVapidKeys(db);
  const items = await db
    .select({ token: sales.notifyToken, buyer: sales.buyerName, name: sales.itemName, qty: sales.qty })
    .from(sales)
    .where(and(inArray(sales.notifyToken, [...new Set(subs.map((s) => s.token))]), isNull(sales.cancelledAt)));
  await Promise.allSettled(
    subs.map((s) => {
      const own = items.filter((i) => i.token === s.token);
      return sendPush(
        s,
        {
          title: "Kopimu sudah siap ☕",
          body: `${own[0]?.buyer}, silakan ambil: ${own.map((i) => `${i.qty}× ${i.name}`).join(", ")}`,
          url: "/",
          tag: `siap-${s.token}`,
        },
        keys,
        VAPID_SUBJECT,
      );
    }),
  );
}
