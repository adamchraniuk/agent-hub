import type { NextConfig } from "next";

const config: NextConfig = { transpilePackages: ["agent-graph", "agent-models", "auth-client", "database", "language", "model-usage", "ui"], serverExternalPackages: ["pg"], devIndicators: false, poweredByHeader: false };

export default config;
