import type { NextConfig } from "next";

const config: NextConfig = { transpilePackages: ["agent-graph", "agent-models", "auth-client"], devIndicators: false, poweredByHeader: false };

export default config;
