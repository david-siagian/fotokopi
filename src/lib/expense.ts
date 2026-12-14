import type { ExpenseCategory } from "../db/schema";

export const CATEGORY_LABEL: Record<ExpenseCategory, string> = {
  bahan: "Bahan",
  alat: "Alat",
  operasional: "Operasional",
};
export const CATEGORY_STYLE: Record<ExpenseCategory, string> = {
  bahan: "bg-amber-50 text-amber-800",
  alat: "bg-sky-50 text-sky-800",
  operasional: "bg-violet-50 text-violet-800",
};
