"use client";
import { useEffect, useState } from "react";

/** Pairing for Bot Operasi (the third bot: briefing, day report, approvals, system alerts). */
export function OpsBotCard() {
  const [v, setV] = useState<{ tokenSet: boolean; paired: boolean; pairCode?: string; mutedUntil?: string | null } | null>(null);
  useEffect(() => { fetch("/api/ops/bot").then((r) => r.json()).then(setV).catch(() => undefined); }, []);
  const post = async (action: string) => { const r = await fetch("/api/ops/bot", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action }) }); setV(await r.json()); };
  if (!v) return null;
  return (
    <div className="card">
      <b>Bot Operasi (Telegram)</b>{" "}
      {!v.tokenSet ? <span className="mute">Not set up. Create a third bot with @BotFather, put <code>TELEGRAM_OPS_BOT_TOKEN=...</code> in <code>webapp/.env</code> and restart. It is separate from the content bot and the Leads bot.</span>
        : v.paired ? <span>Paired{v.mutedUntil && Date.parse(v.mutedUntil) > Date.now() ? `, muted until ${new Date(v.mutedUntil).toLocaleTimeString()}` : ""}. Briefing, day report, approvals and alerts go there. <button className="btn alt" onClick={() => post("unpair")}>Unpair</button></span>
        : <span>Token found. <button className="btn alt" onClick={() => post("pair")}>Make a pairing code</button>{v.pairCode && <> Send <code>/pair {v.pairCode}</code> to Bot Operasi. The code works once.</>}</span>}
    </div>
  );
}
