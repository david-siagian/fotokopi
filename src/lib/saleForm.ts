import { z } from "zod";
import { isIsoDate, shiftDate, todayWIB } from "./format";
import { firstIssue, issueField } from "./flash";
import { ORDER_DAYS_AHEAD } from "./orderHours";
import type { FormError } from "./formErrors.ts";

const saleInput = (maxDate: string) =>
  z.object({
    buyerName: z.string().trim().min(1, "Nama pembeli wajib diisi").max(80),
    menuItemId: z.coerce.number().int().positive("Pilih item"),
    qty: z.coerce.number().int().min(1, "Jumlah minimal 1").max(100),
    notes: z.string().trim().max(200).optional(),
    saleDate: z.string().refine((s) => isIsoDate(s) && s <= maxDate, "Tanggal tidak valid"),
    addonIds: z.array(z.coerce.number().int().positive()).max(20),
    paid: z.boolean(),
    ready: z.boolean(),
  });

export type SaleInput = z.infer<ReturnType<typeof saleInput>>;

const FIELD_NAMES = { buyerName: "buyer_name", menuItemId: "menu_item_id", saleDate: "sale_date", addonIds: "addon_ids" };

/** Baca form Tambah/Edit Penjualan. Kesalahan menyebut nama kolom form supaya bisa ditandai di dialog. */
export function readSaleForm(form: FormData, maxDate = shiftDate(todayWIB(), ORDER_DAYS_AHEAD)): { data: SaleInput; error?: never } | { data?: never; error: FormError } {
  const parsed = saleInput(maxDate).safeParse({
    buyerName: form.get("buyer_name"),
    menuItemId: form.get("menu_item_id"),
    qty: form.get("qty") || 1,
    notes: form.get("notes") || undefined,
    saleDate: form.get("sale_date"),
    addonIds: form.getAll("addon_ids"),
    paid: form.get("paid") === "1",
    ready: form.get("ready") === "1",
  });
  if (parsed.success) return { data: parsed.data };
  return { error: { message: firstIssue(parsed.error), ...issueField(parsed.error, FIELD_NAMES) } };
}

/** Cek nama, keterangan, dan tanggal di Edit Pesanan sebelum baris-barisnya diperiksa. */
export function checkOrderEditBasics(input: { buyerName: string; notes: string; saleDate: string }, maxDate: string): FormError | null {
  if (!input.buyerName || input.buyerName.length > 80) return { message: "Nama pemesan wajib diisi (maks. 80 huruf).", field: "buyer_name" };
  if (input.notes.length > 200) return { message: "Keterangan maksimal 200 huruf.", field: "notes" };
  if (!isIsoDate(input.saleDate) || input.saleDate > maxDate) return { message: "Tanggal pesanan tidak valid.", field: "sale_date" };
  return null;
}
