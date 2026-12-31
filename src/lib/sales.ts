import { and, eq, inArray, isNull } from "drizzle-orm";
import type { Db } from "../db/client";
import { addons, menuItems, saleAddons, sales } from "../db/schema";
import { rupiah } from "./format";
import type { Flash } from "./flash";
import type { FieldRef } from "./formErrors.ts";
import { readSaleForm } from "./saleForm";
import { getMenuAddonMap, withBeans } from "../db/queries";
import { notifyReadyBuyers } from "./buyerNotify";
import { applicableChoices, editedSaleVariant, hasSubmittedOptionFields, newSalePrice, optionErrorAt, repriceEdit, savedVariantChoices, type SalePrice } from "./menuOptions";

/**
 * Hasil pemrosesan form: pesan flash (bila ada) dan tanggal tujuan redirect (bila berubah).
 * Kesalahan isian membawa `at` (kolom yang salah); `stale`: data di halaman sudah usang, muat ulang.
 */
export type SaleResult = { flash: Flash | null; redirectDate?: string; at?: FieldRef; stale?: boolean };

const fail = (message: string, at?: FieldRef): SaleResult => ({ flash: { type: "error", message }, at });

export async function createSale(db: Db, form: FormData): Promise<SaleResult> {
  const parsed = readSaleForm(form);
  if (parsed.error) return fail(parsed.error.message, parsed.error.field ? { field: parsed.error.field } : undefined);
  const input = parsed.data;
  const redirectDate = input.saleDate;
  const found = await db.query.menuItems.findFirst({
    where: and(eq(menuItems.id, input.menuItemId), eq(menuItems.isActive, true)),
  });
  if (!found) return { ...fail("Item tidak ditemukan atau tidak aktif.", { field: "menu_item_id" }), redirectDate };
  // Staf boleh mencatat beans yang sedang habis untuk pembeli umum.
  const [item] = await withBeans(db, [found], "staff");
  const chosen = applicableChoices(item.options, item.options.map((_, i) => String(form.get(`opt_${input.menuItemId}_${i}`) ?? "")));
  const badOption = optionErrorAt(item, chosen);
  if (badOption) return { ...fail(badOption.message, { field: `opt_${item.id}_${badOption.index}` }), redirectDate };

  const chosenAddons = input.addonIds.length
    ? await db
        .select()
        .from(addons)
        .where(and(inArray(addons.id, [...new Set(input.addonIds)]), eq(addons.isActive, true)))
    : [];
  const allowedAddons = (await getMenuAddonMap(db)).get(found.id) ?? new Set<number>();
  const notAllowed = chosenAddons.find((a) => !allowedAddons.has(a.id));
  if (notAllowed) return { ...fail(`Add on "${notAllowed.name}" tidak tersedia untuk ${found.name}.`), redirectDate };
  const [created] = await db
    .insert(sales)
    .values({
      buyerName: input.buyerName,
      menuItemId: item.id,
      itemName: item.name,
      variant: chosen.filter(Boolean).join(" · ") || null,
      ...newSalePrice(item, chosen),
      qty: input.qty,
      notes: input.notes ?? null,
      saleDate: input.saleDate,
      paidAt: input.paid ? new Date() : null,
      readyAt: input.ready ? new Date() : null,
    })
    .returning({ id: sales.id });
  if (chosenAddons.length) {
    try {
      await db.insert(saleAddons).values(
        chosenAddons.map((a) => ({ saleId: created.id, addonId: a.id, addonName: a.name, addonPrice: a.price })),
      );
    } catch (e) {
      await db.delete(sales).where(eq(sales.id, created.id));
      throw e;
    }
  }
  return { flash: { type: "success", message: `Penjualan untuk ${input.buyerName} tersimpan.` }, redirectDate };
}

export async function editSale(db: Db, form: FormData): Promise<SaleResult> {
  const id = Number(form.get("id"));
  const parsed = readSaleForm(form);
  const current = Number.isInteger(id) && id > 0 ? await db.query.sales.findFirst({ where: and(eq(sales.id, id), isNull(sales.cancelledAt)) }) : undefined;
  if (parsed.error) return fail(parsed.error.message, parsed.error.field ? { field: parsed.error.field } : undefined);
  if (!current) return { ...fail("Penjualan tidak ditemukan."), stale: true };

  const input = parsed.data;
  const redirectDate = input.saleDate;
  const changed = input.menuItemId !== current.menuItemId;
  const found = await db.query.menuItems.findFirst({ where: eq(menuItems.id, input.menuItemId) });
  const item = found ? (await withBeans(db, [found], "staff"))[0] : undefined;
  let error: { message: string; at: FieldRef } | null = null;
  let variant = current.variant;
  let price: SalePrice | null = null;
  if (!item || (changed && !item.isActive)) {
    error = { message: "Item tidak ditemukan atau tidak aktif.", at: { field: "menu_item_id" } };
  } else if (item.options.length && (changed || hasSubmittedOptionFields(form, item.id, item.options))) {
    const chosen = applicableChoices(item.options, item.options.map((_, i) => String(form.get(`opt_${item.id}_${i}`) ?? "")));
    // Varian lama boleh dipertahankan walau pilihannya sudah dihapus dari menu.
    const saved = changed ? [] : savedVariantChoices(current.variant, item.options, current.optionPriceDetails);
    const bad = optionErrorAt(item, chosen, changed ? undefined : saved);
    if (bad) error = { message: bad.message, at: { field: `opt_${item.id}_${bad.index}` } };
    const result = repriceEdit(current, item, chosen, form.get("confirmed_item_price"));
    if (result && "needsConfirmation" in result) {
      return { ...fail(`Periksa harga ${item.name} sebelum menyimpan. Harga per gelas sebelumnya ${rupiah(current.itemPrice)} tanpa add-on.`, { field: "confirmed_item_price" }), redirectDate };
    }
    variant = editedSaleVariant(current, item, chosen, saved, result);
    price = result;
  } else if (changed) {
    variant = null;
    price = newSalePrice(item, []);
  }
  if (error) return { ...fail(error.message, error.at), redirectDate };

  const now = new Date();
  await db
    .update(sales)
    .set({
      buyerName: input.buyerName,
      notes: input.notes ?? null,
      qty: input.qty,
      saleDate: input.saleDate,
      variant,
      ...(changed && item ? { menuItemId: item.id, itemName: item.name } : {}),
      ...price,
      paidAt: input.paid ? (current.paidAt ?? now) : null,
      readyAt: input.ready ? (current.readyAt ?? now) : null,
    })
    .where(eq(sales.id, id));
  const allActive = await db.select().from(addons).where(eq(addons.isActive, true));
  // Add on hanya yang berlaku untuk menu ini. Add on lama yang tidak berlaku dibiarkan, kecuali menunya diganti.
  const allowed = (await getMenuAddonMap(db)).get(input.menuItemId) ?? new Set<number>();
  const activeAddons = allActive.filter((a) => allowed.has(a.id));
  const activeIds = new Set(allActive.map((a) => a.id));
  const wanted = new Set(input.addonIds);
  const have = await db.select().from(saleAddons).where(eq(saleAddons.saleId, id));
  const haveIds = new Set(have.map((a) => a.addonId));
  // Add on yang sudah nonaktif tidak ada di formulir, jadi dibiarkan apa adanya.
  const drop = have
    .filter((a) => a.addonId !== null && ((changed && !allowed.has(a.addonId)) || (activeIds.has(a.addonId) && !wanted.has(a.addonId))))
    .map((a) => a.id);
  const add = activeAddons.filter((a) => wanted.has(a.id) && !haveIds.has(a.id));
  if (drop.length) await db.delete(saleAddons).where(inArray(saleAddons.id, drop));
  if (add.length) {
    await db.insert(saleAddons).values(add.map((a) => ({ saleId: id, addonId: a.id, addonName: a.name, addonPrice: a.price })));
  }
  if (input.ready) notifyReadyBuyers(db, [id]);
  return { flash: { type: "success", message: `Penjualan ${input.buyerName} diperbarui.` }, redirectDate };
}

export async function cancelSale(db: Db, form: FormData): Promise<SaleResult> {
  const id = Number(form.get("id"));
  if (!Number.isInteger(id) || id <= 0) return { flash: null };
  const [row] = await db
    .update(sales)
    .set({ cancelledAt: new Date() })
    .where(and(eq(sales.id, id), isNull(sales.cancelledAt)))
    .returning({ buyerName: sales.buyerName, itemName: sales.itemName });
  if (!row) return { flash: null };
  notifyReadyBuyers(db, [id]);
  return { flash: { type: "success", message: `${row.itemName} milik ${row.buyerName} dibatalkan. Pulihkan lewat Pesanan → Batal.` } };
}
