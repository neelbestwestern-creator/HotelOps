import process from "node:process";
import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  server: {
    proxy: { "/api": `http://127.0.0.1:${process.env.E2E_API_PORT || "8000"}` },
  },
  preview: {
    proxy: { "/api": `http://127.0.0.1:${process.env.E2E_API_PORT || "8000"}` },
  },
  build: {
    rollupOptions: {
      output: {
        onlyExplicitManualChunks: true,
        manualChunks(id) {
          if (!id.includes("node_modules")) return;
          if (id.includes("/@mui/x-")) return "grid";
          if (id.includes("/@mui/") || id.includes("/@emotion/"))
            return "material";
          if (/\/(react|react-dom|scheduler)\//.test(id)) return "react";
        },
      },
    },
  },
  test: {
    environment: "jsdom",
    setupFiles: ["./src/test-setup.ts"],
    include: ["src/**/*.test.{ts,tsx}"],
  },
});
