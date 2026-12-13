import { inArray } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "../db/client";
import { saleAddons, sales } from "../db/schema";
import { countCups, getActiveAddons, getActiveMenu, getOrderHours, getOrderLimit } from "../db/queries";
import { closedMessage, orderState } from "./orderHours";
import { shiftDate, todayWIB } from "./format";
import { firstIssue, type Flash } from "./flash";

const OrderInput = z.object({
  buyerName: z.string().trim().min(1, "Nama pemesan wajib diisi").max(80),
  notes: z.string().trim().max(200).optional(),
});

/**
 * Memproses form pemesanan publik. Mengembalikan pesan flash untuk ditampilkan setelah redirect,
 * atau null bila permintaan diabaikan diam-diam (bot yang mengisi honeypot).
 */
export async function handleOrderForm(db: Db, form: FormData): Promise<Flash | null> {
  // Honeypot: bot mengisi kolom tersembunyi ini.
  if (String(form.get("website") ?? "") !== "") return null;

  // Di luar jam pemesanan (diatur admin) pesanan ditolak.
  const gate = orderState(await getOrderHours(db));
  if (!gate.open) return { type: "error", message: closedMessage(gate) };

  const parsed = OrderInput.safeParse({ buyerName: form.get("buyer_name"), notes: form.get("notes") || undefined });
  const [menu, addonList] = await Promise.all([getActiveMenu(db), getActiveAddons(db)]);

  type Line = { item: (typeof menu)[number]; qty: number; variant: string | null; addons: typeof addonList };
  const lines: Line[] = [];
  let error: string | null = parsed.success ? null : firstIssue(parsed.error);

  const indices = [...new Set([...form.keys()].map((k) => /^item_(\d+)$/.exec(k)?.[1]).filter((v): v is string => !!v))].slice(0, 20);
  for (const n of indices) {
    if (error) break;
    const item = menu.find((m) => String(m.id) === String(form.get(`item_${n}`)));
    if (!item) {
      error = "Menu tidak ditemukan atau sudah tidak tersedia.";
      break;
    }
    const qty = Math.floor(Number(form.get(`qty_${n}`) || 1));
    if (!Number.isFinite(qty) || qty < 1 || qty > 50) {
      error = `Jumlah ${item.name} harus 1–50.`;
      break;
    }
    const chosen = item.options.map((_, i) => String(form.get(`opt_${n}_${i}`) ?? ""));
    const bad = item.options.findIndex((g, i) => !g.choices.includes(chosen[i]));
    if (bad >= 0) {
      error = `Pilih ${item.options[bad].name.toLowerCase()} untuk ${item.name}.`;
      break;
    }
    const ids = new Set(form.getAll(`addon_${n}`).map(String));
    lines.push({
      item,
      qty,
      variant: chosen.length ? chosen.join(" · ") : null,
      addons: addonList.filter((a) => ids.has(String(a.id))),
    });
  }
  if (!error && lines.length === 0) error = "Tambahkan minimal satu menu.";

  // Limit pesanan besok (diatur admin): tolak bila melebihi sisa kuota.
  if (!error) {
    const limit = await getOrderLimit(db);
    if (limit !== null) {
      const left = limit - (await countCups(db, shiftDate(todayWIB(), 1)));
      const want = lines.reduce((n, l) => n + l.qty, 0);
      if (left <= 0) error = "Pesanan untuk besok sudah penuh.";
      else if (want > left) error = "Pesanan untuk besok hampir penuh. Kurangi jumlah pesananmu.";
    }
  }

  if (error || !parsed.success) return { type: "error", message: error ?? "Input tidak valid" };

  // Pesanan dibuat hari ini untuk dibuat/diambil besok.
  const saleDate = shiftDate(todayWIB(), 1);
  const created: number[] = [];
  try {
    for (const l of lines) {
      const [row] = await db
        .insert(sales)
        .values({
          buyerName: parsed.data.buyerName,
          menuItemId: l.item.id,
          itemName: l.item.name,
          variant: l.variant,
          itemPrice: l.item.price,
          qty: l.qty,
          notes: parsed.data.notes ?? null,
          saleDate,
          source: "order",
        })
        .returning({ id: sales.id });
      created.push(row.id);
      if (l.addons.length) {
        await db.insert(saleAddons).values(
          l.addons.map((a) => ({ saleId: row.id, addonId: a.id, addonName: a.name, addonPrice: a.price })),
        );
      }
    }
  } catch (e) {
    // Batalkan baris yang sempat tersimpan agar pesanan tidak setengah masuk.
    if (created.length) await db.delete(sales).where(inArray(sales.id, created));
    throw e;
  }
  return { type: "success", message: `Terima kasih, ${parsed.data.buyerName}! Pesananmu sudah kami terima.` };
}
