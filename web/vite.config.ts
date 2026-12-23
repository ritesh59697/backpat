import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// Cross origin isolation lets the FHE WASM use threads.
const headers = {
  "Cross-Origin-Opener-Policy": "same-origin",
  "Cross-Origin-Embedder-Policy": "require-corp",
};

export default defineConfig({
  plugins: [react()],
  server: { headers },
  preview: { headers },
  optimizeDeps: { exclude: ["@zama-fhe/sdk"] },
  worker: { format: "es" },
  build: { target: "es2022" },
});
