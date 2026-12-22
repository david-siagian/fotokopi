// Pesan Bahasa Indonesia untuk aturan zod yang tidak menulis pesannya sendiri (bawaannya berbahasa Inggris).
import { z } from "zod";

const LIMIT_UNIT: Record<string, string> = { string: " huruf", array: " pilihan" };
const limit = (n: number | bigint, origin: string) => `${n.toLocaleString("id-ID")}${LIMIT_UNIT[origin] ?? ""}`;

z.config({
  customError: (issue) => {
    if (issue.code === "too_big") return `Maksimal ${limit(issue.maximum, issue.origin)}`;
    if (issue.code === "too_small") return issue.origin === "string" && issue.minimum === 1 ? "Wajib diisi" : `Minimal ${limit(issue.minimum, issue.origin)}`;
    if (issue.code === "invalid_type") {
      if (issue.input === undefined || issue.input === null) return "Wajib diisi";
      if (issue.expected === "int") return "Isi dengan bilangan bulat";
      if (issue.expected === "number") return "Isi dengan angka";
    }
    return "Isian belum sesuai";
  },
});
