import { initOpenNextCloudflareForDev } from "@opennextjs/cloudflare";
import type { NextConfig } from "next";

// In local development, give route handlers access to the D1 binding from wrangler.
if (process.env.NODE_ENV === "development") {
  void initOpenNextCloudflareForDev({ configPath: "./freebuff.wrangler.jsonc" });
}

const nextConfig: NextConfig = {
  reactStrictMode: true,
};

export default nextConfig;
