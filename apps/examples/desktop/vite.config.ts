import react from "@vitejs/plugin-react"
import { defineConfig } from "vite"

export default defineConfig({
  root: "ui",
  plugins: [react()],
  clearScreen: false,
  // Tauri waits for this address, so another port must be an error.
  server: { port: 1420, strictPort: true },
  build: { outDir: "../dist", emptyOutDir: true },
})
