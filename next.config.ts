import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Gewone Node-server op Railway (geen serverless-timeouts bij imports).
  output: "standalone",
  poweredByHeader: false,
  // cacheComponents staat bewust uit: Next.js stuurt dan altijd eerst een schil met status 200, ook met
  // `instant = false`. Een organisatie van een ander moet een echte 404 geven (ARCHITECTURE.md §2.5).
  experimental: {
    // Nodig voor forbidden() (403 voor leden met te weinig rechten), zie ARCHITECTURE.md §2.5.
    authInterrupts: true,
  },
  logging: {
    // Anders toont `next dev` de argumenten van Server Actions in de terminal, inclusief wachtwoorden.
    serverFunctions: false,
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
