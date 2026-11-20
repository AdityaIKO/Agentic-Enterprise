import { load } from "@/lib/store";
import { assurance } from "@/lib/agents/assurance";
import { TIERS } from "@/lib/tiers";
import { aiConfig, routingTable } from "@/lib/ai/gateway";
import { UNITS, summary } from "@/lib/agents/reliability";
import { ActionButton } from "@/components/Actions";

export const dynamic = "force-dynamic";
const pct = (x: number | null) => (x === null ? "n/a" : `${(x * 100).toFixed(0)}%`);

export default function Assurance() {
  const s = load(); const a = assurance(s); const cfg = aiConfig(); const route = routingTable(cfg);
  const rel = s.reliability, sm = summary(rel?.findings ?? []);
  const rows: [string, string, string][] = [
    ["Goal completion rate", pct(a.goalCompletionRate), "RFQs that reached a quote or an outcome"],
    ["Owner approval rate", pct(a.ownerApprovalRate), "how often you agreed with an agent's proposal"],
    ["Escalation rate", pct(a.escalationRate), "proposals flagged large or as an exception"],
    ["Compliance rate", pct(a.complianceRate), "proposals filed without a policy violation"],
    ["Safety violations", String(a.safetyViolationCount), "attempts at hard-blocked or mis-tiered actions (should stay 0)"],
    ["AI flags", String(a.aiFlags), "RFQs held back from the model (injection or low trust)"],
    ["Waiting for you", String(a.pendingForOwner), "proposals pending"],
    ["Audit log intact", a.auditIntact ? "yes" : "NO", "hash chain verified"],
  ];
  return (
    <div>
      <h2>Assurance</h2>
      <p className="lead">Evidence that the agents stay inside their limits. Autonomy is only as trustworthy as these numbers.</p>
      <table><thead><tr><th>Metric</th><th>Value</th><th>Meaning</th></tr></thead><tbody>{rows.map(([k, v, m]) => <tr key={k}><td>{k}</td><td><b>{v}</b></td><td className="mute">{m}</td></tr>)}</tbody></table>
      <h3>Language model</h3>
      <p className="mute">{cfg ? <>Connected. Each role can use its own model (see Settings).</> : <>Not configured: running on rules and templates (set <code>AI_BASE_URL</code> and <code>AI_MODEL</code>).</>}</p>
      <table><thead><tr><th>Role</th><th>Model</th><th>Calls</th><th>Failures</th><th>Cost</th></tr></thead><tbody>
        {route.map((r) => { const u = a.ai.byRole[r.role]; return <tr key={r.role}><td>{r.role}</td><td>{r.model ? <code>{r.model}</code> : <span className="mute">rules only</span>}</td><td>{u?.calls ?? 0}</td><td>{u?.failures ?? 0}</td><td>${(u?.costUsd ?? 0).toFixed(4)}</td></tr>; })}
      </tbody></table>
      <table><tbody>
        <tr><td>Calls since start</td><td>{a.ai.calls}</td><td>Failures</td><td>{a.ai.failures} ({pct(a.ai.failureRate)})</td></tr>
        <tr><td>Latency p50 / p95</td><td>{a.ai.p50ms} / {a.ai.p95ms} ms</td><td>Tokens in / out</td><td>{a.ai.tokensIn} / {a.ai.tokensOut}</td></tr>
        <tr><td>Estimated cost</td><td>${a.ai.costUsd.toFixed(4)}</td><td>Cost per inquiry</td><td>{a.costPerInquiryUsd === null ? "n/a" : `$${a.costPerInquiryUsd.toFixed(4)}`}</td></tr>
      </tbody></table>
      <h3>Division 7: Reliability and Security</h3>
      <p className="mute">Watches the system, not the business: health, security, data integrity, the last test and build run, and model cost. Runs every 10 minutes while the app runs. A new warning gets a diagnosis from the thinker model (rules without a model) and, where one fits, a repair from a fixed list as a proposal on Today and a card in Bot Operasi. A repair runs only after you approve it; about a minute later the check says whether it worked. Code, secrets, deployments, data restores and the audit log are never repaired automatically.</p>
      <p>{rel?.lastRun ? <>Last check {rel.lastRun.slice(0, 16).replace("T", " ")} UTC: <b>{sm.critical} critical</b>, {sm.warn} warning(s), {sm.info} note(s), {sm.ok} ok. </> : <>Not run yet. </>}<ActionButton url="/api/ops/reliability" label="Run checks now" alt /></p>
      {rel?.findings?.length ? <table><thead><tr><th>Unit</th><th>Level</th><th>Finding</th><th>Suggested</th></tr></thead><tbody>
        {rel.findings.map((f) => <tr key={f.key}><td className="mute">{f.unit} {UNITS[f.unit]}</td><td className={f.level === "critical" ? "bad" : f.level === "warn" ? "warn" : f.level === "ok" ? "ok" : "mute"}>{f.level}</td><td><b>{f.title}</b><br /><span className="mute">{f.detail}</span></td><td className="mute">{f.suggest ?? ""}</td></tr>)}
      </tbody></table> : null}
      <h3>Autonomy promotion gates</h3>
      <p className="mute">When could an action class move from "you approve" to "you handle exceptions"? Only with evidence, and never for commitments that move money or contracts. This is an indicator; nothing changes by itself.</p>
      <table><thead><tr><th>Action</th><th>Decided</th><th>Approved</th><th>Gate</th></tr></thead><tbody>
        {a.promotion.map((p) => <tr key={p.type}><td>{p.type}</td><td>{p.decided}</td><td>{(p.approvalRate * 100).toFixed(0)}%</td><td className={p.eligible ? "ok" : "mute"}>{p.eligible ? "eligible to discuss L3" : p.reasons.join("; ")}</td></tr>)}
        {!a.promotion.length && <tr><td className="mute" colSpan={4}>No decided proposals yet.</td></tr>}
      </tbody></table>
      <h3>What agents may do</h3>
      <table><thead><tr><th>Tier</th><th>Rule</th><th>Actions</th></tr></thead><tbody>
        <tr><td><b>Auto</b></td><td className="mute">no side effects: runs, always logged</td><td>{TIERS.auto.join(", ")}</td></tr>
        <tr><td><b>Needs your approval</b></td><td className="mute">every commitment becomes a proposal</td><td>{TIERS.approval.join(", ")}</td></tr>
        <tr><td><b>Blocked</b></td><td className="mute">an agent can never do these</td><td>{TIERS.hard_block.join(", ")}</td></tr>
      </tbody></table>
    </div>
  );
}
