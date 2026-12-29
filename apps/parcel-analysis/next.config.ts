import type { NextConfig } from "next";

const config: NextConfig = {
  transpilePackages: ["agent-graph", "agent-models", "auth-client", "database", "language"],
  serverExternalPackages: ["pdfkit", "unpdf", "pg"],
  devIndicators: false,
  // Agent Hub shows the editor in a frame. No page from outside this computer may.
  headers: async () => [{ source: "/:path*", headers: [{ key: "Content-Security-Policy", value: "frame-ancestors 'self' http://127.0.0.1:* http://localhost:*" }] }],
};

export default config;
