import type { NextConfig } from "next";

// In development the Next server forwards /api to FastAPI. In Docker, Nginx does it.
const api = process.env.API_URL ?? "http://127.0.0.1:8000";

const config: NextConfig = {
  output: "standalone",
  compress: false, // Nginx compresses in production; here it would buffer the progress stream
  poweredByHeader: false,
  // Uploads pass through proxy.ts, which would otherwise cut them off at 10 MB including form overhead.
  experimental: { proxyClientMaxBodySize: "11mb", proxyTimeout: 400_000 },
  async rewrites() {
    return [{ source: "/api/:path*", destination: `${api}/api/:path*` }];
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "same-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        ],
      },
    ];
  },
};

export default config;
