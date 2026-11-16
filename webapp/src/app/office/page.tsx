import { load } from "@/lib/store";
import OfficeScene, { type OfficeSnapshot } from "@/components/OfficeScene";
import { AGENTS } from "@/lib/office/layout";
import { maskAmounts } from "@/lib/office/timeline";

export const dynamic = "force-dynamic";

/** Read-only: this page only reads the store. It has no action that approves, rejects, sends or edits anything. */
export default function Office() {
  const s = load();
  const snap: OfficeSnapshot = {
    today: s.today, eventsTotal: (s.events ?? []).length, auditTotal: s.audit.length,
    proposals: s.proposals.slice(0, 200).map((p) => ({ id: p.id, agent: p.agent, type: p.action.type, status: p.status, createdAt: p.createdAt, decidedAt: p.decidedAt })),
    events: (s.events ?? []).slice(-200).map((e) => { const d = e.data as Record<string, unknown>; return { id: e.id, t: e.t, type: e.type, source: e.source, handledBy: e.handledBy, notices: e.notices.map((n) => maskAmounts(n).slice(0, 140)), data: { proposalId: d.proposalId, decision: d.decision, actionType: d.actionType } }; }),
    audit: s.audit.slice(-300).map((a) => ({ t: a.t, actor: a.actor, event: a.event, detail: maskAmounts(a.detail).slice(0, 160) })),     // amounts are masked before they leave the server
  };
  return (
    <div>
      <h2>Office</h2>
      <p className="lead">The {AGENTS.length} agents and the owner in one open office. What they do here is an animation of what the app has recorded (event log, proposals, audit log), not agents working in real time, and no real language model was tested behind it. The page is read-only: approve or reject on Today. Click a person for details; drag to turn, scroll to zoom.</p>
      <OfficeScene snap={snap} />
    </div>
  );
}
