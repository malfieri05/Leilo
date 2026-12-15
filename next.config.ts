import type { NextConfig } from "next";

const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
];

const noStore = { key: "Cache-Control", value: "private, no-store, max-age=0" };

const nextConfig: NextConfig = {
  cacheComponents: true,
  poweredByHeader: false,
  async headers() {
    return [
      { source: "/login", headers: [...securityHeaders, noStore] },
      { source: "/auth/callback", headers: [...securityHeaders, noStore] },
      { source: "/api/auth/:path*", headers: [...securityHeaders, noStore] },
      { source: "/:path*", headers: securityHeaders },
    ];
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
