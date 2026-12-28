import { z } from "zod";
import type { MenuOptionGroup } from "../db/schema";
import type { FormError } from "./formErrors.ts";
import { withLocalOptionIds } from "./menuOptions";
import { applyServingMode, isIcedChoice, isServingGroup, servingModeFor, type ServingMenu } from "./menuServing";

export const SHARED_VARIANTS_SETTING = "shared_menu_variants";
const originalGroups = ["espresso", "sugar", "milk"] as const;
export const SHARED_GROUPS = [...originalGroups, "ice"] as const;
export type SharedGroupKey = typeof SHARED_GROUPS[number];
export type VariantMenu = ServingMenu & { id: number };

export const SHARED_GROUP_NAMES: Record<SharedGroupKey, string> = {
  espresso: "Espresso",
  sugar: "Sugar Level",
  milk: "Milk Option",
  ice: "Ice Level",
};

const aliases: Record<SharedGroupKey, string[]> = {
  espresso: ["espresso", "shot", "espresso shot"],
  sugar: ["sugar level", "sugar", "sugars", "gula", "kemanisan", "sweetness"],
  milk: ["milk option", "milk", "susu"],
  ice: ["ice level", "ice", "es"],
};

export const sharedGroupKey = (name: string) =>
  SHARED_GROUPS.find((key) => aliases[key].includes(name.trim().toLowerCase()));

export const sharedChoiceSchema = z.object({
  name: z.string().trim().min(1).max(80).refine((name) => !name.includes(" · ")),
  price: z.number().int().min(0).max(10_000_000),
});

export const iceModeSchema = z.enum(["direct", "iced"]);

/** Baca form Nama & harga satu grup varian. Kesalahan menyebut baris (choice_name/choice_price + urutan). */
export function readSharedChoices(
  names: (FormDataEntryValue | string)[], prices: (FormDataEntryValue | string)[], expected: number,
): { choices: SharedChoice[]; error?: never } | { choices?: never; error: FormError } {
  if (names.length !== expected || prices.length !== expected) return { error: { message: "Lengkapi nama dan harga setiap pilihan." } };
  const choices: SharedChoice[] = [];
  for (const [index, name] of names.entries()) {
    const price = prices[index];
    if (typeof price !== "string" || !/^\d+$/.test(price)) {
      return { error: { message: "Isi tambahan harga dalam rupiah. Gunakan 0 jika sudah termasuk.", field: "choice_price", index } };
    }
    const checked = sharedChoiceSchema.safeParse({ name, price: Number(price) });
    if (!checked.success) {
      const at = checked.error.issues[0]?.path[0] === "price" ? "choice_price" : "choice_name";
      return { error: { message: "Gunakan nama pilihan yang singkat dan harga antara Rp0 dan Rp10.000.000.", field: at, index } };
    }
    if (choices.some((choice) => choice.name.toLowerCase() === checked.data.name.toLowerCase())) {
      return { error: { message: "Setiap pilihan dalam grup perlu nama yang berbeda.", field: "choice_name", index } };
    }
    choices.push(checked.data);
  }
  return { choices };
}

const assignmentSchema = z.object({
  enabled: z.boolean(),
  choices: z.array(z.number().int().nonnegative()),
  source: z.string().optional(),
  iceMode: iceModeSchema.optional(),
});

const configSchema = z.object({
  revision: z.number().int().nonnegative(),
  groups: z.object({
    espresso: z.array(sharedChoiceSchema).min(1),
    sugar: z.array(sharedChoiceSchema).min(1),
    milk: z.array(sharedChoiceSchema).min(1),
    ice: z.array(sharedChoiceSchema).min(1).optional(),
  }),
  menus: z.record(z.string(), z.partialRecord(z.enum(originalGroups), assignmentSchema)),
  iceMenus: z.record(z.string(), assignmentSchema).optional(),
});

export type SharedChoice = z.infer<typeof sharedChoiceSchema>;
export type SharedAssignment = z.infer<typeof assignmentSchema>;
export type StoredSharedVariants = Omit<z.infer<typeof configSchema>, "menus" | "iceMenus"> & {
  menus: Record<string, Partial<Record<SharedGroupKey, SharedAssignment>>>;
};
export type SharedVariants = StoredSharedVariants & { groups: Record<SharedGroupKey, SharedChoice[]> };

export function parseSharedVariants(raw: string | undefined): StoredSharedVariants | undefined {
  if (raw === undefined) return undefined;
  try {
    const config = configSchema.safeParse(JSON.parse(raw));
    if (!config.success) return undefined;
    const { iceMenus, menus, ...rest } = config.data;
    const assignments: StoredSharedVariants["menus"] = { ...menus };
    for (const [id, ice] of Object.entries(iceMenus ?? {})) {
      assignments[id] = { ...assignments[id], ice };
    }
    return { ...rest, menus: assignments };
  } catch {
    return undefined;
  }
}

/** Simpan hubungan Ice Level terpisah agar aplikasi lama tetap bisa membaca tiga grup awal. */
export function serializeSharedVariants(config: SharedVariants): string {
  const menus: z.infer<typeof configSchema>["menus"] = {};
  const iceMenus: Record<string, SharedAssignment> = {};
  for (const [id, { ice, ...menu }] of Object.entries(config.menus)) {
    if (ice) iceMenus[id] = ice;
    if (Object.keys(menu).length) menus[id] = menu;
  }
  return JSON.stringify({ revision: config.revision, groups: config.groups, menus, iceMenus });
}

const defaults: Record<SharedGroupKey, SharedChoice[]> = {
  espresso: [{ name: "Normal Shot", price: 0 }, { name: "+1 Shot", price: 7000 }, { name: "+2 Shot", price: 14000 }],
  sugar: [{ name: "Normal Sugar", price: 0 }, { name: "Less Sugar", price: 0 }, { name: "No Sugar", price: 0 }],
  milk: [{ name: "Regular Milk", price: 0 }, { name: "Oat Milk", price: 5000 }, { name: "Almond Milk", price: 7000 }],
  ice: [{ name: "Normal Ice", price: 0 }, { name: "Less Ice", price: 0 }, { name: "No Ice", price: 0 }],
};

const doubleShotIndex = 2;
// Posisi pilihan standar dipertahankan walaupun nama yang dilihat pelanggan diubah.
const legacyAddons: Partial<Record<SharedGroupKey, Record<number, string>>> = {
  espresso: { 1: "extra shot", [doubleShotIndex]: "extra shot" },
  milk: { 1: "oat milk", 2: "almond milk" },
};

type CatalogAddon = { id: number; name: string; isActive: boolean };
type CatalogMenu = VariantMenu & { beanNames?: string[]; isActive: boolean };
const normalizedChoiceName = (name: string) => name.trim().toLowerCase().replace(/\s+/g, " ");

export function newAddonConflict(
  before: { menu: CatalogMenu; addons: CatalogAddon[]; config?: StoredSharedVariants },
  after: { menu: CatalogMenu; addons: CatalogAddon[]; config?: StoredSharedVariants },
): CatalogAddon | undefined {
  function conflicts({ menu, addons, config }: typeof before) {
    if (!menu.isActive) return new Map<CatalogAddon, string[]>();
    const matches = new Map<string, Set<string>>();
    const addMatch = (name: string, identity: string) => {
      const normalized = normalizedChoiceName(name);
      const choices = matches.get(normalized) ?? new Set<string>();
      choices.add(identity);
      matches.set(normalized, choices);
    };
    const beanNames = new Set([
      ...(menu.beanNames ?? []),
      ...menu.options.filter((group) => normalizedChoiceName(group.name) === "beans").flatMap((group) => group.choices),
    ].map(normalizedChoiceName));
    for (const group of menu.options) {
      if (isSharedSource(menu, group, config)) continue;
      const key = sharedGroupKey(group.name);
      if (key === "ice" && servingModeFor(menu) === "hot") continue;
      for (const name of group.choices) {
        const index = key ? defaults[key].findIndex((choice) => normalizedChoiceName(choice.name) === normalizedChoiceName(name)) : -1;
        const identity = index < 0 ? JSON.stringify([normalizedChoiceName(group.name), normalizedChoiceName(name)]) : `${key}:${index}`;
        addMatch(name, identity);
        const equivalent = key && legacyAddons[key]?.[index];
        if (equivalent) addMatch(equivalent, identity);
      }
    }
    for (const key of SHARED_GROUPS) {
      const assignment = config?.menus[menu.id]?.[key];
      if (!assignment || !sharedAssignmentApplies(menu, key, assignment)) continue;
      for (const index of assignment.choices) {
        const label = config?.groups[key]?.[index]?.name;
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
      const name = normalizedChoiceName(addon.name);
      const bean = name.replace(/ \(untuk .+\)$/, "");
      const identities = [...(matches.get(name) ?? [])];
      if (beanNames.has(bean)) identities.push(`beans:${bean}`);
      return [addon, identities.map((identity) => JSON.stringify([addon.id, name, identity]))];
    }));
  }
  const existing = new Set([...conflicts(before).values()].flat());
  return [...conflicts(after)].find(([, identities]) => identities.some((identity) => !existing.has(identity)))?.[0];
}

function icedChoice(options: MenuOptionGroup[]): MenuOptionGroup["requires"] {
  for (const [index, group] of options.entries()) {
    if (!isServingGroup(group.name)) continue;
    const choice = group.choices.find(isIcedChoice);
    if (choice) return { index, choice };
  }
}

/** Pertahankan cara tampil untuk pengaturan yang disimpan sebelum mode dapat dipilih. */
const iceModeOf = (menu: VariantMenu, assignment: SharedAssignment) =>
  assignment.iceMode ?? (assignment.source && !icedChoice(menu.options) ? "direct" : "iced");

export function iceAvailability(menu: VariantMenu, assignment?: SharedAssignment) {
  const mode = servingModeFor(menu);
  const blocked = mode === "hot" ? "Tidak tampil untuk Panas saja"
    : !mode && !assignment?.enabled ? "Atur Penyajian di Ubah Menu dulu" : undefined;
  const note = mode === "both" ? "Tampil setelah pilih Iced"
    : mode === "cold" ? "Langsung tampil untuk Dingin saja" : "Atur Penyajian di Ubah Menu agar Ice Level mengikuti pilihanmu";
  return { blocked, note };
}

/** Opsi lokal yang berbeda harga tetap bisa dikelola di menu asal. */
export function getSharedAssignment(config: SharedVariants, menu: VariantMenu, key: SharedGroupKey): SharedAssignment | undefined {
  const saved = config.menus[menu.id]?.[key];
  if (saved) return key === "ice" ? { ...saved, iceMode: iceModeOf(menu, saved) } : saved;
  const local = menu.options.filter((group) => sharedGroupKey(group.name) === key);
  if (!local.length) {
    const choices = config.groups[key].flatMap((_, index) =>
      key === "espresso" && index === doubleShotIndex ? [] : [index]
    );
    if (key === "ice") return { enabled: false, choices, iceMode: icedChoice(menu.options) ? "iced" : "direct" };
    return { enabled: false, choices };
  }
  const [group] = local;
  if (local.length !== 1 || group.choices.length === 0) return undefined;
  const choices = group.choices.map((name) =>
    config.groups[key].findIndex((choice) => choice.name === name && choice.price === (group.extra?.[name] ?? 0))
  );
  if (choices.some((index) => index < 0)) return undefined;
  const assignment = { enabled: true, choices, source: group.name };
  return key === "ice" ? { ...assignment, iceMode: "direct" } : assignment;
}

export function seedSharedVariants(menus: readonly VariantMenu[]): SharedVariants {
  const groups = structuredClone(defaults);
  for (const key of SHARED_GROUPS) {
    const seen = new Map<string, SharedChoice>();
    // Pakai katalog yang sudah ada. Grup dengan pilihan paling lengkap jadi sumber harga awal.
    const existing = menus.flatMap((menu) => menu.options
      .filter((option) => sharedGroupKey(option.name) === key)
      .map((group) => ({ group, menuId: menu.id })))
      .sort((a, b) => b.group.choices.length - a.group.choices.length || a.menuId - b.menuId);
    for (const { group } of existing) {
      for (const name of group.choices) {
        const choice = sharedChoiceSchema.safeParse({ name, price: group.extra?.[name] ?? 0 });
        if (choice.success && choice.data.name === name && !seen.has(name)) seen.set(name, choice.data);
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
      if (assignment?.source !== undefined) (config.menus[menu.id] ??= {})[key] = assignment;
    }
  }
  return config;
}

/** Konfigurasi sebelum Ice Level terpusat tetap memakai pilihan tiga grup yang sudah disimpan. */
export function sharedVariantsForAdmin(menus: readonly VariantMenu[], stored?: StoredSharedVariants): SharedVariants {
  if (stored?.groups.ice) return { ...stored, groups: { ...stored.groups, ice: stored.groups.ice } };

  const seeded = seedSharedVariants(menus);
  if (!stored) return seeded;
  const assignments = { ...stored.menus };
  for (const menu of menus) {
    const ice = seeded.menus[menu.id]?.ice;
    if (ice) assignments[menu.id] = { ...assignments[menu.id], ice };
  }
  return { ...stored, groups: { ...stored.groups, ice: seeded.groups.ice }, menus: assignments };
}

function menuGroup(key: SharedGroupKey, choices: SharedChoice[], groupId: string): MenuOptionGroup {
  const extra = Object.fromEntries(choices.filter((choice) => choice.price > 0).map((choice) => [choice.name, choice.price]));
  return { groupId, name: SHARED_GROUP_NAMES[key], choices: choices.map((choice) => choice.name), ...(Object.keys(extra).length ? { extra } : {}) };
}

function sharedAssignmentApplies(menu: VariantMenu, key: SharedGroupKey, assignment: SharedAssignment) {
  if (!assignment.enabled || key !== "ice") return assignment.enabled;
  const mode = servingModeFor(menu);
  return mode ? mode !== "hot" : iceModeOf(menu, assignment) !== "iced" || Boolean(icedChoice(menu.options));
}

export function sharedOptions(menu: VariantMenu, config?: StoredSharedVariants): MenuOptionGroup[] {
  const assigned = config?.menus[menu.id];
  const localOptions = withLocalOptionIds(menu.options);
  const servingMode = servingModeFor(menu);

  function resolve(key: SharedGroupKey, assignment: SharedAssignment, groupId = `shared:${key}`): MenuOptionGroup[] {
    const choices = config?.groups[key];
    if (!choices || !sharedAssignmentApplies(menu, key, assignment)) return [];
    const selected = assignment.choices.map((index) => choices[index]).filter(Boolean);
    return [menuGroup(key, selected, groupId)];
  }

  const options = localOptions.flatMap((local) => {
    const key = sharedGroupKey(local.name);
    const assignment = key && assigned?.[key];
    return key && assignment && assignment.source === local.name ? resolve(key, assignment, local.groupId) : [local];
  });
  for (const key of SHARED_GROUPS) {
    const assignment = assigned?.[key];
    if (assignment && !menu.options.some((local) => local.name === assignment.source)) options.push(...resolve(key, assignment));
  }
  const available = applyServingMode(
    servingMode === "hot" ? options.filter((group) => sharedGroupKey(group.name) !== "ice") : options,
    servingMode,
  );
  const legacyConditional = !servingMode && assigned?.ice?.enabled && iceModeOf(menu, assigned.ice) === "iced";
  const requires = (servingMode === "both" || legacyConditional) && icedChoice(available);
  return available.map((group) => {
    if (requires && (servingMode === "both" ? sharedGroupKey(group.name) === "ice" : group.name === SHARED_GROUP_NAMES.ice)) {
      return { ...group, requires };
    }
    if (servingMode === "cold" && group.requires && sharedGroupKey(group.name) === "ice") {
      const standalone = { ...group };
      delete standalone.requires;
      return standalone;
    }
    return group;
  });
}

export function isSharedSource(menu: VariantMenu, group: MenuOptionGroup, config?: StoredSharedVariants): boolean {
  const key = sharedGroupKey(group.name);
  return key !== undefined && config?.menus[menu.id]?.[key]?.source === group.name;
}

type VariantCatalogEntry = { menu: VariantMenu & { isActive: boolean }; config?: StoredSharedVariants };

/** Tolak benturan baru tanpa menghalangi perubahan yang tidak menambah duplikat lama. */
export function newVariantConflict(before: VariantCatalogEntry | undefined, { menu, config }: VariantCatalogEntry) {
  if (!menu.isActive) return;

  const previousGroups = new Map((before?.menu.isActive ? sharedOptions(before.menu, before.config) : [])
    .map((group) => [group.groupId, group]));
  const previousCount = (id: string, name: string) =>
    previousGroups.get(id)?.choices.filter((choice) => normalizedChoiceName(choice) === name).length ?? 0;

  const groups = withLocalOptionIds(menu.options);
  const localGroups = groups.filter((group) => !isSharedSource(menu, group, config));
  for (const sharedKey of SHARED_GROUPS) {
    const assignment = config?.menus[menu.id]?.[sharedKey];
    if (!assignment || !sharedAssignmentApplies(menu, sharedKey, assignment)) continue;

    const sharedId = groups.find((group) => group.name === assignment.source)?.groupId ?? `shared:${sharedKey}`;
    const choices = config?.groups[sharedKey] ?? [];
    const selected = new Map<string, number[]>();
    for (const index of new Set(assignment.choices)) {
      const choice = choices[index];
      if (!choice) continue;
      const name = normalizedChoiceName(choice.name);
      const indices = selected.get(name) ?? [];
      indices.push(index);
      selected.set(name, indices);
    }

    for (const group of localGroups) {
      const seen = new Map<string, number>();
      for (const choice of group.choices) {
        const name = normalizedChoiceName(choice);
        const indices = selected.get(name);
        if (!indices) continue;
        const count = (seen.get(name) ?? 0) + 1;
        seen.set(name, count);
        const localId = group.groupId!;
        const previousPairs = previousCount(localId, name) * previousCount(sharedId, name);
        if (count * indices.length > previousPairs) {
          const changedIndex = indices.find((index) =>
            normalizedChoiceName(before?.config?.groups[sharedKey]?.[index]?.name ?? "") !== name
          );
          const sharedIndex = changedIndex ?? indices[Math.max(0, previousPairs - (count - 1) * indices.length)];
          return { localId, localName: group.name, choice, sharedKey, sharedIndex };
        }
      }
    }
  }
}

export function preserveSharedSources(menu: VariantMenu, local: MenuOptionGroup[], config?: StoredSharedVariants): MenuOptionGroup[] {
  let nextLocal = 0;
  const options = menu.options.flatMap((group) => {
    if (isServingGroup(group.name) || isSharedSource(menu, group, config)) return [group];
    const replacement = local[nextLocal++];
    return replacement ? [replacement] : [];
  });
  return [...options, ...local.slice(nextLocal)];
}
