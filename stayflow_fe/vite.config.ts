import path from "node:path";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react-swc";
import { defineConfig } from "vite";

// FE và API luôn cùng tên miền (dev: proxy bên dưới, prod: Caddy), nên cookie đăng nhập không cần CORS.
export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: { alias: { "@": path.resolve(import.meta.dirname, "./src") } },
  server: { port: 5173, strictPort: true, proxy: { "/sitemap.xml": "http://127.0.0.1:8080", "/robots.txt": "http://127.0.0.1:8080", "/api": process.env.VITE_API_TARGET ?? "http://127.0.0.1:8080" } },
  build: { rollupOptions: { output: { manualChunks: { react: ["react", "react-dom", "react-router-dom"] } } } },
});
