import { load } from "@/lib/store";
import { BRIEFS } from "@/lib/agents/briefs";
import { scorecards } from "@/lib/agents/goals";
import { platform, series, decisionsByWeek } from "@/lib/platform/history";
import { evaluateApproval, rankQueue, chooseModels, LIKELY_REJECT } from "@/lib/platform/routing";
import { routingTable } from "@/lib/ai/gateway";
import { ActionButton } from "@/components/Actions";

export const dynamic = "force-dynamic";

const STATUS = { ok: { label: "on goal", cls: "ok" }, watch: { label: "watch", cls: "medium" }, off: { label: "off goal", cls: "high" }, no_data: { label: "no data", cls: "" } } as const;
const pct = (x: number) => `${Math.round(x * 100)}%`;

/** A small line of the measure's saved values; gaps where a day had no number. */
function Spark({ pts }: { pts: { value: number | null }[] }) {
  const vals = pts.map((p) => p.value).filter((v): v is number => v !== null);
  if (vals.length < 2) return <span className="mute">{vals.length ? "1 day saved" : "no history yet"}</span>;
  const W = 120, H = 24, lo = Math.min(...vals), hi = Math.max(...vals), span = hi - lo || 1, step = W / Math.max(1, pts.length - 1);
  const d = pts.map((p, i) => (p.value === null ? null : `${i * step},${H - 2 - ((p.value - lo) / span) * (H - 4)}`));
  const segs: string[][] = [[]]; for (const x of d) { if (x) segs[segs.length - 1].push(x); else if (segs[segs.length - 1].length) segs.push([]); }
  return <svg width={W} height={H} role="img" aria-label={`${vals.length} days, from ${vals[0]} to ${vals[vals.length - 1]}`}>{segs.filter((s) => s.length).map((s, i) => <polyline key={i} points={s.join(" ")} fill="none" stroke="currentColor" strokeWidth="1.5" />)}</svg>;
}

export default function EvalPage() {
  const s = load(), p = platform(s), snaps = p.snapshots ?? [], cards = scorecards(s, BRIEFS);
  const weeks = decisionsByWeek(s, 8), weekIds = [...new Set(weeks.map((w) => w.week))], agents = [...new Set(weeks.map((w) => w.agent))].sort();
  const ev = evaluateApproval(s), queue = rankQueue(s, ev), choices = chooseModels(s), routes = routingTable(), report = (p.reports ?? []).at(-1);
  return (
    <div>
      <h2>Evaluation</h2>
      <p className="lead">How each agent does over time, how you decide on their work, and which model does which job. Every number comes from the app&apos;s own data. Scorecards are saved each evening by the end-of-day routine, so the history starts on the first saved day; your decisions are counted from the proposals themselves and go back to the start.</p>
      <div className="row"><ActionButton url="/api/platform" body={{ run: "snapshot" }} label="Save today's scorecards now" alt /><ActionButton url="/api/platform" body={{ run: "report" }} label="Build the weekly report now" alt /></div>

      <h3>Every agent&apos;s measures over time</h3>
      <p className="mute">{snaps.length ? `${snaps.length} day(s) saved, ${snaps[0].date} to ${snaps[snaps.length - 1].date}.` : "No day saved yet."} The line shows the saved values, oldest on the left.</p>
      <table><thead><tr><th>Agent</th><th>Measure</th><th>Now</th><th>Over time</th></tr></thead><tbody>
        {cards.flatMap((c) => c.scores.map((x, i) => <tr key={`${c.id}-${x.id}`}>
          <td>{i === 0 ? <><b>{c.agent}</b><br /><span className={`tag ${STATUS[c.status].cls}`}>{STATUS[c.status].label}</span></> : null}</td>
          <td>{x.label}<br /><span className="mute">target {x.target}</span></td>
          <td><span className={`tag ${STATUS[x.status].cls}`}>{STATUS[x.status].label}</span> <b>{x.shown}</b></td>
          <td><Spark pts={series(s, c.id, x.id)} /></td>
        </tr>))}
      </tbody></table>

      <h3>Your decisions per agent, by week</h3>
      <p className="mute">Approved as written / edited then approved / rejected. Proposals the system closed or replaced are not counted as your decisions.</p>
      {weekIds.length ? <table><thead><tr><th>Agent</th>{weekIds.map((w) => <th key={w}>{w.slice(5)}</th>)}</tr></thead><tbody>
        {agents.map((a) => <tr key={a}><td>{a}</td>{weekIds.map((w) => { const r = weeks.find((x) => x.week === w && x.agent === a); return <td key={w}>{r && r.approved + r.edited + r.rejected ? `${r.approved} / ${r.edited} / ${r.rejected}` : <span className="mute">-</span>}{r && (r.sentAsIs || r.sentEdited) ? <><br /><span className="mute">sent {r.sentAsIs} as is, {r.sentEdited} changed</span></> : null}</td>; })}</tr>)}
      </tbody></table> : <p className="mute">No proposals in the last eight weeks.</p>}

      <h3>Approval model</h3>
      <p className="mute">Learns from your own decisions how likely you are to approve each agent&apos;s kind of proposal. It never decides anything: when it proves itself, it puts the proposals you are most likely to reject at the top of the queue so they get a careful look, and marks them.</p>
      {ev.ready ? <table><thead><tr><th></th><th>Right</th><th>Brier score (lower is better)</th><th>Log loss</th></tr></thead><tbody>
        <tr><td>Per agent and action</td><td>{pct(ev.model!.accuracy)}</td><td>{ev.model!.brier.toFixed(3)}</td><td>{ev.model!.logLoss.toFixed(3)}</td></tr>
        <tr><td>One overall rate (baseline)</td><td>{pct(ev.baseline!.accuracy)}</td><td>{ev.baseline!.brier.toFixed(3)}</td><td>{ev.baseline!.logLoss.toFixed(3)}</td></tr>
      </tbody></table> : null}
      <p>{ev.ready ? `Learned from ${ev.train} older decisions, tested on the ${ev.test} made from ${ev.split} on. ` : ""}{ev.note}</p>
      {queue.rows.length ? <table><thead><tr><th>Waiting proposal</th><th>Agent</th><th>Chance you approve</th><th>Based on</th></tr></thead><tbody>
        {queue.rows.map((r) => <tr key={r.id}><td>{r.flag ? <span className="tag high">look closely</span> : null} {r.title}</td><td>{r.agent}</td><td>{pct(r.p)}</td><td className="mute">{r.basis}</td></tr>)}
      </tbody></table> : <p className="mute">Nothing waits for you.</p>}
      <p className="mute">{queue.ordered ? `Ordered by level, then lowest chance first. Marked below ${pct(LIKELY_REJECT)}.` : "Shown oldest first, the normal order."}</p>

      <h3>Models per role</h3>
      <table><thead><tr><th>Role</th><th>Job</th><th>Model now</th><th>From the saved calls (30 days)</th></tr></thead><tbody>
        {routes.map((r) => { const c = choices.find((x) => x.role === r.role); return <tr key={r.role}>
          <td><b>{r.role}</b></td><td>{r.job}</td><td>{r.model ?? <span className="mute">none: rules only</span>}{r.provider ? <><br /><span className="mute">{r.provider}</span></> : null}</td>
          <td>{c ? <>{c.models.map((m) => <div key={m.model}>{m.model}: {m.calls} call(s), {pct(m.failRate)} failed or fell back, {Math.round(m.avgMs)} ms</div>)}<span className="mute">{c.pick && c.pick !== r.model ? `Suggests ${c.pick}. ` : ""}{c.note}</span></> : <span className="mute">no calls saved</span>}</td>
        </tr>; })}
      </tbody></table>

      <h3>Weekly system report</h3>
      {report ? <><p className="mute">Week of {report.week}{report.byModel ? ", rewritten by the model from the facts below it" : ", from the rules"}.</p><pre style={{ whiteSpace: "pre-wrap" }}>{report.text}</pre></> : <p className="mute">None yet. It comes on Friday evening in Bot Operasi, or build one with the button above.</p>}
    </div>
  );
}
