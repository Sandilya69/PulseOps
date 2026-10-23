import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  turbopack: {
    root: __dirname,
  },
  // Disable source maps in production to prevent leaking original source structure
  productionBrowserSourceMaps: false,
};

export default nextConfig;
