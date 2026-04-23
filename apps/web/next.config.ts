import path from "node:path";
import { fileURLToPath } from "node:url";
import type { NextConfig } from "next";

const configDir = path.dirname(fileURLToPath(import.meta.url));

const nextConfig: NextConfig = {
  transpilePackages: ["@pcos/shared", "@pcos/corpus", "@pcos/rag", "@pcos/insights"],
  turbopack: {
    root: path.join(configDir, "../.."),
  },
};

export default nextConfig;
