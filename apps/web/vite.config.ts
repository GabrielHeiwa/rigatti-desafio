import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // Lê o .env da raiz do monorepo (VITE_API_URL)
  envDir: "../../",
  server: { port: 5173, host: true },
  resolve: { alias: { "@": new URL("./src", import.meta.url).pathname } },
});
