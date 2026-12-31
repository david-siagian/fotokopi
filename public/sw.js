// Service worker: halaman "sedang offline" untuk seluruh aplikasi, dan notifikasi push: pesanan baru
// di perangkat admin dan pesanan siap di perangkat pembeli (juga saat aplikasi ditutup). Halaman tidak disimpan di cache supaya menu, harga,
// dan data dasbor selalu yang terbaru.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

const OFFLINE_HTML = `<!doctype html>
<html lang="id">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>Offline · Fotokopi</title>
<style>
  body { margin: 0; min-height: 100dvh; display: grid; place-items: center; padding: 1.5rem; box-sizing: border-box;
    background: #f8f6f3; color: #1c1917; font: 16px/1.5 system-ui, sans-serif; text-align: center; }
  h1 { margin: 0 0 .5rem; font-size: 1.5rem; }
  p { margin: 0 0 1.5rem; color: #78716c; }
  a { display: inline-block; padding: .75rem 1.5rem; border-radius: 999px; background: #721c23; color: #fff;
    font-weight: 500; text-decoration: none; }
  @media (prefers-color-scheme: dark) { body { background: #171412; color: #f5f2ee; } p { color: #a8a29b; } }
</style>
<main>
  <h1>Sedang offline</h1>
  <p>Periksa koneksi internet, lalu coba lagi.</p>
  <a href="">Coba lagi</a>
</main>`;

// Hanya perpindahan halaman biasa (GET); kiriman form dan permintaan lain tidak disentuh.
self.addEventListener("fetch", (e) => {
  if (e.request.mode !== "navigate" || e.request.method !== "GET") return;
  e.respondWith(
    fetch(e.request).catch(() => new Response(OFFLINE_HTML, { status: 503, headers: { "Content-Type": "text/html; charset=utf-8" } })),
  );
});

self.addEventListener("push", (e) => {
  let d = {};
  try {
    d = e.data ? e.data.json() : {};
  } catch {}
  e.waitUntil(
    self.registration.showNotification(d.title || "Pesanan baru", {
      body: d.body || "",
      icon: "/icon-192.png",
      badge: "/favicon-64.png",
      tag: d.tag || "pesanan-baru",
      renotify: true,
      data: { url: d.url || "/dashboard/pesanan" },
    }),
  );
});

self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const url = (e.notification.data && e.notification.data.url) || "/dashboard/pesanan";
  e.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
      for (const c of list) {
        if (new URL(c.url).origin === location.origin && "focus" in c) {
          if ("navigate" in c) c.navigate(url);
          return c.focus();
        }
      }
      return self.clients.openWindow(url);
    }),
  );
});
