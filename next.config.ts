import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  // Names the service worker's cache, so each build drops the last one's (R-OFF-1).
  env: { NEXT_PUBLIC_BUILD_ID: String(Date.now()) },
  turbopack: {
    rules: {
      "**/globals.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
