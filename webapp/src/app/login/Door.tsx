"use client";
import { useEffect, useRef, useState } from "react";
import s from "./login.module.css";
import { Wall } from "./Wall";

export type View = "signin" | "key" | "forgot" | "sent" | "closed";
interface Props { first: View; site: string; emergency: boolean; local: boolean; next: string; error: string; note: string }

export function Door({ first, site, emergency, local, next, error, note }: Props) {
  const [view, setView] = useState<View>(first), [busy, setBusy] = useState(false), [bad, setBad] = useState(error), [say, setSay] = useState(note), [email, setEmail] = useState(""), [shown, setShown] = useState(false);
  const box = useRef<HTMLDivElement>(null), start = useRef(true);
  // the cursor waits in the first field; on a phone not at the start, where the keyboard would cover the page
  useEffect(() => {
    const first = start.current; start.current = false; if (first && window.matchMedia("(pointer: coarse)").matches) return;
    (box.current?.querySelector<HTMLElement>("input:not([type=hidden])") ?? box.current?.querySelector<HTMLElement>("h1"))?.focus();
  }, [view]);
  const go = (v: View) => { setBad(""); setSay(""); setShown(false); setView(v); };

  async function send(e: React.FormEvent<HTMLFormElement>, url: string, done: (r: { next?: string }) => void) {
    e.preventDefault(); if (busy) return; const f = new FormData(e.currentTarget), body: Record<string, unknown> = { next }; f.forEach((v, k) => { body[k] = v; }); body.keep = f.get("keep") === "on";
    setBusy(true); setBad(""); setSay("");
    try {
      const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }), j = (await r.json().catch(() => ({}))) as { error?: string; next?: string };
      if (r.ok) return done(j);
      setBad(j.error ?? "KCMAS did not answer as expected. Reload the page and try again."); box.current?.querySelector<HTMLInputElement>("input[name=password]")?.select();
    } catch { setBad("KCMAS did not answer. Check that it is still running on its computer, then try again."); }
    setBusy(false);
  }
  const enter = (r: { next?: string }) => { location.replace(r.next ?? "/"); };      // stays busy: the fire is up while the app loads

  const password = (label: string) => (
    <div className={s.field}><label htmlFor="password">{label}</label>
      <div className={s.secret}><input id="password" name="password" type={shown ? "text" : "password"} required autoComplete={view === "key" ? "off" : "current-password"} autoCapitalize="none" autoCorrect="off" spellCheck={false} maxLength={500} />
        <button type="button" onClick={() => setShown(!shown)} aria-pressed={shown} aria-label={shown ? "Hide the password" : "Show the password"}>{shown ? "Hide" : "Show"}</button></div></div>
  );
  const mail = <div className={s.field}><label htmlFor="email">E-mail</label><input id="email" name="email" type="email" required autoComplete="username" autoCapitalize="none" spellCheck={false} maxLength={200} value={email} onChange={(e) => setEmail(e.target.value)} /></div>;
  const messages = <div aria-live="polite">{bad && <p className={s.bad} role="alert">{bad}</p>}{say && !bad && <p className={s.say}>{say}</p>}</div>;

  return (
    <main className={s.page}>
      <div className={s.scene}><Wall burning={busy} /><div className={s.title}><p className={s.name}>Kraka Ops</p><p className={s.what}>For the KrakaCoal team only.</p></div></div>
      <div className={s.side}>
        <header className={s.top}>{/* eslint-disable-next-line @next/next/no-img-element */}<img src="/brand/icon.png" alt="" width={36} height={36} /><a href="https://krakacoal.com">krakacoal.com</a></header>
        <div className={s.box} ref={box} key={view}>
          {view === "signin" && <>
            <h1 tabIndex={-1}>Sign in</h1><p className={s.lead}>Use the e-mail and password of your {site} admin account.</p>
            {messages}
            <form method="post" action="/api/auth/login" onSubmit={(e) => send(e, "/api/auth/login", enter)}>
              <input type="hidden" name="next" value={next} />{mail}{password("Password")}
              <div className={s.between}><label className={s.keep}><input type="checkbox" name="keep" defaultChecked /> Keep me signed in</label><button type="button" className={s.link} onClick={() => go("forgot")}>Forgot password?</button></div>
              <button className={s.go} disabled={busy}>{busy ? "Signing in…" : "Sign in"}</button>
            </form>
            {emergency && <p className={s.other}><button type="button" className={s.link} onClick={() => go("key")}>Use the emergency password</button></p>}
          </>}
          {view === "key" && <>
            <h1 tabIndex={-1}>{site ? "Emergency password" : "Sign in"}</h1>
            <p className={s.lead}>{site ? `For when ${site} cannot be reached. It is the APP_PASSWORD in KCMAS's .env file, and it opens the app for 12 hours.` : "Use the app password: APP_PASSWORD in KCMAS's .env file."}</p>
            {messages}
            <form method="post" action="/api/auth/login" onSubmit={(e) => send(e, "/api/auth/login", enter)}>
              <input type="hidden" name="next" value={next} /><input type="hidden" name="way" value="key" />{password("App password")}
              <button className={s.go} disabled={busy}>{busy ? "Signing in…" : "Sign in"}</button>
            </form>
            {site && <p className={s.other}><button type="button" className={s.link} onClick={() => go("signin")}>Back to e-mail and password</button></p>}
          </>}
          {view === "forgot" && <>
            <h1 tabIndex={-1}>Set a new password</h1><p className={s.lead}>You get an e-mail with a link. The new password then works here and on {site}.</p>
            {messages}
            <form method="post" action="/api/auth/forgot" onSubmit={(e) => send(e, "/api/auth/forgot", () => { setBusy(false); go("sent"); })}>
              {mail}<button className={s.go} disabled={busy}>{busy ? "Sending…" : "Send the link"}</button>
            </form>
            <p className={s.other}><button type="button" className={s.link} onClick={() => go("signin")}>Back to sign in</button></p>
          </>}
          {view === "sent" && <>
            <h1 tabIndex={-1}>Check your e-mail</h1>
            <p className={s.lead}>If {email ? <b>{email}</b> : "that address"} has an account, a link to set a new password is on its way. It can take a few minutes. Look in the spam folder too.</p>
            <button type="button" className={s.go} onClick={() => go("signin")}>Back to sign in</button>
          </>}
          {view === "closed" && (local ? <>
            <h1 tabIndex={-1}>No password yet</h1><p className={s.lead}>On this computer KCMAS opens without one. Everywhere else it stays closed until you set a password.</p><a className={s.go} href="/">Open KCMAS</a>
          </> : <>
            <h1 tabIndex={-1}>KCMAS is closed</h1><p className={s.lead}>No password is set, so it only opens on the computer it runs on. To open it here, run this on that computer in the folder <b>webapp</b>, then start KCMAS again:</p><pre className={s.code}>npm run login:setup</pre>
          </>)}
        </div>
      </div>
    </main>
  );
}
