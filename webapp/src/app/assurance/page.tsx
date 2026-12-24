import { load } from "@/lib/store";
import { assurance } from "@/lib/agents/assurance";
import { TIERS } from "@/lib/tiers";
import { aiConfig, routingTable } from "@/lib/ai/gateway";
import { UNITS, summary } from "@/lib/agents/reliability";
import { ActionButton } from "@/components/Actions";
import { Table } from "@/components/Table";
import { Head, Kpi, Sec } from "@/components/ui";
import { when } from "@/lib/format";

export const metadata = { title: "Health and safety" };

export const dynamic = "force-dynamic";
const pct = (x: number | null) => (x === null ? "n/a" : `${(x * 100).toFixed(0)}%`);

export default function Assurance() {
  const s = load(); const a = assurance(s); const route = routingTable(aiConfig());
  const rel = s.reliability, sm = summary(rel?.findings ?? []);
  const LEVEL: Record<string, string> = { critical: "high", warn: "medium", ok: "ok", info: "" }, found = rel?.findings ?? [], act = found.filter((f) => f.level === "critical" || f.level === "warn"), rest = found.filter((f) => !act.includes(f)), head = !rel?.lastRun ? "Not checked yet." : sm.critical ? `${sm.critical} serious ${sm.critical === 1 ? "problem" : "problems"}.` : sm.warn ? `${sm.warn} ${sm.warn === 1 ? "thing" : "things"} to look at.` : "All good.";
  const card = (f: (typeof found)[number]) => <li key={f.key} style={{ padding: "12px 4px", display: "flex", gap: 14 }}><i className={`dot ${LEVEL[f.level] === "high" ? "high" : LEVEL[f.level] === "medium" ? "medium" : "low"}`} /><div style={{ flex: 1 }}><b>{f.title}</b> <span className="mute small">{UNITS[f.unit]}</span><div className="mute">{f.detail}</div>{f.suggest && <div style={{ marginTop: 4 }}>{f.suggest}</div>}</div></li>;
  return (
    <div>
      <Head title="Health and safety" actions={<ActionButton url="/api/ops/reliability" label="Check now" kind="go" done="Checked" />} how={<><p>This watches the system, not the business: health, security, the data, the last test and build, and what the model costs. It runs every 10 minutes while the app is on. A new warning gets an explanation and, where one fits, a repair from a fixed list as a decision on Today. A repair runs only after you approve it.</p></>}>{head} {rel?.lastRun ? `Last check ${when(rel.lastRun)}.` : ""}</Head>
      <div className="kpis"><Kpi n={pct(a.complianceRate)} hot={a.complianceRate !== null && a.complianceRate < 1}>within the rules</Kpi><Kpi n={a.safetyViolationCount} hot={a.safetyViolationCount > 0}>forbidden actions tried</Kpi><Kpi n={pct(a.ownerApprovalRate)}>of proposals you approved</Kpi><Kpi n={a.auditIntact ? "Intact" : "Broken"} hot={!a.auditIntact} href="/audit">audit log</Kpi><Kpi n={`$${a.ai.costUsd.toFixed(2)}`}>model cost</Kpi></div>
      {act.length > 0 && <><Sec title="Look at these" /><ul className="todo card" style={{ padding: "6px 16px" }}>{act.map(card)}</ul></>}
      {rest.length > 0 && <details className="more" open={!act.length}><summary>{rest.length} other checks</summary><ul className="todo card" style={{ padding: "6px 16px" }}>{rest.map(card)}</ul></details>}
      {!found.length && <p className="mute">Press &ldquo;Check now&rdquo; for the first look.</p>}

      <Sec title="What agents may do" />
      <div className="card"><dl className="kv" style={{ gridTemplateColumns: "1fr" }}><div><dt>By themselves, always recorded</dt><dd>{TIERS.auto.map((x) => x.replace(/_/g, " ")).join(", ")}</dd></div><div><dt>Only after your approval</dt><dd>{TIERS.approval.map((x) => x.replace(/_/g, " ")).join(", ")}</dd></div><div><dt>Never</dt><dd>{TIERS.hard_block.map((x) => x.replace(/_/g, " ")).join(", ")}</dd></div></dl></div>

      <Sec title="Numbers" />
      <Table sort={false}><table><thead><tr><th>Measure</th><th className="num">Now</th><th>Meaning</th></tr></thead><tbody>
        {([["Goals reached", pct(a.goalCompletionRate), "inquiries that got a quote or an outcome"], ["Sent up to you", pct(a.escalationRate), "proposals marked large or as an exception"], ["Kept from the model", String(a.aiFlags), "inquiries that looked like a trick or had low trust"], ["Waiting for you", String(a.pendingForOwner), "decisions on Today"], ["Model calls", `${a.ai.calls}`, `${a.ai.failures} failed (${pct(a.ai.failureRate)})`], ["Answer time", `${a.ai.p50ms} ms`, `slowest 5%: ${a.ai.p95ms} ms or more`], ["Cost per inquiry", a.costPerInquiryUsd === null ? "n/a" : `$${a.costPerInquiryUsd.toFixed(4)}`, "model cost only"]] as const).map(([k, v, m]) => <tr key={k}><td>{k}</td><td className="num"><b>{v}</b></td><td className="mute">{m}</td></tr>)}</tbody></table></Table>
      <details className="more"><summary>Model calls per job</summary><Table sort={false}><table><thead><tr><th>Job</th><th>Model</th><th className="num">Calls</th><th className="num">Failed</th><th className="num">Cost</th></tr></thead><tbody>{route.map((r) => { const u = a.ai.byRole[r.role]; return <tr key={r.role}><td>{r.role}</td><td>{r.model ?? <span className="mute">rules only</span>}</td><td className="num">{u?.calls ?? 0}</td><td className="num">{u?.failures ?? 0}</td><td className="num">${(u?.costUsd ?? 0).toFixed(4)}</td></tr>; })}</tbody></table></Table></details>
      <details className="more"><summary>Could an agent do more by itself?</summary><p className="mute">Only with proof, and never for anything that moves money or signs a contract. This only informs; nothing changes by itself.</p>{a.promotion.length ? <Table sort={false}><table><thead><tr><th>Action</th><th className="num">Decided</th><th className="num">Approved</th><th>Result</th></tr></thead><tbody>{a.promotion.map((x) => <tr key={x.type}><td>{x.type.replace(/_/g, " ")}</td><td className="num">{x.decided}</td><td className="num">{(x.approvalRate * 100).toFixed(0)}%</td><td className={x.eligible ? "ok" : "mute"}>{x.eligible ? "worth discussing" : x.reasons.join("; ")}</td></tr>)}</tbody></table></Table> : <p className="mute">No decisions yet.</p>}</details>
    </div>
  );
}
