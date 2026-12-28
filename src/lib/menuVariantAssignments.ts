import type { ErrorLocation } from "./formErrors";
import {
  getSharedAssignment, hasIcedServing, iceModeSchema, SHARED_GROUP_NAMES, SHARED_GROUPS,
  type SharedAssignment, type SharedGroupKey, type SharedVariants, type StoredSharedVariants, type VariantMenu,
} from "./sharedVariants";

export const menuGroupFields = (key: SharedGroupKey) => ({
  enabled: `enabled-${key}`, choices: `choices-${key}`, iceMode: "ice-mode",
});

export function readVariantAssignment(
  menu: VariantMenu, key: SharedGroupKey, choiceCount: number, previous: SharedAssignment,
  enabled: boolean, indices: FormDataEntryValue[], modeValue: FormDataEntryValue | null,
): { assignment: SharedAssignment } | { error: string; stale?: true } {
  if (indices.some((index) => typeof index !== "string" || !/^\d+$/.test(index) || Number(index) >= choiceCount)) {
    return { error: "Pilihan racikan tidak valid. Muat ulang sebelum menyimpan.", stale: true };
  }
  if (enabled && !indices.length) {
    return { error: `Pilih minimal satu opsi ${SHARED_GROUP_NAMES[key]}, atau nonaktifkan varian ini.` };
  }
  let iceMode = previous.iceMode;
  if (key === "ice" && enabled) {
    const mode = iceModeSchema.safeParse(modeValue);
    if (!mode.success) return { error: "Pilih cara tampil Ice Level." };
    if (mode.data === "iced" && !hasIcedServing(menu) && (!previous.enabled || previous.iceMode !== "iced")) {
      return { error: "Tambahkan Iced di Penyajian atau pilih Langsung tampil." };
    }
    iceMode = mode.data;
  }

  const choices = enabled ? [...new Set(indices.map(Number))] : previous.choices;
  return { assignment: { ...previous, enabled, choices, ...(iceMode ? { iceMode } : {}) } };
}

/** Ubah hanya relasi menu yang dibuka. Nama, harga, dan relasi menu lain berasal dari katalog tersimpan. */
export function readVariantsForMenu(
  form: FormData, menu: VariantMenu, catalog: SharedVariants, stored?: StoredSharedVariants,
): { config: SharedVariants; changed: boolean } | { error: string; stale?: true; field?: ErrorLocation } {
  const submitted = form.getAll("menu_id");
  if (submitted.length !== 1 || submitted[0] !== String(menu.id)) {
    return { error: "Menu yang dikirim tidak sesuai. Muat ulang sebelum menyimpan.", stale: true };
  }

  const menus = { ...stored?.menus };
  const assignments = { ...menus[menu.id] };
  let changed = false;
  for (const key of SHARED_GROUPS) {
    const previous = getSharedAssignment(catalog, menu, key);
    if (!previous) continue;
    const fields = menuGroupFields(key);
    const result = readVariantAssignment(menu, key, catalog.groups[key].length, previous,
      form.has(fields.enabled), form.getAll(fields.choices), form.get(fields.iceMode));
    if ("error" in result) return { ...result, field: { field: fields.enabled } };

    const next = result.assignment;
    const sameChoices = next.choices.length === previous.choices.length &&
      next.choices.every((value) => previous.choices.includes(value));
    if (next.enabled === previous.enabled && next.iceMode === previous.iceMode && sameChoices) continue;
    assignments[key] = { ...next, choices: sameChoices ? previous.choices : next.choices };
    changed = true;
  }
  if (changed) menus[menu.id] = assignments;
  return { config: { ...catalog, menus }, changed };
}
