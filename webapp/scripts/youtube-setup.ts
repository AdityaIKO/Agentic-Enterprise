/** npm run youtube:setup: lets KCMAS upload videos to your YouTube channel. You paste the client ID and the client secret of your own Google app (the secret stays
 *  hidden), sign in once in the browser, and the permission is kept in data/social.json on this computer. Nothing is uploaded here. */
import "./env";
import { ask, secret, signIn, Stop } from "./ask";
import { offerAuto } from "./auto";
import { readSocial, saveSocial, SOCIAL_FILE } from "../src/lib/content/social";

const TOKEN = process.env.KCMAS_GOOGLE_TOKEN || "https://oauth2.googleapis.com/token", API = process.env.KCMAS_GOOGLE_API || "https://www.googleapis.com/youtube/v3";
async function main() {
  const old = readSocial().youtube, keep = " (Enter keeps the saved one)";
  console.log("From your Google app (console.cloud.google.com, Clients, type \"Desktop app\"). Paste with Cmd+V, then press Enter.\n");
  const clientId = (await ask(`Client ID${old ? keep : ""}: `)) || old?.clientId || ""; if (!/^[\w-]+\.apps\.googleusercontent\.com$/.test(clientId)) throw new Stop("That does not look like a client ID. It ends with .apps.googleusercontent.com");
  const clientSecret = (await secret(`Client secret${old ? keep : ""}: `)) || old?.clientSecret || ""; if (clientSecret.length < 15 || /\s/.test(clientSecret)) throw new Stop("That does not look like a client secret.");
  const { code, redirect } = await signIn({ port: 3938, host: "127.0.0.1", url: (r, state) => `https://accounts.google.com/o/oauth2/v2/auth?${new URLSearchParams({ client_id: clientId, redirect_uri: r, response_type: "code", scope: "https://www.googleapis.com/auth/youtube.upload https://www.googleapis.com/auth/youtube.readonly", access_type: "offline", prompt: "consent", state })}` });
  const j = await fetch(TOKEN, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ code, client_id: clientId, client_secret: clientSecret, redirect_uri: redirect, grant_type: "authorization_code" }) }).then((r) => r.json()) as { access_token?: string; refresh_token?: string; scope?: string; error?: string; error_description?: string };
  if (!j.refresh_token || !j.access_token) throw new Stop(`Google said no: ${j.error_description ?? j.error ?? "no permission came back"}`); if (j.scope && !j.scope.includes("youtube.upload")) throw new Stop("You did not tick the box for uploading videos. Run it again and tick both boxes.");
  const c = await fetch(`${API}/channels?part=snippet&mine=true`, { headers: { authorization: `Bearer ${j.access_token}` } }).then((r) => r.json()).catch(() => ({})) as { items?: { snippet?: { title?: string } }[]; error?: { message?: string } }, name = c.items?.[0]?.snippet?.title;
  if (c.error) throw new Stop(`Google said: ${c.error.message}${/has not been used|disabled/i.test(c.error.message ?? "") ? "\n       Turn on \"YouTube Data API v3\" for your Google app and run this again." : ""}`); if (!name) throw new Stop("This Google account has no YouTube channel. Make the channel first, or sign in with the account that owns it.");
  saveSocial({ youtube: { clientId, clientSecret, refreshToken: j.refresh_token, since: new Date().toISOString() } });
  console.log(`ok     YouTube channel: ${name}\nok     saved in ${SOCIAL_FILE()}\nnote   Did you choose "Personal" as audience? Then nothing more to do. With "External" the app must be "In production" (Audience, Publish app): while it is "Testing", Google ends the permission after 7 days. If you publish it only now, run this command once more afterwards.\n\nKCMAS can upload to YouTube now, no restart needed.`);
  await offerAuto("youtube", "YouTube", false);
}
main().catch((e) => { console.error(`FIX    ${(e as Error).message}\n       Nothing was changed.`); process.exitCode = 1; }).finally(() => process.stdin.isTTY || process.stdin.destroy());
