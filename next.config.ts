import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  typescript: {
    ignoreBuildErrors: true,
  },
  // Allow Tailscale Funnel host so cross-origin requests aren't blocked
  // in dev. Funnel proxies https://<machine>.tail*.ts.net to 127.0.0.1:3001.
  allowedDevOrigins: [
    "desktop-36jjad3.tail143b12.ts.net",
    "localhost",
    "100.72.147.41",
  ],
};

export default nextConfig;
