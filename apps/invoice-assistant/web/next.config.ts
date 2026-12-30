import type { NextConfig } from "next";

const config: NextConfig = {
  transpilePackages: ["auth-client", "language", "ui"],
  devIndicators: false,
};

export default config;
