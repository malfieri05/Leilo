import type { NextConfig } from "next";
import { renamedRoutes } from "./src/lib/nav";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  // Renamed pages: the old URL keeps working and carries its query string to the new one.
  async redirects() {
    return renamedRoutes.map(({ from, to }) => ({ source: from, destination: to, permanent: false }));
  },
  outputFileTracingIncludes: {
    "*": ["./fixtures/hubspot-sku-map/**/*"],
  },
  experimental: {
    serverActions: {
      bodySizeLimit: "8mb",
    },
  },
  partialPrefetching: true,
  turbopack: {
    root: process.cwd(),
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
