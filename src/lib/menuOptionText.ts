import type { MenuOptionGroup } from "../db/schema";
import { BEANS_GROUP } from "./menuOptions";

/** Tiap baris berisi grup dan pilihan, dengan tambahan harga dalam rupiah bila ada. */
export function parseOptions(text: string): MenuOptionGroup[] | string {
  const groups: MenuOptionGroup[] = [];
  for (const line of text.split("\n").map((value) => value.trim()).filter(Boolean)) {
    const separator = line.indexOf(":");
    const name = line.slice(0, separator).trim();
    if (separator < 1 || !name) return 'Format pilihan salah. Gunakan "Nama: pilihan1, pilihan2".';
    if (name.toLowerCase() === BEANS_GROUP.toLowerCase()) {
      return "Hapus baris Beans dari pilihan varian. Beans sekarang dicentang di bawahnya.";
    }
    const choices = new Map<string, number>();
    for (const value of line.slice(separator + 1).split(",").map((choice) => choice.trim()).filter(Boolean)) {
      const priced = /^(.*?)\s*\(\+([^)]*)\)$/.exec(value);
      const choice = (priced?.[1] ?? value).trim();
      const price = priced ? Number(priced[2]) : 0;
      if (!choice || (priced && !/^\d{1,8}$/.test(priced[2]!)) || price > 10_000_000) {
        return "Tambahan harga varian harus ditulis dalam rupiah, misalnya Almond Milk (+7000).";
      }
      if (choices.has(choice) && choices.get(choice) !== price) return 'Harga varian "' + choice + '" ditulis dua kali.';
      choices.set(choice, price);
    }
    if (!choices.size) return 'Pilihan untuk "' + name + '" kosong.';
    const extra = [...choices].filter(([, price]) => price > 0);
    groups.push({ name, choices: [...choices.keys()], ...(extra.length > 0 && { extra: Object.fromEntries(extra) }) });
  }
  return groups;
}

export function optionsToText(groups: MenuOptionGroup[]): string {
  return groups.map((group) => {
    const choices = group.choices.map((choice) => {
      const price = group.extra?.[choice];
      return price ? choice + " (+" + price + ")" : choice;
    });
    return group.name + ": " + choices.join(", ");
  }).join("\n");
}
