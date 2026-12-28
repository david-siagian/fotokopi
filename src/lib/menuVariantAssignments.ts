import type { ErrorLocation } from "./formErrors";
import {
  getSharedAssignment, iceAvailability, SHARED_GROUP_NAMES, SHARED_GROUPS,
  type SharedAssignment, type SharedGroupKey, type SharedVariants, type StoredSharedVariants, type VariantMenu,
} from "./sharedVariants";

export const menuGroupFields = (key: SharedGroupKey) => ({
  enabled: `enabled-${key}`, choices: `choices-${key}`,
});

export function readVariantAssignment(
  key: SharedGroupKey, choiceCount: number, previous: SharedAssignment,
  enabled: boolean, indices: FormDataEntryValue[],
): { assignment: SharedAssignment } | { error: string; stale?: true } {
  if (indices.some((index) => typeof index !== "string" || !/^\d+$/.test(index) || Number(index) >= choiceCount)) {
    return { error: "Pilihan racikan tidak valid. Muat ulang sebelum menyimpan.", stale: true };
  }
  if (enabled && !indices.length) {
    return { error: `Pilih minimal satu opsi ${SHARED_GROUP_NAMES[key]}, atau nonaktifkan varian ini.` };
  }
  const choices = enabled ? [...new Set(indices.map(Number))] : previous.choices;
  return { assignment: { ...previous, enabled, choices } };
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
    if (!previous || (key === "ice" && iceAvailability(menu, previous).blocked)) continue;
    const fields = menuGroupFields(key);
    const result = readVariantAssignment(key, catalog.groups[key].length, previous,
      form.has(fields.enabled), form.getAll(fields.choices));
    if ("error" in result) return { ...result, field: { field: fields.enabled } };

    const next = result.assignment;
    const sameChoices = next.choices.length === previous.choices.length &&
      next.choices.every((value) => previous.choices.includes(value));
    if (next.enabled === previous.enabled && sameChoices) continue;
    assignments[key] = { ...next, choices: sameChoices ? previous.choices : next.choices };
    changed = true;
  }
  if (changed) menus[menu.id] = assignments;
  return { config: { ...catalog, menus }, changed };
}
