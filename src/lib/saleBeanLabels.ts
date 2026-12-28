import type { OptionPriceDetail } from "../db/schema";
import { BEANS_GROUP } from "./menuOptions";

export const BEAN_ALIAS_PREFIX = "bean_name_alias:";
const separator = " · ";
const normalize = (name: string) => name.trim().toLowerCase();

type SaleVariant = { variant: string | null; optionPriceDetails: OptionPriceDetail[] | null };

export function saleBeanLabels(beanNames: string[], aliases: readonly { oldName: string; name: string }[]) {
  const names = new Map(beanNames.map((name) => [normalize(name), name]));
  const renamed = new Map<string, string>();
  for (const alias of aliases) {
    renamed.set(normalize(alias.oldName), alias.name);
    renamed.set(normalize(alias.name), alias.name);
  }
  const displayName = (name: string) => renamed.get(normalize(name));

  function identify(sale: SaleVariant, parts: string[]) {
    if (sale.optionPriceDetails?.length) {
      const details = sale.optionPriceDetails;
      const index = details.findIndex((option) => option.groupId === "beans" || option.group === BEANS_GROUP);
      if (index < 0) return;
      const choice = details[index].choice;
      const matches = parts.map((part, at) => part === choice ? at : -1).filter((at) => at >= 0);
      const aligned = details.length === parts.length && details.every((option, at) => option.choice === parts[at]);
      return { name: displayName(choice) ?? choice, index: aligned ? index : matches.length === 1 ? matches[0] : -1 };
    }

    // Riwayat tanpa rincian hanya dipetakan jika satu bagian cocok persis dengan nama beans yang dikenal.
    const matches = parts.flatMap((part, index) => {
      const name = displayName(part) ?? names.get(normalize(part));
      return name ? [{ name, index }] : [];
    });
    if (matches.length === 1) return matches[0];
  }

  return {
    variant(sale: SaleVariant) {
      if (!sale.variant) return sale.variant;
      const parts = sale.variant.split(separator);
      const bean = identify(sale, parts);
      if (!bean || bean.index < 0) return sale.variant;
      const name = displayName(parts[bean.index]);
      if (!name) return sale.variant;
      parts[bean.index] = name;
      return parts.join(separator);
    },
    count(rows: readonly (SaleVariant & { qty: number })[]) {
      const counts = new Map<string, number>();
      for (const sale of rows) {
        const bean = identify(sale, sale.variant?.split(separator) ?? []);
        if (bean) counts.set(bean.name, (counts.get(bean.name) ?? 0) + sale.qty);
      }
      return [...counts].map(([name, qty]) => ({ name, qty }))
        .sort((a, b) => b.qty - a.qty || a.name.localeCompare(b.name, "id"));
    },
  };
}
