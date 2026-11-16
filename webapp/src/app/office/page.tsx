import { load } from "@/lib/store";
import OfficeScene, { type OfficeSnapshot } from "@/components/OfficeScene";
import { AGENTS } from "@/lib/office/layout";

export const dynamic = "force-dynamic";

/** Read-only: this page only reads the store. It has no action that approves, rejects, sends or edits anything. */
export default function Office() {
  const s = load();
  const snap: OfficeSnapshot = {
    today: s.today, decided: s.proposals.filter((p) => p.status !== "pending").length, eventsTotal: (s.events ?? []).length, auditTotal: s.audit.length,
    pending: s.proposals.filter((p) => p.status === "pending").map((p) => ({ id: p.id, agent: p.agent, type: p.action.type })),
    proposals: s.proposals.slice(0, 200).map((p) => ({ id: p.id, agent: p.agent })),
    events: (s.events ?? []).slice(-30).map((e) => { const d = e.data as Record<string, unknown>; return { id: e.id, t: e.t, type: e.type, source: e.source, handledBy: e.handledBy, notices: e.notices.map((n) => n.slice(0, 140)), data: { proposalId: d.proposalId, decision: d.decision, actionType: d.actionType } }; }),
  };
  return (
    <div>
      <h2>Office</h2>
      <p className="lead">The {AGENTS.length} agents and the owner in one open office. What they do here is an animation of what the app has recorded (event log, proposals, audit log), not agents working in real time, and no real language model was tested behind it. The page is read-only: approve or reject on Today.</p>
      <OfficeScene snap={snap} />
    </div>
  );
}
