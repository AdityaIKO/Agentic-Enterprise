import { load } from "@/lib/store";
import { BRIEFS } from "@/lib/agents/briefs";
import { scorecards } from "@/lib/agents/goals";
import { codeLabel } from "@/lib/feedback-shared";
import { ActionButton } from "@/components/Actions";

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
      <h2>Agent goals and feedback</h2>
      <p className="lead">Each agent works toward one goal, measured from the app's own data. Below that, what each agent learned from you. Every rejection reason, every edit you made before approving, and every change you made to a Leads bot suggestion before sending is logged here per agent. When the same thing happens twice, it becomes a rule you can confirm. Only confirmed rules reach the agent; numbers are hidden before anything goes to a model.</p>

      <h3>Goals and scorecard</h3>
      <p className="mute">Goals guide how an agent proposes; you still decide everything. With too little data a measure says so instead of showing a number. An agent off its goal shows up in the morning briefing.</p>
      <table><thead><tr><th>Agent</th><th>Goal</th><th>Measures now</th></tr></thead><tbody>
        {cards.map((c) => <tr key={c.id}>
          <td><b>{c.agent}</b><br /><span className={`tag ${STATUS[c.status].cls}`}>{STATUS[c.status].label}</span></td>
          <td>{c.goal.goal}<br /><span className="mute">When goals pull apart: {c.goal.priority}</span></td>
          <td>{c.scores.map((x) => <div key={x.id} style={{ marginBottom: 4 }}><span className={`tag ${STATUS[x.status].cls}`}>{STATUS[x.status].label}</span> {x.label}: <b>{x.shown}</b> <span className="mute">target {x.target}{x.note ? `. ${x.note}` : ""}</span></div>)}</td>
        </tr>)}
      </tbody></table>

      <h3>Rules waiting for you ({cand.length})</h3>
      {cand.map((r) => (
        <div className="card pending" key={r.id}>
          <div><span className="tag">{r.agent}</span><span className="tag">learned rule</span></div>
          <p style={{ margin: "6px 0 2px" }}><b>{r.rule}</b></p>
          <p className="mute" style={{ margin: "0 0 6px" }}>{r.basis}</p>
          <div className="row"><ActionButton url={`/api/feedback/rules/${r.id}`} body={{ decision: "active" }} label="Confirm: use this rule" /><ActionButton url={`/api/feedback/rules/${r.id}`} body={{ decision: "dismissed" }} label="Dismiss" alt /></div>
        </div>
      ))}
      {!cand.length && <p className="mute">No new rules. They appear after the same reason or the same edit shows up twice.</p>}

      <h3>Each agent's brief</h3>
      <p className="mute">The brief starts every model call that agent makes, and the one redraft after a rejection.</p>
      <table><thead><tr><th>Agent</th><th>Job, always, never</th><th>Your rules</th><th>Feedback</th></tr></thead><tbody>
        {BRIEFS.map((b) => {
          const mine = active.filter((r) => b.names.includes(r.agent) || b.names.some((n) => r.agent.startsWith(n)));
          return <tr key={b.id}>
            <td><b>{b.names[0]}</b></td>
            <td>{b.job}<br /><span className="mute">Always: {b.always.join("; ")}. Never: {b.never.join("; ")}.</span></td>
            <td>{mine.length ? mine.map((r) => <div key={r.id}>{r.rule}</div>) : <span className="mute">none yet</span>}</td>
            <td className="mute">{count(b.names, "rejected")} rejected, {count(b.names, "edited") + count(b.names, "sent_diff")} edited, {count(b.names, "sent_as_is") + count(b.names, "redraft_approved")} taken as is</td>
          </tr>;
        })}
      </tbody></table>

      <h3>Latest feedback ({fb.length})</h3>
      <table><thead><tr><th>When</th><th>Agent</th><th>What happened</th><th>Detail</th></tr></thead><tbody>
        {fb.slice(0, 40).map((f) => <tr key={f.id}>
          <td>{f.t.slice(0, 10)}</td><td>{f.agent}</td><td>{KIND[f.kind] ?? f.kind}{f.code ? `: ${codeLabel(f.code)}` : ""}{f.proposalId ? ` (${f.proposalId})` : ""}</td>
          <td className="mute">{f.text ? `"${clip(f.text)}"` : f.kind === "edited" || f.kind === "sent_diff" ? `${Math.round((f.similarity ?? 0) * 100)}% of the words kept. Now: ${clip(f.after, 120)}` : clip(f.after, 120)}</td>
        </tr>)}
        {!fb.length && <tr><td className="mute" colSpan={4}>Nothing yet. Reject with a reason, edit before approving, or log what you sent in the Leads bot.</td></tr>}
      </tbody></table>
    </div>
  );
}
