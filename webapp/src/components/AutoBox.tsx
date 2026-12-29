"use client";
/** On "For you to post" and under Today: what is still missing before KCMAS uploads by itself, network by network. */
import { useState } from "react";
import { useRouter } from "next/navigation";
import type { AutoHelp } from "@/lib/content/autohelp";
import { send } from "./Actions";
import { toast } from "./Shell";

const SETUP: Record<string, string> = { meta: "npm run meta:setup", youtube: "npm run youtube:setup" };
export function AutoBox({ list, autopilot, hand = [] }: { list: AutoHelp[]; autopilot?: boolean /* left out where the switch itself is on the page */; hand?: string[] }) {
  const [busy, setBusy] = useState(false), r = useRouter(), open = list.filter((x) => x.state !== "on"), on = list.filter((x) => x.state === "on");
  if (!open.length && !on.length) return null;
  const go = async (net: string, name: string) => { setBusy(true); const j = await send("/api/content/settings", { autoOn: net }, "PATCH"); setBusy(false); if (j) { toast(`${name}: KCMAS posts there from the next post on`); r.refresh(); } };
  return (
    <section className={`card${open.length ? " pending" : ""}`} aria-label="What KCMAS posts by itself">
      <b>{open.length ? (list.length === 1 ? `Why ${list[0].name} posts still come to you` : "KCMAS could post some of these by itself") : "KCMAS posts these by itself from now on"}</b>
      <div className="links2" style={{ marginTop: 12 }}>{[...open, ...on].map((x) => <div key={x.net}>
        <div className="row"><span><b>{x.name}</b> <span className={`tag ${x.state === "on" ? "ok" : "medium"}`}>{{ on: "switched on", off: "connected, not switched on", restart: "start KCMAS again", connect: "not connected yet" }[x.state]}</span></span>{x.state === "off" && <button className="btn go" disabled={busy} onClick={() => void go(x.net, x.name)}>Switch it on</button>}</div>
        <p className="mute" style={{ margin: "6px 0 0" }}>{x.state === "on" ? "What is still listed here was made before. The next posts go out at their times." : x.state === "off" ? `One click, and KCMAS uploads: ${x.places.join(", ")}.` : x.state === "restart" ? <>It is saved on the Mac, but KCMAS still runs with the old settings. In Terminal: <code>npm run autostart -- restart</code></> : <>{x.missing ? `Still missing: ${x.missing}. ` : ""}In Terminal, in the webapp folder: <code>{SETUP[x.net]}</code>. It asks what it needs and switches this on.</>}</p></div>)}</div>
      {autopilot !== undefined && <p className="mute small" style={{ margin: "14px 0 0" }}>{autopilot ? "Autopilot is on: what passes every check goes out without asking you." : <>Autopilot is off: each post first waits for your OK under <a href="/content">Today</a>. There you can also switch the autopilot on.</>}{hand.length > 0 && ` Always by hand: ${hand.join(", ")}.`}</p>}
    </section>
  );
}
