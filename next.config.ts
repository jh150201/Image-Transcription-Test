import type { NextConfig } from "next";

const pages = process.env.GITHUB_PAGES === "1";
const basePath = pages ? "/Image-Transcription-Test" : "";

const nextConfig: NextConfig = {
  output: pages ? "export" : undefined,
  basePath,
  assetPrefix: pages ? `${basePath}/` : undefined,
  trailingSlash: pages,
  images: { unoptimized: true },
  env: { NEXT_PUBLIC_BASE_PATH: basePath },
  serverExternalPackages: ["tesseract.js", "sharp"],
};

export default nextConfig;
