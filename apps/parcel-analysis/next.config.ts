import type { NextConfig } from "next";

const config: NextConfig = {
  transpilePackages: ["agent-graph", "agent-models", "auth-client", "database", "language", "model-usage"],
  serverExternalPackages: ["pdfkit", "unpdf", "pg"],
  devIndicators: false,
};

export default config;
