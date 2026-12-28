import type { MenuOptionGroup } from "../db/schema";

export const SERVING_MODES = ["hot", "cold", "both"] as const;
export type ServingMode = typeof SERVING_MODES[number];
export type ServingMenu = { options: MenuOptionGroup[]; servingMode?: ServingMode | null };

export const SERVING_LABELS: Record<ServingMode, string> = {
  hot: "Panas saja",
  cold: "Dingin saja",
  both: "Panas & dingin",
};

const normalized = (value: string) => value.trim().toLowerCase();
export const isServingGroup = (name: string) => ["penyajian", "temperature", "suhu"].includes(normalized(name));
export const isIcedChoice = (choice: string) => ["iced", "ice", "dingin", "es", "cold"].includes(normalized(choice));

function temperature(choice: string): "hot" | "cold" | undefined {
  if (isIcedChoice(choice)) return "cold";
  if (["hot", "panas"].includes(normalized(choice))) return "hot";
}

export function servingModeFor(menu: ServingMenu): ServingMode | undefined {
  if (menu.servingMode) return menu.servingMode;
  const groups = menu.options.filter((group) => isServingGroup(group.name));
  const group = groups[0];
  if (groups.length !== 1 || !group?.choices.length || group.requires) return;
  const modes = new Set(group.choices.map(temperature));
  if (!modes.has(undefined) && modes.size === group.choices.length) {
    if (modes.size > 1) return "both";
    return modes.has("hot") ? "hot" : "cold";
  }
}

/** Ambil hanya pilihan yang dijual. Pilihan dan biaya lama dibiarkan di data katalog. */
export function applyServingMode(options: MenuOptionGroup[], mode: ServingMode | undefined): MenuOptionGroup[] {
  if (!mode) return options;
  const legacy = options.find((group) => isServingGroup(group.name));
  const remaining = new Set<"hot" | "cold">(mode === "both" ? ["hot", "cold"] : [mode]);
  if (!legacy && mode !== "both") return options;

  const choices = (legacy?.choices ?? []).filter((choice) => {
    const kind = temperature(choice);
    return kind !== undefined && remaining.delete(kind);
  });
  for (const kind of remaining) choices.push(kind === "hot" ? "Hot" : "Iced");
  if (!legacy) return [...options, { groupId: "serving", name: "Penyajian", choices }];
  const removed = legacy.choices.filter((choice) => !choices.includes(choice));
  const serving = { ...legacy, choices, ...(removed.length ? { soldOut: [...new Set([...(legacy.soldOut ?? []), ...removed])] } : {}) };
  delete serving.requires;
  return options.flatMap((group) => group === legacy ? [serving] : isServingGroup(group.name) ? [] : [group]);
}
