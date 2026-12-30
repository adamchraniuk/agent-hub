import vue from "@vitejs/plugin-vue";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [vue()],
  server: {
    // The API accepts the panel only from this port, so another free port would break every save.
    host: "127.0.0.1",
    port: 5176,
    strictPort: true,
    proxy: { "/api": process.env.NORTHDESK_URL || "http://127.0.0.1:3006" },
  },
});
