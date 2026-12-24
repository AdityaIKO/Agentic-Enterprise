/** Small building blocks every page shares. */
import Link from "next/link";
import type { ReactNode } from "react";

/** The top of a page: what it is, one line on why you are here, and the long explanation only for who opens it. */
export function Head({ title, children, how, actions }: { title: ReactNode; children?: ReactNode; how?: ReactNode; actions?: ReactNode }) {
  return <header className="head"><div><h2>{title}</h2>{children && <p>{children}</p>}</div>{actions && <div className="row">{actions}</div>}{how && <details className="how"><summary>How this works</summary><div>{how}</div></details>}</header>;
}
export const Empty = ({ title, children }: { title: string; children?: ReactNode }) => <div className="empty"><b>{title}</b>{children}</div>;
export const Sec = ({ title, href, link, id, children }: { title: ReactNode; href?: string; link?: string; id?: string; children?: ReactNode }) => <div className="sec" id={id}><h3>{title}</h3>{children}{href && <Link href={href}>{link ?? "See all"}</Link>}</div>;
export const Kpi = ({ n, children, href, hot }: { n: ReactNode; children: ReactNode; href?: string; hot?: boolean }) => (href ? <Link className={`kpi${hot ? " hot" : ""}`} href={href}><b>{n}</b>{children}</Link> : <div className={`kpi${hot ? " hot" : ""}`}><b>{n}</b>{children}</div>);
export const Bar = ({ part, tone = "", label }: { part: number; tone?: "" | "ok" | "cool"; label?: string }) => <span className={`bar ${tone}`} role="img" aria-label={label ?? `${Math.round(part * 100)}%`}><i style={{ width: `${Math.max(2, Math.min(100, part * 100))}%` }} /></span>;
export const Steps = ({ all, now }: { all: string[]; now: number }) => <ol className="steps">{all.map((s, i) => <li key={s} className={i < now ? "done" : i === now ? "now" : ""} aria-current={i === now ? "step" : undefined}>{s}</li>)}</ol>;
