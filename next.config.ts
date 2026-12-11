import type { NextConfig } from "next";

const isDevelopment = process.env.NODE_ENV === "development";

const contentSecurityPolicy = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDevelopment ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https: http:",
  "font-src 'self' data:",
  "media-src 'self' blob:",
  "connect-src 'self' http://127.0.0.1:8765 http://localhost:8765",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: contentSecurityPolicy },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-DNS-Prefetch-Control", value: "off" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=(), payment=(), usb=(), browsing-topics=()",
  },
  {
    key: "Strict-Transport-Security",
    value: "max-age=63072000; includeSubDomains; preload",
  },
];

const nextConfig: NextConfig = {
  outputFileTracingIncludes: { "/api/personal/journal/image": ["./ops/mainland/journal-word-template.docx"], "/api/cet": ["./data/cet/*.json", "./data/cet/listening/*.json"], "/api/admin/cet-paper": ["./data/cet/*.json", "./data/cet/listening/*.json"] },
  output: "standalone",
  images: {
    remotePatterns: [{ protocol: "https", hostname: "context-reader.com", pathname: "/storage/v1/object/public/public-article-covers/**" }],
    minimumCacheTTL: 31536000,
    formats: ["image/webp"],
    deviceSizes: [480, 768, 1080, 1440, 1920],
  },
  outputFileTracingRoot: process.cwd(),
  // Keep development assets isolated so `next build` cannot blank a running
  // localhost session by replacing the dev server's CSS and chunk manifests.
  distDir: isDevelopment ? ".next-dev" : ".next",
  poweredByHeader: false,
  async rewrites() {
    // Production serves immutable audio directly through Caddy. Local
    // development proxies only this public media path, retaining same-origin CSP.
    const discovery = ["oauth-authorization-server","oauth-protected-resource","oauth-protected-resource/mcp"].map(path=>({
      source:"/.well-known/"+path, destination:"/chat-connect/metadata/"+path,
    }));
    if (isDevelopment) discovery.push({ source: "/cet-audio/:file", destination: "https://context-reader.com/cet-audio/:file" });
    return discovery;
  },
  experimental: {
    cpus: 1,
    // Include multipart overhead above the document limit. Otherwise
    // middleware truncates valid uploads at its default 10 MiB boundary.
    // Kept equal to MAX_DOCUMENT_BYTES by the multipart boundary regression.
    middlewareClientMaxBodySize: 50 * 1024 * 1024 + 16384,
  },
  async headers() {
    return [
      { source: "/document-runtime/:version/:path*", headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }] },
      { source: "/showcase/:path*", headers: [{ key: "Cache-Control", value: "public, max-age=604800, stale-while-revalidate=2592000" }] },
      {
        source: "/:path*",
        headers: securityHeaders,
      },
      {
        source: "/document-runtime/:version/:path*",
        // The PDF worker needs WASM for image/color decoding. Its response CSP
        // applies independently of the reader page; JavaScript eval stays off.
        headers: [{ key: "Content-Security-Policy", value: contentSecurityPolicy.replace("script-src 'self'", "script-src 'self' 'wasm-unsafe-eval'") }],
      },
      {
        source: "/admin/experience/frame",
        headers: [
          { key: "Content-Security-Policy", value: contentSecurityPolicy.replace("frame-ancestors 'none'", "frame-ancestors 'self'").replace("script-src 'self'", "script-src 'self' 'wasm-unsafe-eval'") },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "Cache-Control", value: "private, no-store" },
        ],
      },
      {source:"/admin/ui-studio/frame",headers:[
        {key:"Content-Security-Policy",value:contentSecurityPolicy.replace("frame-ancestors 'none'","frame-ancestors 'self'").replace("script-src 'self'","script-src 'self' 'wasm-unsafe-eval'")},
        {key:"X-Frame-Options",value:"SAMEORIGIN"},{key:"Cache-Control",value:"private, no-store"}
      ]},
      {source:"/admin/ui-studio",headers:[{key:"Cache-Control",value:"private, no-store"}]},
      {
        source: "/english",
        // Rapier's bundled WASM is used only by the homepage lanyard.
        // Keep JavaScript eval prohibited in production and all other routes unchanged.
        headers: [{ key: "Content-Security-Policy", value: contentSecurityPolicy.replace("script-src 'self'", "script-src 'self' 'wasm-unsafe-eval'") }],
      },
      {
        source: "/api/admin/:path*",
        headers: [
          { key: "Cache-Control", value: "private, no-store" },
          { key: "Vary", value: "Cookie" },
        ],
      },
    ];
  },
};

export default nextConfig;
