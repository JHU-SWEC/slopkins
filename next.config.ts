import type { NextConfig } from "next";

// Where Supabase Storage photos can come from. Always *.supabase.co (older
// photos keep those links), plus the project's own address when it uses a
// custom domain (e.g. https://auth.slopkins.com in NEXT_PUBLIC_SUPABASE_URL).
function supabaseImageHosts(): string[] {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const host = url ? new URL(url).hostname : null;
  return host && !host.endsWith(".supabase.co") ? ["*.supabase.co", host] : ["*.supabase.co"];
}

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  // Shared TypeScript in packages/core, compiled with the app.
  transpilePackages: ["@slopkins/core"],
  partialPrefetching: true,
  // Keeps the dev indicator off the bottom nav and the theme toggle.
  devIndicators: { position: "top-left" },
  async redirects() {
    return [
      // The Search tab became Explore. Old links (and ?q= searches) still work.
      { source: "/search", destination: "/explore", permanent: false },
      // New accounts used to pick a username here; now they get one automatically.
      { source: "/welcome", destination: "/feed", permanent: false },
    ];
  },
  experimental: {
    agentUpgrade: "security",
  },
  images: {
    // Allow images from Supabase Storage's public buckets: profile photos
    // ("avatars") and meal photos on the feed ("meal-photos").
    remotePatterns: supabaseImageHosts().flatMap((hostname) =>
      ["avatars", "meal-photos"].map((bucket) => ({
        protocol: "https" as const,
        hostname,
        pathname: `/storage/v1/object/public/${bucket}/**`,
      })),
    ),
  },
  turbopack: {
    resolveAlias: {
      // The plate scanner runs ONNX Runtime on WASM only. Transformers.js
      // imports the WebGPU bundle, which would also ship a 26 MB WASM file we
      // never load; the plain build loads its glue from /ort/ instead.
      "onnxruntime-web/webgpu": "./node_modules/onnxruntime-web/dist/ort.wasm.min.mjs",
    },
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
