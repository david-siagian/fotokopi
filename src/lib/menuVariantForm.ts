import type { MenuOptionGroup } from "../db/schema";
import type { FormError } from "./formErrors.ts";
import { BEANS_GROUP } from "./menuOptions";

export function readMenuVariantForm(form: FormData): MenuOptionGroup[] | string {
  const result = readMenuVariantFormAt(form);
  return Array.isArray(result) ? result : result.message;
}

/** Sama dengan readMenuVariantForm, tetapi kesalahan menyebut kolom form (nama + urutan) yang perlu diperbaiki. */
export function readMenuVariantFormAt(form: FormData): MenuOptionGroup[] | FormError {
  if (form.get("variant_editor_ready") !== "2") {
    return { message: "Muat ulang halaman Menu sebelum menyimpan pengaturan varian." };
  }

  const groups: MenuOptionGroup[] = [];
  const keys = form.getAll("variant_group");
  if (new Set(keys).size !== keys.length) return { message: "Grup varian tidak valid." };

  for (const key of keys) {
    if (typeof key !== "string" || !/^\d+$/.test(key)) return { message: "Grup varian tidak valid." };
    const groupField = "variant_group_name_" + key;
    const name = String(form.get(groupField) ?? "").trim();
    if (!name) return { message: "Isi nama setiap grup varian.", field: groupField };
    if (name.toLowerCase() === BEANS_GROUP.toLowerCase()) return { message: "Atur pilihan Beans di bagian Beans.", field: groupField };
    const names = form.getAll("variant_choice_name_" + key);
    const prices = form.getAll("variant_choice_price_" + key);
    if (!names.length || names.length !== prices.length) return { message: 'Lengkapi pilihan untuk "' + name + '".', field: groupField };

    const choices = new Map<string, number>();
    for (let i = 0; i < names.length; i++) {
      const choice = String(names[i]).trim();
      const amount = String(prices[i]).trim();
      const price = Number(amount);
      if (!choice) return { message: 'Isi nama pilihan untuk "' + name + '".', field: "variant_choice_name_" + key, index: i };
      if ((amount && !/^\d+$/.test(amount)) || price > 10_000_000) {
        return { message: 'Tambahan harga "' + choice + '" harus antara Rp0 dan Rp10.000.000.', field: "variant_choice_price_" + key, index: i };
      }
      if (choices.has(choice) && choices.get(choice) !== price) {
        return { message: 'Pilihan "' + choice + '" punya dua tambahan harga berbeda.', field: "variant_choice_price_" + key, index: i };
      }
      choices.set(choice, price);
    }

    const extra = [...choices].filter(([, price]) => price > 0);
    const groupId = form.get("variant_group_id_" + key);
    if (groupId !== null && typeof groupId !== "string") return { message: "Grup varian tidak valid." };
    groups.push({ name, choices: [...choices.keys()], ...(groupId && { groupId }), ...(extra.length > 0 && { extra: Object.fromEntries(extra) }) });
  }

  return groups;
}
