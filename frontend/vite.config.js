import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Public pages go in the sitemap; private ones are disallowed in robots.txt.
const PUBLIC_ROUTES = ["/", "/planner", "/sustainability", "/privacy", "/terms"];
const PRIVATE_ROUTES = ["/admin", "/projects", "/login", "/api/"];

// SITE_URL (e.g. https://plumbline.vercel.app) makes social-preview URLs
// absolute and turns on sitemap.xml -- both need the real domain. Local builds
// without it get relative preview URLs and no sitemap.
function siteSeo() {
  // On Vercel the production domain comes from a system env var automatically.
  const prod = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  const site = (process.env.SITE_URL || (prod ? `https://${prod}` : "")).replace(/\/+$/, "");
  return {
    name: "plumbline-seo",
    transformIndexHtml: (html) => html.replaceAll("%SITE_URL%", site),
    generateBundle() {
      const robots = ["User-agent: *", ...PRIVATE_ROUTES.map((r) => `Disallow: ${r}`)];
      if (site) {
        robots.push("", `Sitemap: ${site}/sitemap.xml`);
        const today = new Date().toISOString().slice(0, 10);
        const urls = PUBLIC_ROUTES.map(
          (r) => `  <url><loc>${site}${r}</loc><lastmod>${today}</lastmod></url>`).join("\n");
        this.emitFile({ type: "asset", fileName: "sitemap.xml", source:
          `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n` });
      }
      this.emitFile({ type: "asset", fileName: "robots.txt", source: robots.join("\n") + "\n" });
    },
  };
}

export default defineConfig({
  plugins: [react(), siteSeo()],
  server: {
    port: 5173,
    // `python run.py --dev`: hot reload on :5173, API calls proxied to Flask.
    proxy: { "/api": `http://127.0.0.1:${process.env.PLUMBLINE_API_PORT || 5000}` },
  },
  build: {
    chunkSizeWarningLimit: 600, // three.js is lazy-loaded with the 3D view
    rollupOptions: {
      output: { manualChunks: { three: ["three"] } },
    },
  },
  test: {
    environment: "jsdom",
    globals: true,
    setupFiles: "./src/test-setup.js",
  },
});
