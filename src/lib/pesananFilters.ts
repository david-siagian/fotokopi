export const FILTERS = [
  { value: "semua", label: "Semua" },
  { value: "proses", label: "Belum siap" },
  { value: "belum-lunas", label: "Belum lunas" },
  { value: "selesai", label: "Selesai" },
  { value: "batal", label: "Batal" },
] as const;
export type Filter = (typeof FILTERS)[number]["value"];
