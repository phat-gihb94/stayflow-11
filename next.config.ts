import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["better-sqlite3", "@prisma/adapter-better-sqlite3", "nodemailer", "sharp", "tesseract.js", "zxing-wasm"],
  poweredByHeader: false,
  typedRoutes: false,
  // Hai ảnh giấy tờ chụp bằng điện thoại, mỗi ảnh tối đa 15 MB (MAX_UPLOAD_MB).
  experimental: { serverActions: { bodySizeLimit: "32mb" } },
  headers: async () => [
    {
      source: "/:path*",
      headers: [
        { key: "X-Frame-Options", value: "DENY" },
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "Referrer-Policy", value: "same-origin" },
        { key: "Content-Security-Policy", value: "frame-ancestors 'none'; object-src 'none'; base-uri 'self'; form-action 'self'" },
      ],
    },
  ],
};
export default nextConfig;
