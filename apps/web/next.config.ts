import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Workspace packages ship TypeScript source; Next compiles them.
  transpilePackages: ["@newworld/orders", "@newworld/agent"],
};

export default nextConfig;
