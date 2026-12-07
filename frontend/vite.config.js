import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// During development every request to /api is forwarded to the FastAPI backend,
// so the browser never needs CORS and the frontend has no hard-coded backend URL.
export default defineConfig({
  plugins: [react()],
  server: {
    port: 3000,
    strictPort: true,
    open: true,
    proxy: {
      "/api": { target: "http://localhost:8000", changeOrigin: true },
    },
  },
  preview: { port: 3000 },
});
