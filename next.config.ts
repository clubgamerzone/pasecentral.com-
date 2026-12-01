import type { NextConfig } from "next";
const config: NextConfig = {
  // Permit only the configured LAN hostname for development assets/HMR.
  allowedDevOrigins:
    process.env.NODE_ENV === "development" && process.env.APP_URL
      ? [new URL(process.env.APP_URL).hostname]
      : [],
  // Demo data and secrets must never enter serverless/standalone build artifacts.
  outputFileTracingIncludes: {
    "/*": ["./assets/fonts/*.ttf", "./assets/fonts/OFL.txt"],
  },
  outputFileTracingExcludes: {
    "/*": [
      "./.local/**",
      "./.env*",
      "./test-results/**",
      "./playwright-report/**",
    ],
  },
  serverExternalPackages: ["@electric-sql/pglite", "pg"],
  poweredByHeader: false,
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "no-referrer" },
          { key: "X-Frame-Options", value: "DENY" },
          {
            key: "Content-Security-Policy",
            value: "base-uri 'self'; object-src 'none'; frame-ancestors 'none'",
          },
          {
            key: "Permissions-Policy",
            value: "camera=(self), microphone=(), geolocation=()",
          },
        ],
      },
      // App Router keeps the document policy across client navigation from login.
      // Public pages share that document too; camera UI is mobile/role gated.
      {
        source: "/api/:path*",
        headers: [
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=()",
          },
        ],
      },
      {
        source: "/api/auth",
        headers: [{ key: "Cache-Control", value: "private, no-store" }],
      },
    ];
  },
};
export default config;
