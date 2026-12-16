
import path from "path";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { inspectAttr } from "kimi-plugin-inspect-react";

export default defineConfig(({ command }) => ({
  base: "/",

  // On Windows a second Vite process / file watcher can lock the shared
  // deps_temp_* -> deps rename, causing EPERM. Give each DEV server its own
  // disposable cache outside synced folders (no production effect).
  cacheDir: command === "serve"
    ? path.join(
        process.env.TEMP || process.env.LOCALAPPDATA || process.cwd(),
        `convertmyfilepro-vite-${process.pid}`
      )
    : "node_modules/.vite",

  plugins: [inspectAttr(), react()],

  build: {
    emptyOutDir: false,
  },

  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
}));
