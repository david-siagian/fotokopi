import { z } from "zod";
import type { MenuOptionGroup } from "../db/schema";
import { withLocalOptionIds } from "./menuOptions";

export const SHARED_VARIANTS_SETTING = "shared_menu_variants";
export const SHARED_GROUPS = ["espresso", "sugar", "milk"] as const;
export type SharedGroupKey = typeof SHARED_GROUPS[number];
export type VariantMenu = { id: number; name: string; options: MenuOptionGroup[] };

export const SHARED_GROUP_NAMES: Record<SharedGroupKey, string> = {
  espresso: "Espresso",
  sugar: "Sugar Level",
  milk: "Milk Option",
};

const aliases: Record<SharedGroupKey, string[]> = {
  espresso: ["espresso", "shot", "espresso shot"],
  sugar: ["sugar level", "sugar", "sugars", "gula", "kemanisan", "sweetness"],
  milk: ["milk option", "milk", "susu"],
};

export const sharedGroupKey = (name: string) =>
  SHARED_GROUPS.find((key) => aliases[key].includes(name.trim().toLowerCase()));

export const sharedChoiceSchema = z.object({
  name: z.string().trim().min(1).max(80).refine((name) => !name.includes(" · ")),
  price: z.number().int().min(0).max(10_000_000),
});

const assignmentSchema = z.object({
  enabled: z.boolean(),
  choices: z.array(z.number().int().nonnegative()),
  source: z.string().optional(),
});

const configSchema = z.object({
  revision: z.number().int().nonnegative(),
  groups: z.object({
    espresso: z.array(sharedChoiceSchema).min(1),
    sugar: z.array(sharedChoiceSchema).min(1),
    milk: z.array(sharedChoiceSchema).min(1),
  }),
  menus: z.record(z.string(), z.partialRecord(z.enum(SHARED_GROUPS), assignmentSchema)),
});

export type SharedChoice = z.infer<typeof sharedChoiceSchema>;
export type SharedAssignment = z.infer<typeof assignmentSchema>;
export type SharedVariants = z.infer<typeof configSchema>;

export function parseSharedVariants(raw: string | undefined): SharedVariants | undefined {
  if (raw === undefined) return undefined;
  try {
    const config = configSchema.safeParse(JSON.parse(raw));
    return config.success ? config.data : undefined;
  } catch {
    return undefined;
  }
}

const defaults: Record<SharedGroupKey, SharedChoice[]> = {
  espresso: [{ name: "Normal Shot", price: 0 }, { name: "+1 Shot", price: 7000 }, { name: "+2 Shot", price: 14000 }],
  sugar: [{ name: "Normal Sugar", price: 0 }, { name: "Less Sugar", price: 0 }, { name: "No Sugar", price: 0 }],
  milk: [{ name: "Regular Milk", price: 0 }, { name: "Oat Milk", price: 5000 }, { name: "Almond Milk", price: 7000 }],
};

const doubleShotIndex = 2;
// Posisi pilihan standar dipertahankan walaupun nama yang dilihat pelanggan diubah.
const legacyAddons: Partial<Record<SharedGroupKey, Record<number, string>>> = {
  espresso: { 1: "extra shot", [doubleShotIndex]: "extra shot" },
  milk: { 1: "oat milk", 2: "almond milk" },
};

type CatalogAddon = { id: number; name: string; isActive: boolean };
type CatalogMenu = VariantMenu & { beanNames?: string[]; isActive: boolean };
const addonName = (name: string) => name.trim().toLowerCase().replace(/\s+/g, " ");

export function newAddonConflict(
  before: { menu: CatalogMenu; addons: CatalogAddon[]; config?: SharedVariants },
  after: { menu: CatalogMenu; addons: CatalogAddon[]; config?: SharedVariants },
): CatalogAddon | undefined {
  function conflicts({ menu, addons, config }: typeof before) {
    if (!menu.isActive) return new Map<CatalogAddon, string[]>();
    const options = sharedOptions(menu, config);
    const matches = new Map<string, Set<string>>();
    const addMatch = (name: string, identity: string) => {
      const normalized = addonName(name);
      const choices = matches.get(normalized) ?? new Set<string>();
      choices.add(identity);
      matches.set(normalized, choices);
    };
    const beanNames = new Set([
      ...(menu.beanNames ?? []),
      ...options.filter((group) => addonName(group.name) === "beans").flatMap((group) => group.choices),
    ].map(addonName));
    for (const group of options) {
      const key = sharedGroupKey(group.name);
      const shared = key && config?.menus[menu.id]?.[key];
      if (key && shared && group.name === SHARED_GROUP_NAMES[key]) continue;
      for (const name of group.choices) {
        const index = key ? defaults[key].findIndex((choice) => addonName(choice.name) === addonName(name)) : -1;
        const identity = index < 0 ? JSON.stringify([addonName(group.name), addonName(name)]) : `${key}:${index}`;
        addMatch(name, identity);
        const equivalent = key && legacyAddons[key]?.[index];
        if (equivalent) addMatch(equivalent, identity);
      }
    }
    for (const key of SHARED_GROUPS) {
      const assignment = config?.menus[menu.id]?.[key];
      if (!assignment?.enabled) continue;
      for (const index of assignment.choices) {
        const label = config?.groups[key][index]?.name;
        if (!label) continue;
        const identity = `${key}:${index}`;
        addMatch(label, identity);
        const original = defaults[key][index]?.name;
        if (original) addMatch(original, identity);
        const equivalent = legacyAddons[key]?.[index];
        if (equivalent) addMatch(equivalent, identity);
      }
    }
    return new Map(addons.filter((addon) => addon.isActive).map((addon) => {
      const name = addonName(addon.name);
      const bean = name.replace(/ \(untuk .+\)$/, "");
      const identities = [...(matches.get(name) ?? [])];
      if (beanNames.has(bean)) identities.push(`beans:${bean}`);
      return [addon, identities.map((identity) => JSON.stringify([addon.id, name, identity]))];
    }));
  }
  const existing = new Set([...conflicts(before).values()].flat());
  return [...conflicts(after)].find(([, identities]) => identities.some((identity) => !existing.has(identity)))?.[0];
}

const isJosjis = (name: string) => name.trim().toLowerCase() === "es kopi josjis";

/** Opsi lokal yang berbeda harga tetap bisa dikelola di menu asal. */
export function getSharedAssignment(config: SharedVariants, menu: VariantMenu, key: SharedGroupKey): SharedAssignment | undefined {
  const saved = config.menus[menu.id]?.[key];
  if (saved) return saved;
  const local = menu.options.filter((group) => sharedGroupKey(group.name) === key);
  if (!local.length) {
    const choices = config.groups[key].flatMap((_, index) =>
      key === "espresso" && index === doubleShotIndex && !isJosjis(menu.name) ? [] : [index]
    );
    return { enabled: false, choices };
  }
  const [group] = local;
  if (local.length !== 1 || group.choices.length === 0) return undefined;
  const choices = group.choices.map((name) =>
    config.groups[key].findIndex((choice) => choice.name === name && choice.price === (group.extra?.[name] ?? 0))
  );
  if (choices.some((index) => index < 0)) return undefined;
  return { enabled: true, choices, source: group.name };
}

export function seedSharedVariants(menus: readonly VariantMenu[]): SharedVariants {
  const groups = structuredClone(defaults);
  const ordered = [...menus.filter((menu) => isJosjis(menu.name)), ...menus.filter((menu) => !isJosjis(menu.name))];
  for (const key of SHARED_GROUPS) {
    const seen = new Map<string, SharedChoice>();
    for (const menu of ordered) {
      for (const group of menu.options.filter((option) => sharedGroupKey(option.name) === key)) {
        for (const name of group.choices) {
          const choice = sharedChoiceSchema.safeParse({ name, price: group.extra?.[name] ?? 0 });
          if (choice.success && choice.data.name === name && !seen.has(name)) seen.set(name, choice.data);
        }
      }
    }
    groups[key] = [
      ...defaults[key].map((choice) => seen.get(choice.name) ?? choice),
      ...[...seen.values()].filter((choice) => !defaults[key].some((standard) => standard.name === choice.name)),
    ];
  }
  const config: SharedVariants = { revision: 0, groups, menus: {} };
  for (const menu of menus) {
    for (const key of SHARED_GROUPS) {
      const assignment = getSharedAssignment(config, menu, key);
      if (assignment?.source === undefined) continue;
      const choices = key === "espresso" && !isJosjis(menu.name)
        ? assignment.choices.filter((index) => index !== doubleShotIndex)
        : assignment.choices;
      (config.menus[menu.id] ??= {})[key] = { ...assignment, choices, enabled: choices.length > 0 };
    }
  }
  return config;
}

export function sharedOptions<T extends { id: number; options: MenuOptionGroup[] }>(menu: T, config?: SharedVariants): MenuOptionGroup[] {
  const assigned = config?.menus[menu.id];
  const localOptions = withLocalOptionIds(menu.options);
  if (!config || !assigned) return localOptions;

  function resolve(key: SharedGroupKey, assignment: SharedAssignment, groupId = `shared:${key}`): MenuOptionGroup[] {
    if (!config || !assignment.enabled) return [];
    const selected = assignment.choices.map((index) => config.groups[key][index]).filter(Boolean);
    const extra = Object.fromEntries(selected.filter((choice) => choice.price > 0).map((choice) => [choice.name, choice.price]));
    return [{ groupId, name: SHARED_GROUP_NAMES[key], choices: selected.map((choice) => choice.name), ...(Object.keys(extra).length ? { extra } : {}) }];
  }

  const options = localOptions.flatMap((local) => {
    const key = sharedGroupKey(local.name);
    const assignment = key && assigned[key];
    return key && assignment && assignment.source === local.name ? resolve(key, assignment, local.groupId) : [local];
  });
  for (const key of SHARED_GROUPS) {
    const assignment = assigned[key];
    if (assignment && !menu.options.some((local) => local.name === assignment.source)) options.push(...resolve(key, assignment));
  }
  return options;
}

export function isSharedSource(menu: VariantMenu, group: MenuOptionGroup, config?: SharedVariants): boolean {
  const key = sharedGroupKey(group.name);
  return key !== undefined && config?.menus[menu.id]?.[key]?.source === group.name;
}

export function preserveSharedSources(menu: VariantMenu, local: MenuOptionGroup[], config?: SharedVariants): MenuOptionGroup[] {
  let nextLocal = 0;
  const options = menu.options.flatMap((group) => {
    if (isSharedSource(menu, group, config)) return [group];
    const replacement = local[nextLocal++];
    return replacement ? [replacement] : [];
  });
  return [...options, ...local.slice(nextLocal)];
}
