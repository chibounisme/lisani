import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [react()],
  build: { target: ["safari16", "chrome110"] },
  server: {
    host: "127.0.0.1",
    port: 1420,
    strictPort: true,
    watch: { ignored: ["**/src-tauri/**", "**/.local/**"] },
  },
  test: { include: ["src/**/*.test.ts"], environment: "node" },
});
