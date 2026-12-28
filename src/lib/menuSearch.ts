export const MENU_SEARCH_MAX_LENGTH = 80;

export const menuSearchValue = (value: string) => value.trim().replace(/\s+/g, " ").slice(0, MENU_SEARCH_MAX_LENGTH);

export function matchesMenuName(name: string, query: string) {
  return menuSearchValue(name).toLowerCase().includes(menuSearchValue(query).toLowerCase());
}

export function menuListUrl(query: string) {
  return "/dashboard/menu" + (query ? "?" + new URLSearchParams({ q: query }) : "");
}

export function menuVariantUrl(id: number, query: string) {
  const params = new URLSearchParams({ menu: String(id) });
  if (query) params.set("q", query);
  return "/dashboard/varian?" + params;
}
