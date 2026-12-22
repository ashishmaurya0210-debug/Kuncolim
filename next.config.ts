import type { NextConfig } from "next";
import { initOpenNextCloudflareForDev } from "@opennextjs/cloudflare";

// Cache Components stay off: OpenNext for Cloudflare does not fully support them yet.
const nextConfig: NextConfig = {
  images: {
    // Product images are served from Supabase Storage. Cloudflare image
    // optimisation is not enabled for the pilot.
    unoptimized: true,
  },
  experimental: {
    serverActions: {
      // Ad and product pictures are capped at 2 MB; leave room for multipart overhead.
      bodySizeLimit: "2.5mb",
    },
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

// Gives `next dev` access to Cloudflare bindings (no-op in production builds).
initOpenNextCloudflareForDev();
