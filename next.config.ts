import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["canvas"],
  experimental: {
    proxyTimeout: 600_000,
  },
};

export default nextConfig;
