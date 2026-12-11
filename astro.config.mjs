// @ts-check
import { defineConfig } from "astro/config";
import cloudflare from "@astrojs/cloudflare";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  output: "server",
  // Tanpa binding KV (SESSION) dan Images: login memakai sesi di D1, dan aplikasi tidak memproses gambar.
  adapter: cloudflare({ imageService: "passthrough" }),
  session: { driver: "memory" },
  vite: {
    plugins: [tailwindcss()],
  },
});
