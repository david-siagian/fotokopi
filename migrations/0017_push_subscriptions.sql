-- Idempotent: versi bernomor 0016 sempat diterapkan ke database preview sebelum dinomori ulang.
-- Perangkat admin yang mengaktifkan notifikasi push (Web Push) dari dasbor.
CREATE TABLE IF NOT EXISTS push_subscriptions (
  id integer PRIMARY KEY AUTOINCREMENT NOT NULL,
  user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  endpoint text NOT NULL,
  p256dh text NOT NULL,
  auth text NOT NULL,
  created_at integer NOT NULL DEFAULT (unixepoch())
);
CREATE UNIQUE INDEX IF NOT EXISTS push_subscriptions_endpoint_idx ON push_subscriptions (endpoint);
