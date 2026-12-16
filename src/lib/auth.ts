import type { AstroCookies } from "astro";
import { and, eq, gt, lt, sql } from "drizzle-orm";
import type { Db } from "../db/client";
import { pendingOrdersQuery } from "../db/queries";
import { sessions, users } from "../db/schema";

export const SESSION_COOKIE = "fk_session";
const SESSION_DAYS = 30;
/** Batas iterasi PBKDF2 di Cloudflare Workers adalah 100.000. */
const PBKDF2_ITERATIONS = 100_000;

const enc = new TextEncoder();

function toB64(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
}
function fromB64(s: string): Uint8Array<ArrayBuffer> {
  return Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
}
function toHex(buf: ArrayBuffer): string {
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function pbkdf2(password: string, salt: Uint8Array<ArrayBuffer>, iterations: number): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt, iterations },
    key,
    256,
  );
  return new Uint8Array(bits);
}

function timingSafeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

/** Format: pbkdf2$<iterasi>$<salt base64>$<hash base64> (sama dengan scripts/create-user.mjs). */
export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const hash = await pbkdf2(password, salt, PBKDF2_ITERATIONS);
  return `pbkdf2$${PBKDF2_ITERATIONS}$${toB64(salt)}$${toB64(hash)}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [scheme, iter, salt, hash] = stored.split("$");
  if (scheme !== "pbkdf2" || !iter || !salt || !hash) return false;
  const actual = await pbkdf2(password, fromB64(salt), Number(iter));
  return timingSafeEqual(actual, fromB64(hash));
}

const DUMMY_HASH = `pbkdf2$${PBKDF2_ITERATIONS}$AAAAAAAAAAAAAAAAAAAAAA==$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=`;

export async function authenticate(db: Db, username: string, password: string) {
  const user = await db.query.users.findFirst({ where: eq(users.username, username) });
  // Tetap hitung hash walau user tidak ada, agar waktu respons tidak membocorkan username.
  const ok = await verifyPassword(password, user?.passwordHash ?? DUMMY_HASH);
  return ok && user ? user : null;
}

async function sha256Hex(s: string) {
  return toHex(await crypto.subtle.digest("SHA-256", enc.encode(s)));
}

export async function createSession(db: Db, cookies: AstroCookies, userId: number) {
  const token = toB64(crypto.getRandomValues(new Uint8Array(32)))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 86_400_000);
  await db.insert(sessions).values({ id: await sha256Hex(token), userId, expiresAt });
  // Bersihkan sesi kedaluwarsa sekalian.
  await db.delete(sessions).where(lt(sessions.expiresAt, new Date()));
  cookies.set(SESSION_COOKIE, token, {
    path: "/",
    httpOnly: true,
    secure: import.meta.env.PROD,
    sameSite: "lax",
    expires: expiresAt,
  });
}

function sessionQuery(db: Db, hash: string) {
  return db
    .select({ id: users.id, username: users.username })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(and(eq(sessions.id, hash), gt(sessions.expiresAt, new Date())))
    .limit(1);
}

export async function getSessionUser(db: Db, token: string) {
  const [row] = await sessionQuery(db, await sha256Hex(token));
  return row ?? null;
}

/** Cek sesi sekaligus hitung pesanan belum siap, dalam satu perjalanan ke D1 (db.batch). */
export async function getSessionAndPending(db: Db, token: string, date: string) {
  const [sess, pend] = await db.batch([sessionQuery(db, await sha256Hex(token)), pendingOrdersQuery(db, date)]);
  return { user: sess[0] ?? null, pending: pend[0]?.n ?? 0 };
}

export async function destroySession(db: Db, cookies: AstroCookies) {
  const token = cookies.get(SESSION_COOKIE)?.value;
  if (token) await db.delete(sessions).where(eq(sessions.id, await sha256Hex(token)));
  cookies.delete(SESSION_COOKIE, { path: "/" });
}

export const USERNAME_RE = /^[a-zA-Z0-9_.-]{3,32}$/;

export async function countUsers(db: Db): Promise<number> {
  const [row] = await db.select({ n: sql<number>`count(*)` }).from(users);
  return row?.n ?? 0;
}

/**
 * Membuat admin pertama. Insert bersifat atomik ("hanya jika tabel users kosong"),
 * jadi dua permintaan bersamaan tidak bisa sama-sama lolos.
 */
export async function createFirstUser(db: Db, username: string, password: string): Promise<number | null> {
  const passwordHash = await hashPassword(password);
  const res = await db.run(
    sql`INSERT INTO users (username, password_hash) SELECT ${username}, ${passwordHash} WHERE NOT EXISTS (SELECT 1 FROM users)`,
  );
  if (!res.meta.changes) return null;
  const user = await db.query.users.findFirst({ where: eq(users.username, username) });
  return user?.id ?? null;
}
