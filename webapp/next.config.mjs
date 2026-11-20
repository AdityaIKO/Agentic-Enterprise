/** @type {import('next').NextConfig} */
const nextConfig = {
  output: "standalone", poweredByHeader: false,
  distDir: process.env.NEXT_DIST_DIR || ".next",   // npm run guard builds into .next-guard, so a running dev server is not disturbed
  // native tools used by the content studio: keep them out of the bundle so their binaries are found at run time
  serverExternalPackages: ["ffmpeg-static", "@resvg/resvg-js", "sharp"],
  // uploads of clips go through the password middleware; its default body limit is 10 MB (the library takes up to 300 MB per file)
  experimental: { middlewareClientMaxBodySize: "310mb" },
  outputFileTracingIncludes: { "/**": ["./node_modules/ffmpeg-static/ffmpeg*", "./node_modules/@resvg/**"] },
};
export default nextConfig;
