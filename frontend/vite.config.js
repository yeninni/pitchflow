import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  return {
    base: process.env.PAGES_BASE || env.PAGES_BASE || "/",
    plugins: [react()],
    publicDir: (process.env.VITE_DATA_MODE || env.VITE_DATA_MODE) === "snapshot" ? "public" : false,
    server: { proxy: { "/api": env.API_PROXY_TARGET || "http://127.0.0.1:8100" } },
  };
});
