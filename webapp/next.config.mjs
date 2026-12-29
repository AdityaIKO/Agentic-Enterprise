// the version that npm run autostart builds and runs: no server bundle, its own tsconfig, and no second type check (the tests did that)
const LIVE = process.env.KCMAS_LIVE === "1";
/** @type {import('next').NextConfig} */
const nextConfig = {
  output: LIVE ? undefined : "standalone", poweredByHeader: false, devIndicators: false,   // its badge would cover "Sign out" in the menu; errors still show
  ...(LIVE ? { typescript: { ignoreBuildErrors: true, tsconfigPath: "tsconfig.live.json" } } : {}),
  distDir: process.env.NEXT_DIST_DIR || ".next",   // npm run guard builds into .next-guard, so a running dev server is not disturbed
  // native tools used by the content studio: keep them out of the bundle so their binaries are found at run time
  serverExternalPackages: ["ffmpeg-static", "@resvg/resvg-js", "sharp", "nodemailer", "imapflow"],
  // uploads of clips go through the middleware that checks the login; its default body limit is 10 MB (the library takes up to 300 MB per file)
  experimental: { middlewareClientMaxBodySize: "310mb" },
  // no other site may show KCMAS inside its own page, and links from here do not tell where they came from
  headers: async () => [{ source: "/:path*", headers: [{ key: "X-Frame-Options", value: "SAMEORIGIN" }, { key: "X-Content-Type-Options", value: "nosniff" }, { key: "Referrer-Policy", value: "same-origin" }] }],
  images: { unoptimized: true },   // Next's image service is not used, so it is closed: it had several serious holes
  outputFileTracingIncludes: { "/**": ["./brand/fonts/*", "./node_modules/ffmpeg-static/ffmpeg*", "./node_modules/@resvg/**"] },
};
export default nextConfig;
