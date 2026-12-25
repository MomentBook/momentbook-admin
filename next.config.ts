import type { NextConfig } from "next";
// Validates the environment, so a build with a bad variable fails.
import "./src/lib/env";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // `next dev` prints a server function's arguments, and sign-in sends it
  // passwords, codes and challenge tokens.
  logging: { serverFunctions: false },
  images: {
    unoptimized: true,
  },
  // The content security policy carries a nonce, so src/proxy.ts sends it.
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          {
            key: "Referrer-Policy",
            value: "strict-origin-when-cross-origin",
          },
          {
            key: "Strict-Transport-Security",
            value: "max-age=63072000; includeSubDomains; preload",
          },
          {
            key: "X-Content-Type-Options",
            value: "nosniff",
          },
        ],
      },
    ];
  },
};

export default nextConfig;
