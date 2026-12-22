import path from "node:path"
import tailwindcss from "@tailwindcss/vite"
import react from "@vitejs/plugin-react"
import { defineConfig } from "vite"

// Builds one script and one stylesheet into assets/ui, which index.html loads like any other file.
export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: { alias: { "@": path.resolve(import.meta.dirname, "./src") } },
  define: { "process.env.NODE_ENV": JSON.stringify("production") },
  build: {
    outDir: "../assets/ui",
    emptyOutDir: true,
    lib: { entry: "src/main.tsx", formats: ["iife"], name: "educentralUi", fileName: () => "ui.js", cssFileName: "ui" },
  },
})
