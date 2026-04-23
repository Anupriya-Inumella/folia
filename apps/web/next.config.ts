import path from "node:path";
import { fileURLToPath } from "node:url";
import type { NextConfig } from "next";

const configDir = path.dirname(fileURLToPath(import.meta.url));

const nextConfig: NextConfig = {
  transpilePackages: ["@folia/shared", "@folia/corpus", "@folia/rag", "@folia/insights"],
  turbopack: {
    root: path.join(configDir, "../.."),
  },
};

export default nextConfig;
