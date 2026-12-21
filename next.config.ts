import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Gewone Node-server op Railway (geen serverless-timeouts bij imports).
  output: "standalone",
  poweredByHeader: false,
  cacheComponents: true,
  partialPrefetching: true,
  experimental: {
    // Nodig voor forbidden() (403 voor leden met te weinig rechten), zie ARCHITECTURE.md §2.5.
    authInterrupts: true,
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
