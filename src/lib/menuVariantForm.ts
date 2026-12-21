import type { MenuOptionGroup } from "../db/schema";
import { BEANS_GROUP } from "./menuOptions";

export function readMenuVariantForm(form: FormData): MenuOptionGroup[] | string {
  if (form.get("variant_editor_ready") !== "2") {
    return "Muat ulang halaman Menu sebelum menyimpan pengaturan varian.";
  }

  const groups: MenuOptionGroup[] = [];
  const keys = form.getAll("variant_group");
  if (new Set(keys).size !== keys.length) return "Grup varian tidak valid.";

  for (const key of keys) {
    if (typeof key !== "string" || !/^\d+$/.test(key)) return "Grup varian tidak valid.";
    const name = String(form.get("variant_group_name_" + key) ?? "").trim();
    if (!name) return "Isi nama setiap grup varian.";
    if (name.toLowerCase() === BEANS_GROUP.toLowerCase()) return "Atur pilihan Beans di bagian Beans.";
    const names = form.getAll("variant_choice_name_" + key);
    const prices = form.getAll("variant_choice_price_" + key);
    if (!names.length || names.length !== prices.length) return 'Lengkapi pilihan untuk "' + name + '".';

    const choices = new Map<string, number>();
    for (let i = 0; i < names.length; i++) {
      const choice = String(names[i]).trim();
      const amount = String(prices[i]).trim();
      const price = Number(amount);
      if (!choice) return 'Isi nama pilihan untuk "' + name + '".';
      if ((amount && !/^\d+$/.test(amount)) || price > 10_000_000) {
        return 'Tambahan harga "' + choice + '" harus antara Rp0 dan Rp10.000.000.';
      }
      if (choices.has(choice) && choices.get(choice) !== price) {
        return 'Pilihan "' + choice + '" punya dua tambahan harga berbeda.';
      }
      choices.set(choice, price);
    }

    const extra = [...choices].filter(([, price]) => price > 0);
    const groupId = form.get("variant_group_id_" + key);
    if (groupId !== null && typeof groupId !== "string") return "Grup varian tidak valid.";
    groups.push({ name, choices: [...choices.keys()], ...(groupId && { groupId }), ...(extra.length > 0 && { extra: Object.fromEntries(extra) }) });
  }

  return groups;
}
