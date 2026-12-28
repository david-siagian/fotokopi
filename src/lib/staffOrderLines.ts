import type { Db } from "../db/client";
import { sales, type addons, type menuItems } from "../db/schema";
import type { FormError } from "./formErrors";
import { applicableChoices, newSalePrice, optionErrorAt, type SalePrice } from "./menuOptions";

export const MAX_NEW_ORDER_LINES = 20;

type Menu = Pick<typeof menuItems.$inferSelect, "id" | "name" | "price" | "options" | "isActive">;
type Addon = Pick<typeof addons.$inferSelect, "id" | "name" | "price">;
type OrderDetails = { buyerName: string; notes: string | null; saleDate: string };
type NewLine = SalePrice & {
  menuItemId: number;
  itemName: string;
  variant: string | null;
  qty: number;
  addons: Addon[];
};

export function planNewOrderLines(
  form: FormData,
  menu: ReadonlyMap<number, Menu>,
  addons: readonly Addon[],
  addonMap: ReadonlyMap<number, ReadonlySet<number>>,
): { lines: NewLine[]; error?: never } | { lines?: never; error: FormError } {
  const keys = new Set<string>();
  for (const name of form.keys()) {
    const key = /^item_(new_[1-9]\d*)$/.exec(name)?.[1];
    if (key) keys.add(key);
  }
  if (keys.size > MAX_NEW_ORDER_LINES) {
    return { error: { message: `Tambahkan maksimal ${MAX_NEW_ORDER_LINES} menu baru sekali simpan.` } };
  }

  const lines: NewLine[] = [];
  for (const key of keys) {
    const item = menu.get(Number(form.get(`item_${key}`)));
    if (!item?.isActive) {
      return { error: { message: "Pilih menu yang masih aktif.", field: `item_${key}` } };
    }
    const qty = Number(form.get(`qty_${key}`));
    if (!Number.isInteger(qty) || qty < 1 || qty > 100) {
      return { error: { message: `Jumlah ${item.name} harus 1–100.`, field: `qty_${key}` } };
    }

    const chosen = applicableChoices(item.options, item.options.map((_, index) => String(form.get(`opt_${key}_${index}`) ?? "")));
    const invalidOption = optionErrorAt(item, chosen);
    if (invalidOption) {
      return { error: { message: invalidOption.message, field: `opt_${key}_${invalidOption.index}` } };
    }

    const addonIds = new Set(form.getAll(`addon_${key}`).map(Number));
    const allowed = addonMap.get(item.id);
    const pickedAddons = addons.filter((a) => addonIds.has(a.id) && allowed?.has(a.id));
    if (pickedAddons.length !== addonIds.size || addonIds.size > 20) {
      return { error: { message: `Periksa kembali add-on untuk ${item.name}.`, field: `addon_${key}` } };
    }
    lines.push({
      menuItemId: item.id,
      itemName: item.name,
      variant: chosen.filter(Boolean).join(" · ") || null,
      ...newSalePrice(item, chosen),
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
      // Di batch yang sama, id penjualan tertinggi adalah baris yang baru dimasukkan.
      // Add-on yang berubah setelah validasi membatalkan batch melalui kolom addon_name yang wajib.
      statements.push(db.$client.prepare(
        `INSERT INTO sale_addons (sale_id, addon_id, addon_name, addon_price)
         SELECT (SELECT max(id) FROM sales), a.id, a.name, requested.value ->> '$.price'
         FROM json_each(?) AS requested
         LEFT JOIN menu_addons AS link ON link.menu_item_id = ? AND link.addon_id = requested.value ->> '$.id'
         LEFT JOIN addons AS a ON a.id = link.addon_id AND a.is_active = 1
           AND a.name = requested.value ->> '$.name' AND a.price = requested.value ->> '$.price'`,
      ).bind(JSON.stringify(picked.map(({ id, name, price }) => ({ id, name, price }))), line.menuItemId));
    }
    return statements;
  });
}
