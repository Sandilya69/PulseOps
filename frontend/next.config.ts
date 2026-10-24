import type { NextConfig } from "next";

const backendOrigin = (process.env.BACKEND_ORIGIN || "http://127.0.0.1:5000").replace(/\/$/, "");

const nextConfig: NextConfig = {
  turbopack: { root: __dirname },
  distDir: process.env.NEXT_DIST_DIR || ".next",
  productionBrowserSourceMaps: false,
  async rewrites() {
    return [
      {
        source: "/api/:path*",
        destination: `${backendOrigin}/api/:path*`,
      },
    ];
  },
};

export default nextConfig;
