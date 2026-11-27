import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  // AGENTS.md is hand-kept project memory; don't let `next dev` append its own block.
  agentRules: false,
  cacheComponents: true,
  partialPrefetching: true,
  images: {
    // PLACEHOLDER photos: the design-system page (plan 01) and the seeded dev chats (lib/data/placeholders.ts).
    // Remove when Cloudinary serves every image.
    remotePatterns: [new URL("https://images.unsplash.com/**")],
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
