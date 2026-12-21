import { z } from "zod";
import type { Db } from "../db/client";
import { getOrderSubmitContext } from "../db/queries";
import { dayClosedMessage, dayState, type OrderDay } from "./orderHours";
import { shiftDate, todayWIB } from "./format";
import { firstIssue, type Flash } from "./flash";
import { applicableChoices, newSalePrice, optionError, type SalePrice } from "./menuOptions";

const OrderInput = z.object({
  buyerName: z.string().trim().min(1, "Nama pemesan wajib diisi").max(80),
  notes: z.string().trim().max(200).optional(),
});

/**
 * Memproses form pemesanan publik. Mengembalikan pesan flash untuk ditampilkan setelah redirect,
 * atau null bila permintaan diabaikan diam-diam (bot yang mengisi honeypot).
 */
/** Hasil pemesanan; `lines` (ringkasan menu per baris) hanya untuk notifikasi admin, tidak ikut ke cookie flash. */
export type OrderResult = Flash & { lines?: string[] };

export async function handleOrderForm(db: Db, form: FormData): Promise<OrderResult | null> {
  // Honeypot: bot mengisi kolom tersembunyi ini.
  if (String(form.get("website") ?? "") !== "") return null;

  // Hari yang dipesan: hari ini atau besok (bawaan besok).
  const day: OrderDay = form.get("order_day") === "today" ? "today" : "tomorrow";
  const dayLabel = day === "today" ? "hari ini" : "besok";
  const saleDate = shiftDate(todayWIB(), day === "today" ? 0 : 1);

  // Semua data validasi (pengaturan jam/kuota, menu, add-on, cup terpesan) diambil dalam 1 perjalanan D1.
  const { hours, todayCutoff, orderLimit, openDays, menu, addonList, existingCups } = await getOrderSubmitContext(db, saleDate);

  // Di luar jam pemesanan / batas jam hari ini (diatur admin) pesanan ditolak.
  const gate = dayState(day, hours, todayCutoff.enabled ? todayCutoff.time : null, new Date(), openDays);
  if (!gate.open) return { type: "error", message: dayClosedMessage(gate) };

  const parsed = OrderInput.safeParse({ buyerName: form.get("buyer_name"), notes: form.get("notes") || undefined });

  type Line = { item: (typeof menu)[number]; qty: number; variant: string | null; price: SalePrice; addons: typeof addonList };
  const lines: Line[] = [];
  const qtyByRecipe = new Map<string, { name: string; qty: number }>();
  let error: string | null = parsed.success ? null : firstIssue(parsed.error);

  const indices = [...new Set([...form.keys()].map((k) => /^item_(\d+)$/.exec(k)?.[1]).filter((v): v is string => !!v))];
  if (indices.length > 20) return { type: "error", message: "Maksimal 20 racikan berbeda dalam satu pesanan." };
  let menuWithChangedAddons: string | undefined;
  for (const n of indices) {
    if (error) break;
    const item = menu.find((m) => String(m.id) === String(form.get(`item_${n}`)));
    if (!item) {
      error = "Menu tidak ditemukan atau sudah tidak tersedia.";
      break;
    }
    const qty = Number(form.get(`qty_${n}`) || 1);
    if (!Number.isInteger(qty) || qty < 1 || qty > 50) {
      error = `Jumlah ${item.name} harus 1–50.`;
      break;
    }
    const chosen = applicableChoices(item.options, item.options.map((_, i) => String(form.get(`opt_${n}_${i}`) ?? "")));
    error = optionError(item, chosen);
    if (error) break;
    const ids = new Set(form.getAll(`addon_${n}`).map(String));
    const chosenAddons = addonList.filter((a) => ids.has(String(a.id)) && item.addonIds.includes(a.id));
    if (chosenAddons.length !== ids.size) menuWithChangedAddons ??= item.name;
    const recipe = JSON.stringify([item.id, chosen, chosenAddons.map((a) => a.id).sort((a, b) => a - b)]);
    qtyByRecipe.set(recipe, { name: item.name, qty: (qtyByRecipe.get(recipe)?.qty ?? 0) + qty });
    lines.push({
      item,
      qty,
      variant: chosen.filter(Boolean).join(" · ") || null,
      price: newSalePrice(item, chosen),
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

  const amount = lines.reduce((s, l) => s + (l.price.itemPrice + l.addons.reduce((t, a) => t + a.price, 0)) * l.qty, 0);
  const quoted = form.get("quoted_total");
  const matchesQuote = typeof quoted === "string" && /^\d+$/.test(quoted) && Number(quoted) === amount;
  if (menuWithChangedAddons || !matchesQuote) {
    const message = menuWithChangedAddons
      ? `Ada tambahan yang sudah tidak tersedia untuk ${menuWithChangedAddons}. Periksa isi keranjang dan totalnya sebelum mengirim ulang.`
      : "Harga pesanan perlu dikonfirmasi lagi. Periksa total yang tertera sebelum mengirim.";
    return { type: "error", message, reviewCart: true };
  }
  const oversized = [...qtyByRecipe.values()].find((recipe) => recipe.qty > 50);
  if (oversized) {
    return { type: "error", message: `Maksimal 50 gelas untuk racikan ${oversized.name} yang sama. Kurangi jumlahnya.`, reviewCart: true };
  }

  // Tulis seluruh item, add-on, dan pengecekan kuota dalam 1 batch (1 transaksi SQLite atomik).
  const stmts: ReturnType<Db["$client"]["prepare"]>[] = [];
  for (const l of lines) {
    stmts.push(
      db.$client
        .prepare(
          `INSERT INTO sales (buyer_name, menu_item_id, item_name, variant, item_price, option_extra, option_price_details, qty, notes, sale_date, source)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'order')`,
        )
        .bind(
          parsed.data.buyerName,
          l.item.id,
          l.item.name,
          l.variant,
          l.price.itemPrice,
          l.price.optionExtra,
          JSON.stringify(l.price.optionPriceDetails),
          l.qty,
          parsed.data.notes ?? null,
          saleDate,
        ),
    );
    if (l.addons.length) {
      // Cek lagi di transaksi yang sama bila katalog berubah setelah validasi.
      stmts.push(
        db.$client
          .prepare(
            `INSERT INTO sale_addons (sale_id, addon_id, addon_name, addon_price)
             SELECT (SELECT max(id) FROM sales), requested.value ->> '$.id', a.name, requested.value ->> '$.price'
             FROM json_each(?) AS requested
             LEFT JOIN menu_addons AS link ON link.menu_item_id = ? AND link.addon_id = requested.value ->> '$.id'
             LEFT JOIN addons AS a ON a.id = link.addon_id AND a.is_active = 1
               AND a.name = requested.value ->> '$.name' AND a.price = requested.value ->> '$.price'`,
          )
          .bind(JSON.stringify(l.addons.map(({ id, name, price }) => ({ id, name, price }))), l.item.id),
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
    if (msg.includes("NOT NULL constraint failed: sale_addons.addon_name")) {
      return { type: "error", message: "Ada tambahan yang berubah. Periksa isi keranjang dan totalnya sebelum mengirim ulang.", reviewCart: true };
    }
    if (orderLimit !== null && msg.includes("settings.key")) {
      return { type: "error", message: `Pesanan untuk ${dayLabel} sudah penuh atau sisa kuota tidak mencukupi.` };
    }
    throw e;
  }

  const summary = lines.map(
    (l) => `${l.qty}× ${l.item.name}${l.variant ? ` (${l.variant})` : ""}${l.addons.length ? ` + ${l.addons.map((a) => a.name).join(", ")}` : ""}`,
  );
  return { type: "success", message: `Terima kasih, ${parsed.data.buyerName}! Pesananmu sudah kami terima.`, amount, lines: summary };
}
