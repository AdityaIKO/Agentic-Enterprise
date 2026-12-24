import "./globals.css";
import type { Metadata, Viewport } from "next";
import { headers } from "next/headers";
import { BARE, EMERGENCY, userOf } from "@/lib/auth/session";
import { SignedIn } from "@/components/SignedIn";
import { Shell } from "@/components/Shell";
import { load } from "@/lib/store";
import { badges } from "@/lib/badges";

export const metadata: Metadata = { title: { default: "KCMAS", template: "%s | KCMAS" }, description: "KrakaCoal operations: quoting, purchasing, documents, shipping, cash and marketing.", robots: { index: false, follow: false }, icons: "/brand/icon.png" };
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#0e0e10" };
// before the first paint, so a dark screen does not flash white
const THEME = `try{var t=localStorage.getItem("kcmas.theme");if(t==="dark"||t==="light")document.documentElement.dataset.theme=t}catch(e){}`;

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const h = await headers(), user = userOf(h);
  if (h.get(BARE)) return <html lang="en"><body className="bare">{children}</body></html>;      // the login page has no menu
  return (
    <html lang="en" suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: THEME }} /></head>
      <body><Shell badges={badges(load())} who={user ? <SignedIn user={user} emergency={user === EMERGENCY} /> : null}>{children}</Shell></body>
    </html>
  );
}
