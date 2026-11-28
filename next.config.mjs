/** @type {import('next').NextConfig} */
const nextConfig = {
  // Static export for Vercel (free one-click deploy).
  output: "export",
  // The simulation is client-only; physics/canvas can't prerender on the server.
  experimental: {},
};

export default nextConfig;