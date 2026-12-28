import type { NextConfig } from "next";

const devOriginHost = process.env.NEXT_DEV_ORIGIN_HOST;

const nextConfig: NextConfig = {
  serverExternalPackages: ["pdfkit"],
  outputFileTracingIncludes: {
    "/app/logbooks/aircraft/document/*": ["./node_modules/@expo-google-fonts/inter/{400Regular,600SemiBold}/*.ttf"],
  },
  allowedDevOrigins: devOriginHost ? [devOriginHost] : [],
  redirects() {
    return [
      {
        source: "/dashboard/:path*",
        destination: "/app/:path*",
        permanent: true,
      },
    ];
  },
  experimental: {
    agentFeedback: true,
  },
  cacheComponents: true,
  partialPrefetching: true,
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
