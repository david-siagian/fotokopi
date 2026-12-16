import { inArray } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "../db/client";
import { saleAddons, sales } from "../db/schema";
import { countCups, getActiveAddons, getActiveMenu, getOrderHours, getOrderLimit, getTodayCutoff } from "../db/queries";
import { dayClosedMessage, dayState, type OrderDay } from "./orderHours";
import { shiftDate, todayWIB } from "./format";
import { firstIssue, type Flash } from "./flash";
import { optionError, optionExtra } from "./menuOptions";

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

  // Hari yang dipesan: hari ini atau besok (bawaan besok).
  const day: OrderDay = form.get("order_day") === "today" ? "today" : "tomorrow";
  const dayLabel = day === "today" ? "hari ini" : "besok";

  // Di luar jam pemesanan / batas jam hari ini (diatur admin) pesanan ditolak.
  const gate = dayState(day, await getOrderHours(db), await getTodayCutoff(db));
  if (!gate.open) return { type: "error", message: dayClosedMessage(gate) };

  const parsed = OrderInput.safeParse({ buyerName: form.get("buyer_name"), notes: form.get("notes") || undefined });
  const [menu, addonList] = await Promise.all([getActiveMenu(db, "public"), getActiveAddons(db)]);

  type Line = { item: (typeof menu)[number]; qty: number; variant: string | null; extra: number; addons: typeof addonList };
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
    error = optionError(item, chosen);
    if (error) break;
    const ids = new Set(form.getAll(`addon_${n}`).map(String));
    const chosenAddons = addonList.filter((a) => ids.has(String(a.id)));
    const badAddon = chosenAddons.find((a) => !item.addonIds.includes(a.id));
    if (badAddon) {
      error = `Add on "${badAddon.name}" tidak tersedia untuk ${item.name}.`;
      break;
    }
    lines.push({
      item,
      qty,
      variant: chosen.length ? chosen.join(" · ") : null,
      extra: optionExtra(item.options, chosen),
      addons: chosenAddons,
    });
  }
  if (!error && lines.length === 0) error = "Tambahkan minimal satu menu.";

  // Limit pesanan per hari (diatur admin): tolak bila melebihi sisa kuota hari yang dipesan.
  const saleDate = shiftDate(todayWIB(), day === "today" ? 0 : 1);
  if (!error) {
    const limit = await getOrderLimit(db);
    if (limit !== null) {
      const left = limit - (await countCups(db, saleDate));
      const want = lines.reduce((n, l) => n + l.qty, 0);
      if (left <= 0) error = `Pesanan untuk ${dayLabel} sudah penuh.`;
      else if (want > left) error = `Pesanan untuk ${dayLabel} hampir penuh. Kurangi jumlah pesananmu.`;
    }
  }

  if (error || !parsed.success) return { type: "error", message: error ?? "Input tidak valid" };

  // Pesanan dicatat pada tanggal hari yang dipilih (hari ini atau besok).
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
          itemPrice: l.item.price + l.extra,
          optionExtra: l.extra,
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
  const amount = lines.reduce((s, l) => s + (l.item.price + l.extra + l.addons.reduce((t, a) => t + a.price, 0)) * l.qty, 0);
  return { type: "success", message: `Terima kasih, ${parsed.data.buyerName}! Pesananmu sudah kami terima.`, amount };
}
