import { z } from "zod";
import type { Db } from "../db/client";
import { getOrderSubmitContext } from "../db/queries";
import { dayClosedMessage, dayState } from "./orderHours";
import { shortDate, todayWIB } from "./format";
import { MAX_PICKUP_DAYS, pickupDay, submittedPickupDate } from "./pickupDates";
import { firstIssue, type Flash } from "./flash";
import { optionError, optionExtra } from "./menuOptions";
import { MAX_CART_LINES, MAX_RECIPE_QTY } from "./orderCart";

const OrderInput = z.object({
  buyerName: z.string().trim().min(1, "Nama pemesan wajib diisi").max(80),
  notes: z.string().trim().max(200).optional(),
});

/**
 * Memproses form pemesanan publik. Mengembalikan pesan flash untuk ditampilkan setelah redirect,
 * atau null bila permintaan diabaikan diam-diam (bot yang mengisi honeypot).
 */
export async function handleOrderForm(db: Db, form: FormData, now = new Date()): Promise<Flash | null> {
  // Honeypot: bot mengisi kolom tersembunyi ini.
  if (String(form.get("website") ?? "") !== "") return null;

  const today = todayWIB(now);
  const saleDate = submittedPickupDate(form, today);
  if (!saleDate) return { type: "error", message: `Pilih tanggal pengambilan dari hari ini sampai ${MAX_PICKUP_DAYS} hari ke depan.` };
  const day = pickupDay(saleDate, today);
  const dayLabel = day === "today" ? "hari ini" : day === "tomorrow" ? "besok" : shortDate(saleDate);

  // Semua data validasi (pengaturan jam/kuota, menu, add-on, cup terpesan) diambil dalam 1 perjalanan D1.
  const { hours, todayCutoff, orderLimit, menu, addonList, existingCups } = await getOrderSubmitContext(db, saleDate);

  // Di luar jam pemesanan / batas jam hari ini (diatur admin) pesanan ditolak.
  const gate = dayState(day, hours, todayCutoff.enabled ? todayCutoff.time : null, now);
  if (!gate.open) return { type: "error", message: dayClosedMessage(gate) };

  const parsed = OrderInput.safeParse({ buyerName: form.get("buyer_name"), notes: form.get("notes") || undefined });

  type Line = { item: (typeof menu)[number]; qty: number; variant: string | null; extra: number; addons: typeof addonList };
  const lines: Line[] = [];
  let error: string | null = parsed.success ? null : firstIssue(parsed.error);

  const indices = [...new Set([...form.keys()].map((k) => /^item_(\d+)$/.exec(k)?.[1]).filter((v): v is string => !!v))];
  if (indices.length > MAX_CART_LINES) {
    return { type: "error", message: `Maksimal ${MAX_CART_LINES} racikan per pesanan.` };
  }
  for (const n of indices) {
    if (error) break;
    const item = menu.find((m) => String(m.id) === String(form.get(`item_${n}`)));
    if (!item) {
      error = "Menu tidak ditemukan atau sudah tidak tersedia.";
      break;
    }
    const qty = Math.floor(Number(form.get(`qty_${n}`) || 1));
    if (!Number.isFinite(qty) || qty < 1 || qty > MAX_RECIPE_QTY) {
      error = `Jumlah ${item.name} harus 1–${MAX_RECIPE_QTY} per racikan.`;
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

  // Limit pesanan per hari (diatur admin): tolak cepat sebelum menulis bila sisa kuota tidak cukup.
  const want = lines.reduce((n, l) => n + l.qty, 0);
  if (!error && orderLimit !== null) {
    const left = orderLimit - existingCups;
    if (left <= 0) error = `Pesanan untuk ${dayLabel} sudah penuh.`;
    else if (want > left) error = `Pesanan untuk ${dayLabel} hampir penuh. Kurangi jumlah pesananmu.`;
  }

  if (error || !parsed.success) return { type: "error", message: error ?? "Input tidak valid" };

  // Tulis seluruh item, add-on, dan pengecekan kuota dalam 1 batch (1 transaksi SQLite atomik).
  const stmts: ReturnType<Db["$client"]["prepare"]>[] = [];
  for (const l of lines) {
    stmts.push(
      db.$client
        .prepare(
          `INSERT INTO sales (buyer_name, menu_item_id, item_name, variant, item_price, option_extra, qty, notes, sale_date, source)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'order')`,
        )
        .bind(
          parsed.data.buyerName,
          l.item.id,
          l.item.name,
          l.variant,
          l.item.price + l.extra,
          l.extra,
          l.qty,
          parsed.data.notes ?? null,
          saleDate,
        ),
    );
    if (l.addons.length) {
      const placeholders = l.addons.map(() => "(last_insert_rowid(), ?, ?, ?)").join(", ");
      const params = l.addons.flatMap((a) => [a.id, a.name, a.price]);
      stmts.push(
        db.$client
          .prepare(`INSERT INTO sale_addons (sale_id, addon_id, addon_name, addon_price) VALUES ${placeholders}`)
          .bind(...params),
      );
    }
  }
  if (orderLimit !== null) {
    // Penjaga kuota atomik: bila dua pesanan masuk bersamaan dan total cup melebihi limit,
    // paksa pelanggaran NOT NULL pada settings.key agar D1 me-rollback seluruh batch.
    stmts.push(
      db.$client
        .prepare(
          `INSERT INTO settings (key, value)
           SELECT NULL, ''
           WHERE (SELECT coalesce(sum(qty), 0) FROM sales WHERE sale_date = ? AND cancelled_at IS NULL) > ?`,
        )
        .bind(saleDate, orderLimit),
    );
  }
  try {
    await db.$client.batch(stmts);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    if (orderLimit !== null && msg.includes("settings.key")) {
      return { type: "error", message: `Pesanan untuk ${dayLabel} sudah penuh atau sisa kuota tidak mencukupi.` };
    }
    throw e;
  }

  const amount = lines.reduce((s, l) => s + (l.item.price + l.extra + l.addons.reduce((t, a) => t + a.price, 0)) * l.qty, 0);
  return { type: "success", message: `Terima kasih, ${parsed.data.buyerName}! Pesananmu sudah kami terima.`, amount };
}
