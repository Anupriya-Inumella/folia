import { loadEnvConfig } from "@next/env";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { NextConfig } from "next";

const configDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(configDir, "../..");

// Shared secrets live in the repo root (.env / .env.local); apps/web/*.env
// layers on top for web-only keys (e.g. LLAMA_PARSE) or local overrides.
loadEnvConfig(repoRoot);
loadEnvConfig(configDir);

const nextConfig: NextConfig = {
  transpilePackages: ["@folia/shared"],
  turbopack: {
    root: path.join(configDir, "../.."),
  },
};

export default nextConfig;
