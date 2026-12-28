/** npm run linkedin:setup: lets KCMAS post on your LinkedIn profile, or on the company page once LinkedIn has approved your app for that ("Community Management API").
 *  You paste the client ID and secret of your own LinkedIn app (the secret stays hidden) and sign in once in the browser. Nothing is posted here. */
import { ask, secret, signIn, Stop } from "./ask";
import { readSocial, saveSocial, SOCIAL_FILE } from "../src/lib/content/social";

const AUTH = process.env.KCMAS_LINKEDIN_AUTH || "https://www.linkedin.com/oauth/v2", API = process.env.KCMAS_LINKEDIN_API || "https://api.linkedin.com";
async function main() {
  const old = readSocial().linkedin, keep = " (Enter keeps the saved one)", was = old?.author.match(/organization:(\d+)/)?.[1];
  console.log("From your LinkedIn app (linkedin.com/developers/apps, Auth). There, under \"Authorized redirect URLs\", add exactly:\n\n  http://localhost:3939/callback\n\nPaste with Cmd+V, then press Enter.\n");
  const clientId = (await ask(`Client ID${old ? keep : ""}: `)) || old?.clientId || ""; if (!/^[\w-]{8,40}$/.test(clientId)) throw new Stop("That does not look like a client ID. It is one short word of letters and numbers.");
  const clientSecret = (await secret(`Client secret${old ? keep : ""}: `)) || old?.clientSecret || ""; if (clientSecret.length < 10 || /\s/.test(clientSecret)) throw new Stop("That does not look like a client secret.");
  const page = (await ask(`Number of the company page, only if LinkedIn approved the app for pages (${was ? `Enter for ${was}, "me" for your own profile` : "Enter for your own profile"}): `)) || was || "", org = page === "me" ? "" : page; if (org && !/^\d+$/.test(org)) throw new Stop("The page number is only digits: open the page as admin and look at the address, linkedin.com/company/NUMBER/admin.");
  const { code, redirect } = await signIn({ port: 3939, host: "localhost", url: (r, state) => `https://www.linkedin.com/oauth/v2/authorization?${new URLSearchParams({ response_type: "code", client_id: clientId, redirect_uri: r, state, scope: org ? "w_organization_social" : "openid profile w_member_social" })}` });
  const j = await fetch(`${AUTH}/accessToken`, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ grant_type: "authorization_code", code, client_id: clientId, client_secret: clientSecret, redirect_uri: redirect }) }).then((r) => r.json()) as { access_token?: string; expires_in?: number; refresh_token?: string; error?: string; error_description?: string };
  if (!j.access_token) throw new Stop(`LinkedIn said no: ${j.error_description ?? j.error ?? "no permission came back"}`);
  let author = `urn:li:organization:${org}`, name = `page ${org}`;
  if (!org) { const u = await fetch(`${API}/v2/userinfo`, { headers: { authorization: `Bearer ${j.access_token}` } }).then((r) => r.json()) as { sub?: string; name?: string }; if (!u.sub) throw new Stop("LinkedIn did not say whose profile this is. In the app, Products, add both \"Share on LinkedIn\" and \"Sign In with LinkedIn using OpenID Connect\", then run this again."); author = `urn:li:person:${u.sub}`; name = u.name ?? "your profile"; }
  const endsAt = new Date(Date.now() + (j.expires_in ?? 5184000) * 1000).toISOString(); saveSocial({ linkedin: { clientId, clientSecret, accessToken: j.access_token, refreshToken: j.refresh_token, endsAt, author, name } });
  console.log(`ok     LinkedIn: ${name}\nok     saved in ${SOCIAL_FILE()}\n${j.refresh_token ? "ok     the permission renews itself" : `note   LinkedIn ends this permission on ${endsAt.slice(0, 10)}. KCMAS reminds you a week before; then run this again (one minute).`}\n\nKCMAS can post on LinkedIn now, no restart needed. Under Content, Schedule, "posts by itself" must be ticked next to LinkedIn post.`);
}
main().catch((e) => { console.error(`FIX    ${(e as Error).message}\n       Nothing was changed.`); process.exitCode = 1; }).finally(() => process.stdin.isTTY || process.stdin.destroy());
