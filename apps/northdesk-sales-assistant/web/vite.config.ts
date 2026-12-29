import vue from "@vitejs/plugin-vue";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [vue()],
  server: {
    // The login cookie belongs to the host 127.0.0.1, so the panel must open there; localhost still reaches it.
    host: "127.0.0.1",
    port: 5176,
    strictPort: true,
    proxy: { "/api": "http://127.0.0.1:3006" },
  },
});
