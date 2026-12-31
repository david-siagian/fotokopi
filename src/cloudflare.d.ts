// Tipe binding Cloudflare untuk kode server, tanpa global runtime Workers
// (global itu bentrok dengan tipe DOM yang dipakai skrip di browser).
type D1Database = import("@cloudflare/workers-types").D1Database;

declare module "cloudflare:workers" {
  export const env: Env;
  export function waitUntil(promise: Promise<unknown>): void;
}
