"use client";
import { useEffect, useRef, useState } from "react";

const EVERY = 10 * 60_000;
/** At the bottom of the menu: who is signed in, and the way out. While a page is open it also keeps the session going, and says so when it has ended,
 *  without leaving the page, so nothing you typed is lost. */
export function SignedIn({ user, emergency }: { user: string; emergency: boolean }) {
  const [ended, setEnded] = useState(""), [busy, setBusy] = useState(false), last = useRef(0);
  useEffect(() => {
    last.current = Date.now();
    const ask = async () => {
      if (document.visibilityState === "hidden" && Date.now() - last.current < 2 * EVERY) return;
      last.current = Date.now();
      try { const r = await fetch("/api/auth/renew", { method: "POST" }); if (r.ok) setEnded(""); else if (r.status === 401) setEnded(((await r.json().catch(() => ({}))) as { error?: string }).error ?? "Your sign-in has ended."); } catch { /* offline: the next round tries again */ }
    };
    const back = () => { if (document.visibilityState === "visible" && Date.now() - last.current > 60_000) void ask(); };
    const t = setInterval(ask, EVERY); document.addEventListener("visibilitychange", back); window.addEventListener("focus", back);
    return () => { clearInterval(t); document.removeEventListener("visibilitychange", back); window.removeEventListener("focus", back); };
  }, []);
  const out = async () => { setBusy(true); try { await fetch("/api/auth/logout", { method: "POST" }); location.href = "/login?out=1"; } catch { setBusy(false); } };
  return (
    <div className="who">
      <span title={user}>{emergency ? "Signed in with the emergency password" : user}</span>
      <button type="button" onClick={out} disabled={busy}>Sign out</button>
      {ended && <div className="ended" role="alert"><span>{ended.replace(/ Sign in again\.$/, "")}</span> <a href={`/login?next=${encodeURIComponent(typeof location === "undefined" ? "/" : location.pathname + location.search)}`} target="_blank" rel="noreferrer">Sign in in a new tab</a><span>, then go on here.</span></div>}
    </div>
  );
}
