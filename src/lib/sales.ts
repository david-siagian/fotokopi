import { and, eq, inArray, isNull } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "../db/client";
import { addons, menuItems, saleAddons, sales } from "../db/schema";
import { isIsoDate, rupiah, shiftDate, todayWIB } from "./format";
import { firstIssue, type Flash } from "./flash";
import { getMenuAddonMap, withBeans } from "../db/queries";
import { applicableChoices, editedVariant, hasSubmittedOptionFields, newSalePrice, optionError, repriceEdit, savedVariantChoices, type SalePrice } from "./menuOptions";

const SaleInput = z.object({
  buyerName: z.string().trim().min(1, "Nama pembeli wajib diisi").max(80),
  menuItemId: z.coerce.number().int().positive("Pilih item"),
  qty: z.coerce.number().int().min(1, "Jumlah minimal 1").max(100),
  notes: z.string().trim().max(200).optional(),
  saleDate: z.string().refine((s) => isIsoDate(s) && s <= shiftDate(todayWIB(), 1), "Tanggal tidak valid"),
  addonIds: z.array(z.coerce.number().int().positive()).max(20),
  paid: z.boolean(),
  ready: z.boolean(),
});

/** Hasil pemrosesan form: pesan flash (bila ada) dan tanggal tujuan redirect (bila berubah). */
export type SaleResult = { flash: Flash | null; redirectDate?: string };

const parseSaleForm = (form: FormData) =>
  SaleInput.safeParse({
    buyerName: form.get("buyer_name"),
    menuItemId: form.get("menu_item_id"),
    qty: form.get("qty") || 1,
    notes: form.get("notes") || undefined,
    saleDate: form.get("sale_date"),
    addonIds: form.getAll("addon_ids"),
    paid: form.get("paid") === "1",
    ready: form.get("ready") === "1",
  });

const fail = (message: string): SaleResult => ({ flash: { type: "error", message } });

export async function createSale(db: Db, form: FormData): Promise<SaleResult> {
  const parsed = parseSaleForm(form);
  if (!parsed.success) return fail(firstIssue(parsed.error));
  const input = parsed.data;
  const redirectDate = input.saleDate;
  const found = await db.query.menuItems.findFirst({
    where: and(eq(menuItems.id, input.menuItemId), eq(menuItems.isActive, true)),
  });
  if (!found) return { ...fail("Item tidak ditemukan atau tidak aktif."), redirectDate };
  // Staf boleh mencatat beans yang sedang habis untuk pembeli umum.
  const [item] = await withBeans(db, [found], "staff");
  const chosen = applicableChoices(item.options, item.options.map((_, i) => String(form.get(`opt_${input.menuItemId}_${i}`) ?? "")));
  const badOption = optionError(item, chosen);
  if (badOption) return { ...fail(badOption), redirectDate };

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
  const parsed = parseSaleForm(form);
  const current = Number.isInteger(id) && id > 0 ? await db.query.sales.findFirst({ where: and(eq(sales.id, id), isNull(sales.cancelledAt)) }) : undefined;
  if (!parsed.success) return fail(firstIssue(parsed.error));
  if (!current) return fail("Penjualan tidak ditemukan.");

  const input = parsed.data;
  const redirectDate = input.saleDate;
  const changed = input.menuItemId !== current.menuItemId;
  const found = await db.query.menuItems.findFirst({ where: eq(menuItems.id, input.menuItemId) });
  const item = found ? (await withBeans(db, [found], "staff"))[0] : undefined;
  let error: string | null = null;
  let variant = current.variant;
  let price: SalePrice | null = null;
  if (!item || (changed && !item.isActive)) {
    error = "Item tidak ditemukan atau tidak aktif.";
  } else if (item.options.length && (changed || hasSubmittedOptionFields(form, item.id, item.options))) {
    const chosen = applicableChoices(item.options, item.options.map((_, i) => String(form.get(`opt_${item.id}_${i}`) ?? "")));
    // Varian lama boleh dipertahankan walau pilihannya sudah dihapus dari menu.
    const saved = changed ? [] : savedVariantChoices(current.variant, item.options, current.optionPriceDetails);
    error = optionError(item, chosen, changed ? undefined : saved);
    const result = repriceEdit(current, item, chosen, form.get("confirmed_item_price"));
    if (result && "needsConfirmation" in result) {
      return { ...fail(`Periksa harga ${item.name} sebelum menyimpan. Harga per gelas sebelumnya ${rupiah(current.itemPrice)} tanpa add-on.`), redirectDate };
    }
    variant = editedVariant(changed || result?.optionPriceDetails === null ? null : current.variant, chosen, saved, changed ? null : current.optionPriceDetails);
    price = result;
  } else if (changed) {
    variant = null;
    price = newSalePrice(item, []);
  }
  if (error) return { ...fail(error), redirectDate };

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
  return { flash: { type: "success", message: `${row.itemName} milik ${row.buyerName} dibatalkan. Pulihkan lewat Pesanan → Batal.` } };
}
