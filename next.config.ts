import type { NextConfig } from "next";

// `pnpm build` makes a static site in out/ (no server needed): the dashboard reads one data
// file, public/data/network.json, in the browser. scripts/07_static_site.sh then makes the
// file paths relative so the site also works from a sub-folder or as a shared link.
const nextConfig: NextConfig = {
  output: "export",
  images: { unoptimized: true },
  // The template's cacheComponents / partialPrefetching (Partial Prerendering) are off:
  // Next.js does not allow them with a static export, and this page needs no server.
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
