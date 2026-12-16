export const FILTERS = [
  { value: "semua", label: "Semua" },
  { value: "proses", label: "Belum siap" },
  { value: "belum-lunas", label: "Belum lunas" },
  { value: "selesai", label: "Selesai" },
  { value: "batal", label: "Batal" },
] as const;
export type Filter = (typeof FILTERS)[number]["value"];

export const ORDER_SEARCH_MAX_LENGTH = 80;

export const normalizeBuyerName = (value: string) => value.trim().replace(/\s+/g, " ");

/** Kata kunci kosong cocok dengan semua nama; selain itu potongan nama tanpa beda huruf besar-kecil. */
export const matchesBuyerName = (name: string, search: string) =>
  normalizeBuyerName(name).toLowerCase().includes(normalizeBuyerName(search).toLowerCase());

export function pesananUrl(date: string, filter: Filter = "semua", search = "") {
  const params = new URLSearchParams({ date });
  if (filter !== "semua") params.set("f", filter);
  if (search) params.set("q", search);
  return `/dashboard/pesanan?${params}`;
}
