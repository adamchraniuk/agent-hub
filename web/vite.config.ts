import vue from "@vitejs/plugin-vue";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [vue()],
  server: {
    port: 5176,
    proxy: { "/api": "http://localhost:3006" },
  },
});
