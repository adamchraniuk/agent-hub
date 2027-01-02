import type { NextConfig } from "next";

const config: NextConfig = { transpilePackages: ["agent-graph", "agent-models", "audit-log", "auth-client", "database", "language", "model-usage", "pc-drawing", "ui"], serverExternalPackages: ["pg"], devIndicators: false, poweredByHeader: false };

export default config;
