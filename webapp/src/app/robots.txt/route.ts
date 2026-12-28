/** Nothing here is for search engines. Facebook and Instagram fetch a finished video or picture from /api/share, and refuse files of a site whose robots.txt keeps them out. */
export const dynamic = "force-static";
export const GET = () => new Response(["User-agent: facebookexternalhit", "User-agent: Facebot", "User-agent: meta-externalagent", "User-agent: meta-externalfetcher", "Allow: /api/share", "", "User-agent: *", "Allow: /api/share", "Disallow: /", ""].join("\n"), { headers: { "content-type": "text/plain; charset=utf-8" } });
