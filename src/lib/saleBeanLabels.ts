import type { OptionPriceDetail } from "../db/schema";
import { BEANS_GROUP } from "./menuOptions";

export const BEAN_ALIAS_PREFIX = "bean_name_alias:";
export const BEAN_ALIAS_ID_PREFIX = "bean_name_alias_id:";
export const BEAN_ALIAS_SOURCE_PREFIX = "bean_name_alias_source_id:";
const separator = " · ";
const normalize = (name: string) => name.trim().toLowerCase();

type SaleVariant = { variant: string | null; optionPriceDetails: OptionPriceDetail[] | null };
type CatalogBean = { id: number; name: string };
type LegacyAlias = { oldName: string; name: string; beanId?: number; mergeSourceId?: number | null };

export function saleBeanLabels(beans: CatalogBean[], aliases: readonly LegacyAlias[]) {
  const byId = new Map(beans.map((bean) => [bean.id, bean.name]));
  const byName = new Map<string, CatalogBean | null>();
  for (const bean of beans) {
    const key = normalize(bean.name);
    byName.set(key, byName.has(key) ? null : bean);
  }
  const renamed = new Map<string, LegacyAlias>();
  const mergedIds = new Map<number, LegacyAlias>();
  const targetIds = new Map(aliases.flatMap((alias) => alias.beanId ? [[normalize(alias.name), alias.beanId] as const] : []));
  for (const alias of aliases) {
    renamed.set(normalize(alias.oldName), alias);
    renamed.set(normalize(alias.name), alias);
    if (alias.mergeSourceId !== undefined) {
      const id = alias.mergeSourceId ?? byName.get(normalize(alias.oldName))?.id;
      if (id !== undefined) mergedIds.set(id, alias);
    }
  }

  function identity(choice: string, beanId?: number) {
    const alias = beanId === undefined ? renamed.get(normalize(choice)) : mergedIds.get(beanId);
    const key = normalize(alias?.name ?? choice);
    const id = alias ? alias.beanId ?? targetIds.get(key) ?? byName.get(key)?.id : beanId ?? byName.get(key)?.id;
    const name = (id === undefined ? undefined : byId.get(id)) ?? alias?.name ?? choice;
    return {
      key: id === undefined ? `name:${normalize(name)}` : `id:${id}`,
      name,
      display: beanId !== undefined || alias ? name : choice,
    };
  }

  function identify(sale: SaleVariant, parts: string[]) {
    if (sale.optionPriceDetails?.length) {
      const details = sale.optionPriceDetails;
      const index = details.findIndex((option) => option.groupId === "beans" || option.group === BEANS_GROUP);
      if (index < 0) return;
      const choice = details[index].choice;
      const matches = parts.map((part, at) => part === choice ? at : -1).filter((at) => at >= 0);
      const aligned = details.length === parts.length && details.every((option, at) => option.choice === parts[at]);
      return { ...identity(choice, details[index].beanId), index: aligned ? index : matches.length === 1 ? matches[0] : -1 };
    }

    // Riwayat tanpa rincian hanya dipetakan jika satu bagian cocok persis dengan nama beans yang dikenal.
    const matches = parts.flatMap((part, index) => {
      const key = normalize(part);
      return renamed.has(key) || byName.get(key) ? [{ ...identity(part), index }] : [];
    });
    if (matches.length === 1) return matches[0];
  }

  return {
    variant(sale: SaleVariant) {
      if (!sale.variant) return sale.variant;
      const parts = sale.variant.split(separator);
      const bean = identify(sale, parts);
      if (!bean || bean.index < 0) return sale.variant;
      parts[bean.index] = bean.display;
      return parts.join(separator);
    },
    count(rows: readonly (SaleVariant & { qty: number })[]) {
      const counts = new Map<string, { name: string; qty: number }>();
      for (const sale of rows) {
        const bean = identify(sale, sale.variant?.split(separator) ?? []);
        if (!bean) continue;
        const bucket = counts.get(bean.key);
        if (bucket) bucket.qty += sale.qty;
        else counts.set(bean.key, { name: bean.name, qty: sale.qty });
      }
      return [...counts.values()]
        .sort((a, b) => b.qty - a.qty || a.name.localeCompare(b.name, "id"));
    },
  };
}
