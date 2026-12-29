import type { NextConfig } from "next";

const config: NextConfig = { transpilePackages: ["agent-models"], devIndicators: false, poweredByHeader: false };

export default config;
