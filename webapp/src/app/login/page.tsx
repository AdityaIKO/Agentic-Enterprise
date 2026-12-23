import type { Metadata } from "next";
import localFont from "next/font/local";
import { headers } from "next/headers";
import { authSetup, isLocal, safeNext } from "@/lib/auth/session";
import { Door, type View } from "./Door";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Sign in | Kraka Ops", description: "The working app of KrakaCoal.", robots: { index: false, follow: false } };

const display = localFont({ src: "./fonts/anton.woff2", variable: "--display", weight: "400", display: "swap" });
const text = localFont({ src: "./fonts/archivo.woff2", variable: "--text", weight: "100 900", display: "swap" });

/** The front door of KCMAS. Everyone may see this page, so it says nothing about the business. */
export default async function LoginPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const q = await searchParams, one = (k: string) => (typeof q[k] === "string" ? (q[k] as string).slice(0, 300) : ""), set = authSetup(process.env);
  const site = set.website ? new URL(set.website.url).host.replace(/^www\./, "") : "", asked = one("view");
  const view: View = !set.on ? "closed" : !site ? "key" : asked === "key" && set.password ? "key" : asked === "forgot" || asked === "sent" ? asked : "signin";
  return (
    <div className={`${display.variable} ${text.variable}`}>
      <Door first={view} site={site} emergency={!!set.password} local={isLocal(await headers())} next={safeNext(one("next"))} error={one("error")} note={one("note") || (one("out") ? "You are signed out." : "")} />
    </div>
  );
}
