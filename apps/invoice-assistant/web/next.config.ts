import type { NextConfig } from "next";

const config: NextConfig = {
  transpilePackages: ["auth-client", "language"],
  devIndicators: false,
};

export default config;
