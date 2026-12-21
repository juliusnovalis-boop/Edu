import type { NextConfig } from "next";

const isMobileBuild = process.env.MOBILE_BUILD === "1";

const nextConfig: NextConfig = {
  allowedDevOrigins: ["*.e2b.app"],
  experimental: {
    agentUpgrade: "security",
  },
  ...(process.env.NODE_ENV !== "production" && !isMobileBuild
    ? {
        async headers() {
          return [
            {
              source: "/_next/static/chunks/:path*",
              headers: [
                { key: "Cache-Control", value: "no-store, no-cache, must-revalidate, max-age=0" },
              ],
            },
          ];
        },
      }
    : {}),
  ...(isMobileBuild
      ? {
        output: "export" as const,
        images: { unoptimized: true },
        trailingSlash: true,
        distDir: ".next-mobile",
        typescript: { ignoreBuildErrors: true },
      }
    : {}),
};

export default nextConfig;