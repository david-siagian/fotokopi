// Kesalahan isian untuk form di dalam dialog (Sheet): ditampilkan di dalam form itu, dialog tetap
// terbuka dan isian tidak hilang. Dipakai server (penolakan) dan browser (cek sebelum kirim).

/** Dikirim handler submit di Layout untuk form di dalam dialog; server lalu menjawab penolakan dengan JSON 422. */
export const FORM_DIALOG_HEADER = "x-form-dialog";

/** Letak kesalahan: nama field, dan urutannya bila namanya dipakai beberapa baris (mis. bahan resep). */
export type FieldRef = { field: string; index?: number };
/** Bidang koreksi bisa berbeda dari baris tempat pesan ditampilkan. */
export type ErrorLocation = FieldRef & { clearOn?: FieldRef };
export type FormError = { message: string } & Partial<ErrorLocation>;

export function wantsInlineError(request: Request) {
  return request.headers.get(FORM_DIALOG_HEADER) === "1";
}

export function inlineFormError(message: string, at?: ErrorLocation) {
  return new Response(JSON.stringify({ error: message, field: at?.field, index: at?.index, clearOn: at?.clearOn }), {
    status: 422,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });
}

export type RecipeRow = { name: string; qty: number; unit: string };

/** Baris bahan resep: baris yang nama dan takarannya kosong dilewati; kesalahan pertama menunjuk field barisnya. */
export function checkRecipeRows(input: { names: string[]; qtys: string[]; units: string[] }): { rows: RecipeRow[] } | { error: FormError & FieldRef } {
  const rows: RecipeRow[] = [];
  for (let index = 0; index < input.names.length; index++) {
    const name = (input.names[index] ?? "").trim();
    const rawQty = (input.qtys[index] ?? "").trim();
    const unit = (input.units[index] ?? "").trim();
    if (!name && !rawQty) continue;
    const fail = (message: string, field: string) => ({ error: { message, field, index } });
    if (!name) return fail("Nama bahan wajib diisi", "name");
    if (name.length > 60) return fail("Nama bahan maksimal 60 huruf", "name");
    if (!rawQty) return fail("Takaran wajib diisi", "qty");
    const qty = Number(rawQty);
    if (!Number.isFinite(qty)) return fail("Takaran harus berupa angka", "qty");
    if (qty <= 0) return fail("Takaran harus lebih dari 0", "qty");
    if (qty > 100_000) return fail("Takaran maksimal 100.000", "qty");
    if (!unit) return fail("Satuan wajib diisi", "unit");
    if (unit.length > 20) return fail("Satuan maksimal 20 huruf", "unit");
    rows.push({ name, qty, unit });
  }
  return { rows };
}

type Validity = Pick<ValidityState, "valueMissing" | "badInput" | "rangeUnderflow" | "rangeOverflow" | "tooLong" | "typeMismatch" | "stepMismatch">;

/** Pesan Bahasa Indonesia untuk cek bawaan browser (required, min, max, ...), ditampilkan di dalam dialog. */
export function validityMessage(v: Validity, attrs: { min?: string; max?: string; maxLength?: number }) {
  if (v.valueMissing) return "Wajib diisi";
  if (v.badInput) return "Isi dengan angka";
  if (v.rangeUnderflow) return `Minimal ${attrs.min}`;
  if (v.rangeOverflow) return `Maksimal ${attrs.max}`;
  if (v.tooLong) return `Maksimal ${attrs.maxLength} huruf`;
  if (v.stepMismatch) return "Isi dengan bilangan bulat";
  return "Isian belum sesuai";
}
