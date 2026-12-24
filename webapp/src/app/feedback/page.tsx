import { load } from "@/lib/store";
import { BRIEFS } from "@/lib/agents/briefs";
import { scorecards } from "@/lib/agents/goals";
import { codeLabel } from "@/lib/feedback-shared";
import { ActionButton } from "@/components/Actions";
import { Table } from "@/components/Table";
import { Head, Sec } from "@/components/ui";
import { dayOf } from "@/lib/format";

export const metadata = { title: "Goals and rules" };

export const dynamic = "force-dynamic";

const STATUS = { ok: { label: "on goal", cls: "ok" }, watch: { label: "watch", cls: "medium" }, off: { label: "off goal", cls: "high" }, no_data: { label: "not enough data", cls: "" } } as const;
const KIND: Record<string, string> = { rejected: "Rejected", edited: "Edited, then approved", sent_diff: "Changed before sending", sent_as_is: "Sent as suggested", redraft_approved: "Redraft approved" };
const clip = (t?: string, n = 160) => (t && t.length > n ? t.slice(0, n) + "..." : t ?? "");

export default function FeedbackPage() {
  const s = load(), fb = [...(s.feedback ?? [])].reverse(), rules = s.agentRules ?? [];
  const cand = rules.filter((r) => r.status === "candidate"), active = rules.filter((r) => r.status === "active");
  const cards = scorecards(s, BRIEFS);
  const count = (names: string[], kind?: string) => fb.filter((f) => names.includes(f.agent) && (!kind || f.kind === kind)).length;
  return (
    <div>
      <Head title="Goals and rules" how={<><p>Each agent works toward one goal, measured from the app&apos;s own data. Every reason you give for a rejection, every edit before you approve, and every change to a suggested reply is kept per agent. When the same thing happens twice, it becomes a rule here for you to confirm. Only confirmed rules reach the agent, and numbers are hidden before anything goes to a model.</p></>}>What each agent aims for, and what it learned from you.</Head>
      {cand.length > 0 && <><Sec title={`Confirm a rule (${cand.length})`} />{cand.map((r) => <article className="card pending decide" key={r.id}><div className="meta">{r.agent}</div><h4>{r.rule}</h4><p className="mute">{r.basis}</p><div className="row"><ActionButton url={`/api/feedback/rules/${r.id}`} body={{ decision: "active" }} label="Yes, always do this" kind="go" done="Rule confirmed" /><ActionButton url={`/api/feedback/rules/${r.id}`} body={{ decision: "dismissed" }} label="No" alt done="Rule dismissed" /></div></article>)}</>}
      <Sec title="Agents" />{!cand.length && <p className="mute">No new rules to confirm. One appears after the same reason or the same edit shows up twice.</p>}
      {[...cards].sort((x, y) => ["off", "watch", "ok", "no_data"].indexOf(x.status) - ["off", "watch", "ok", "no_data"].indexOf(y.status)).map((c) => { const b = BRIEFS.find((x) => x.id === c.id), mine = b ? active.filter((r) => b.names.includes(r.agent) || b.names.some((n) => r.agent.startsWith(n))) : []; return (
        <details className="card more" key={c.id}><summary style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}><b style={{ flex: "0 0 190px" }}>{c.agent}</b><span className={`tag ${STATUS[c.status].cls}`}>{STATUS[c.status].label}</span><span className="mute" style={{ flex: "1 1 260px", fontWeight: 400 }}>{c.goal.goal}</span></summary>
          <dl className="kv" style={{ marginTop: 16 }}>{c.scores.map((x) => <div key={x.id}><dt>{x.label}</dt><dd>{x.shown} <span className={`tag ${STATUS[x.status].cls}`}>{STATUS[x.status].label}</span><div className="mute small" style={{ fontWeight: 400 }}>target {x.target}{x.note ? `. ${x.note}` : ""}</div></dd></div>)}</dl>
          {b && <><p style={{ marginTop: 16 }}>{b.job}</p><p className="mute">Always: {b.always.join("; ")}.<br />Never: {b.never.join("; ")}.<br />When goals pull apart: {c.goal.priority}</p><p><b>Your rules:</b> {mine.length ? mine.map((r) => r.rule).join(" ") : "none yet"}</p><p className="mute small">You rejected {count(b.names, "rejected")}, edited {count(b.names, "edited") + count(b.names, "sent_diff")}, and took {count(b.names, "sent_as_is") + count(b.names, "redraft_approved")} as they were.</p></>}</details>); })}

      <Sec title={`What you told them (${fb.length})`} />
      {fb.length ? <Table find="feedback"><table><thead><tr><th>Agent</th><th>When</th><th>What happened</th><th>Detail</th></tr></thead><tbody>{fb.slice(0, 80).map((f) => <tr key={f.id}><td>{f.agent}</td><td data-v={f.t}>{dayOf(f.t)}</td><td>{KIND[f.kind] ?? f.kind}{f.code ? `: ${codeLabel(f.code)}` : ""}</td><td className="mute">{f.text ? `"${clip(f.text)}"` : f.kind === "edited" || f.kind === "sent_diff" ? `${Math.round((f.similarity ?? 0) * 100)}% of the words kept. Now: ${clip(f.after, 120)}` : clip(f.after, 120)}</td></tr>)}</tbody></table></Table> : <p className="mute">Nothing yet. Reject with a reason, edit before you approve, or log what you sent in the Leads bot.</p>}
    </div>
  );
}
