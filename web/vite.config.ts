import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath, URL } from "node:url";

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      // Импорт типов/констант из shared: import { ... } from "@shared"
      "@shared": fileURLToPath(new URL("../shared/src/index.ts", import.meta.url)),
    },
  },
  server: {
    port: 5173,
    // Запросы /api/... уходят на Fastify, чтобы в браузере не было CORS-проблем.
    proxy: {
      "/api": "http://127.0.0.1:3000",
    },
  },
});
