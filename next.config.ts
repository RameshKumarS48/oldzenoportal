import type { NextConfig } from "next";

// `next build` makes a plain static site in out/, served free by Cloudflare
// static assets, with a tiny Worker (worker/index.ts) for the few things files
// can't do. `next dev` stays a normal Next server. See src/lib/static-route.ts.
// Old-URL redirects live in public/_redirects.
const isBuild = process.env.NODE_ENV === "production";

const nextConfig: NextConfig = {
  output: isBuild ? "export" : undefined,
  images: { unoptimized: true },
  // `*.dev.ts` files (the /api/sheets route) exist only under `next dev`.
  pageExtensions: isBuild ? ["tsx", "ts", "jsx", "js"] : ["tsx", "ts", "jsx", "js", "dev.ts"],
};

export default nextConfig;
