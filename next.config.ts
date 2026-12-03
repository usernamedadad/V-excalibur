import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  distDir: process.env.AUTOFLOW_BUILD_DIR || ".next",
  reactStrictMode: true,
  transpilePackages: ["@excalidraw/excalidraw"],
  serverExternalPackages: ["mammoth", "pdfjs-dist", "undici"],

};

export default nextConfig;
