import { defineConfig } from "vite";
import { fileURLToPath } from "node:url";

const r = (p: string) => fileURLToPath(new URL(p, import.meta.url));

// Relative base, so the same build works at a domain root (Cloudflare) and under /<repo>/ (GitHub Pages).
export default defineConfig({
  base: "./",
  resolve: { alias: { "@pc/core": r("../../packages/core/src/index.ts") } },
  build: {
    outDir: "dist",
    emptyOutDir: true,
    target: "es2019",
    rollupOptions: {
      input: {
        index: r("index.html"),
        admin: r("admin.html"),
        privacy: r("privacy.html"),
        terms: r("terms.html"),
        partner: r("partner-demo.html"),
      },
    },
  },
  server: { port: 5173 },
});
