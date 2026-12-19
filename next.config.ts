import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  distDir: process.env.AUTOFLOW_BUILD_DIR || ".next",
  reactStrictMode: true,
  async redirects() {
    // Keep saved links to the previous guide playable without shipping a second film.
    return [
      ["product-demo.mp4", "overview.mp4"],
      ["product-demo.jpg", "overview.png"],
      ["product-demo.en.vtt", "overview.en.vtt"],
    ].map(([from, to]) => ({
      source: "/showcase/" + from,
      destination: "/showcase/" + to,
      permanent: true,
    }));
  },
  transpilePackages: ["@excalidraw/excalidraw"],
  serverExternalPackages: ["mammoth", "pdfjs-dist", "undici"],

};

export default nextConfig;
