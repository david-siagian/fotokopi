import type { Db } from "../db/client";
import type { menuItems, addons } from "../db/schema";
import { sales } from "../db/schema";
import { isIsoDate } from "./format";
import { optionError, optionExtra } from "./menuOptions";

export const MAX_NEW_ORDER_LINES = 20;

type Menu = Pick<typeof menuItems.$inferSelect, "id" | "name" | "price" | "options" | "isActive">;
type Addon = Pick<typeof addons.$inferSelect, "id" | "name" | "price">;

type OrderDetails = { buyerName: string; notes: string | null; saleDate: string };

export function staffOrderDetails(form: FormData, maxDate: string): OrderDetails | { error: string } {
  const buyerName = String(form.get("buyer_name") ?? "").trim();
  const notes = String(form.get("notes") ?? "").trim();
  const saleDate = String(form.get("sale_date") ?? "");
  if (!buyerName || buyerName.length > 80) return { error: "Nama pemesan wajib diisi (maks. 80 huruf)." };
  if (notes.length > 200) return { error: "Keterangan maksimal 200 huruf." };
  if (!isIsoDate(saleDate) || saleDate > maxDate) return { error: "Tanggal pesanan tidak valid." };
  return { buyerName, notes: notes || null, saleDate };
}

type NewLine = {
  menuItemId: number;
  itemName: string;
  variant: string | null;
  itemPrice: number;
  optionExtra: number;
  qty: number;
  addons: Addon[];
};

export function planNewOrderLines(
  form: FormData,
  menu: ReadonlyMap<number, Menu>,
  addons: readonly Addon[],
  addonMap: ReadonlyMap<number, ReadonlySet<number>>,
): { lines: NewLine[] } | { error: string } {
  const keys = new Set<string>();
  for (const name of form.keys()) {
    const key = /^item_(new_[1-9]\d*)$/.exec(name)?.[1];
    if (key) keys.add(key);
  }
  if (keys.size > MAX_NEW_ORDER_LINES) {
    return { error: `Tambahkan maksimal ${MAX_NEW_ORDER_LINES} baris menu sekaligus.` };
  }

  const lines: NewLine[] = [];
  for (const key of keys) {
    const item = menu.get(Number(form.get(`item_${key}`)));
    if (!item?.isActive) return { error: "Pilih menu yang masih aktif untuk setiap baris." };
    const qty = Number(form.get(`qty_${key}`));
    if (!Number.isInteger(qty) || qty < 1 || qty > 100) return { error: `Jumlah ${item.name} harus 1–100.` };

    const chosen = item.options.map((_, index) => String(form.get(`opt_${key}_${index}`) ?? ""));
    const invalidOption = optionError(item, chosen);
    if (invalidOption) return { error: invalidOption };

    const addonIds = new Set(form.getAll(`addon_${key}`).map(Number));
    const allowed = addonMap.get(item.id);
    const pickedAddons = addons.filter((a) => addonIds.has(a.id) && allowed?.has(a.id));
    if (pickedAddons.length !== addonIds.size || addonIds.size > 20) {
      return { error: `Periksa kembali add-on untuk ${item.name}.` };
    }
    const extra = optionExtra(item.options, chosen);
    lines.push({
      menuItemId: item.id,
      itemName: item.name,
      variant: chosen.length ? chosen.join(" · ") : null,
      itemPrice: item.price + extra,
      optionExtra: extra,
      qty,
      addons: pickedAddons,
    });
  }
  return { lines };
}

export function newOrderStatements(
  db: Db,
  details: OrderDetails,
  lines: NewLine[],
  status: { paidAt: Date | null; readyAt: Date | null },
) {
  return lines.flatMap(({ addons: picked, ...line }) => {
    const insert = db.insert(sales).values({ ...details, ...line, ...status }).toSQL();
    const statements = [db.$client.prepare(insert.sql).bind(...insert.params)];
    if (picked.length) {
      // Batch D1 menjalankan insert add-on tepat sesudah insert baris pemiliknya.
      const placeholders = picked.map(() => "(last_insert_rowid(), ?, ?, ?)").join(", ");
      statements.push(db.$client
        .prepare(`INSERT INTO sale_addons (sale_id, addon_id, addon_name, addon_price) VALUES ${placeholders}`)
        .bind(...picked.flatMap((a) => [a.id, a.name, a.price])));
    }
    return statements;
  });
}
