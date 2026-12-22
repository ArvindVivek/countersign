import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  // Loaded by Node as they are: langsmith asks for an optional package we do not use, PGlite carries its own WebAssembly file.
  serverExternalPackages: ["langsmith", "@electric-sql/pglite", "@swytchcode/runtime"],
  // Files read by path at run time, which the build cannot see for itself.
  outputFileTracingIncludes: {
    "/**": ["./swytchcode/**/*", "./fixtures/llm/**/*", "./drizzle/**/*", "./bench/results/*.json", "./node_modules/@swytchcode/runtime/**/*", "./node_modules/zod/**/*", "./node_modules/swytchcode-cli-linux-x64/**/*"],
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
