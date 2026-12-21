import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  images: {
    unoptimized: true,
  },
  serverExternalPackages: ["node:sqlite", "pdf-parse", "mammoth"],
};

export default nextConfig;
