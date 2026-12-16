import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "../db/client";
import { addons, menuItems, saleAddons, sales } from "../db/schema";
import { getMenuAddonMap } from "../db/queries";
import { isIsoDate, shiftDate, todayWIB } from "./format";
import { firstIssue, type Flash } from "./flash";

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
  const item = await db.query.menuItems.findFirst({
    where: and(eq(menuItems.id, input.menuItemId), eq(menuItems.isActive, true)),
  });
  // Pilihan varian (mis. Hot/Iced, Beans) harus salah satu dari daftar menu.
  const chosen = (item?.options ?? []).map((_, i) => String(form.get(`opt_${input.menuItemId}_${i}`) ?? ""));
  const badOption = item?.options.findIndex((g, i) => !g.choices.includes(chosen[i])) ?? -1;

  if (!item) return { ...fail("Item tidak ditemukan atau tidak aktif."), redirectDate };
  if (badOption >= 0) return { ...fail(`Pilih ${item.options[badOption].name.toLowerCase()} untuk ${item.name}.`), redirectDate };

  const chosenAddons = input.addonIds.length
    ? await db
        .select()
        .from(addons)
        .where(and(inArray(addons.id, [...new Set(input.addonIds)]), eq(addons.isActive, true)))
    : [];
  const allowedAddons = (await getMenuAddonMap(db)).get(item.id) ?? new Set<number>();
  const notAllowed = chosenAddons.find((a) => !allowedAddons.has(a.id));
  if (notAllowed) return { ...fail(`Add on "${notAllowed.name}" tidak tersedia untuk ${item.name}.`), redirectDate };
  const [created] = await db
    .insert(sales)
    .values({
      buyerName: input.buyerName,
      menuItemId: item.id,
      itemName: item.name,
      variant: chosen.length ? chosen.join(" · ") : null,
      itemPrice: item.price,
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
  const current = Number.isInteger(id) && id > 0 ? await db.query.sales.findFirst({ where: eq(sales.id, id) }) : undefined;
  if (!parsed.success) return fail(firstIssue(parsed.error));
  if (!current) return fail("Penjualan tidak ditemukan.");

  const input = parsed.data;
  const redirectDate = input.saleDate;
  const changed = input.menuItemId !== current.menuItemId;
  const item = await db.query.menuItems.findFirst({ where: eq(menuItems.id, input.menuItemId) });
  let error = "";
  let variant = current.variant;
  if (!item || (changed && !item.isActive)) {
    error = "Item tidak ditemukan atau tidak aktif.";
  } else if (item.options.length && (changed || form.has(`opt_${item.id}_0`))) {
    const chosen = item.options.map((_, i) => String(form.get(`opt_${item.id}_${i}`) ?? ""));
    const bad = item.options.findIndex((g, i) => !g.choices.includes(chosen[i]));
    if (bad >= 0) error = `Pilih ${item.options[bad].name.toLowerCase()} untuk ${item.name}.`;
    variant = chosen.join(" · ");
  } else if (changed) {
    variant = null;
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
      ...(changed && item ? { menuItemId: item.id, itemName: item.name, itemPrice: item.price } : {}),
      paidAt: input.paid ? (current.paidAt ?? now) : null,
      readyAt: input.ready ? (current.readyAt ?? now) : null,
    })
    .where(eq(sales.id, id));
  const allActive = await db.select().from(addons).where(eq(addons.isActive, true));
  // Add on hanya yang berlaku untuk menu ini. Add on lama yang tidak berlaku dibiarkan, kecuali menunya diganti.
  const allowed = (await getMenuAddonMap(db)).get(input.menuItemId) ?? new Set<number>();
  const activeAddons = allActive.filter((a) => allowed.has(a.id));
  const activeIds = new Set(activeAddons.map((a) => a.id));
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

export async function deleteSale(db: Db, form: FormData): Promise<SaleResult> {
  const id = Number(form.get("id"));
  if (!Number.isInteger(id) || id <= 0) return { flash: null };
  await db.delete(sales).where(eq(sales.id, id));
  return { flash: { type: "success", message: "Penjualan dihapus." } };
}
