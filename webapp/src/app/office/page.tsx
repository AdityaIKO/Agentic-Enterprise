import { load } from "@/lib/store";
import OfficeScene from "@/components/OfficeScene";
import { OfficeDemoBar } from "@/components/OfficeControls";
import { AGENTS } from "@/lib/office/layout";
import { officeView } from "@/lib/office/feed";

export const dynamic = "force-dynamic";

/** Read-only: this page only reads the store. It has no action that approves, rejects, sends or edits anything. */
export default function Office() {
  const snap = officeView(load());          // amounts are masked and proposal titles left out before anything leaves the server
  return (
    <div>
      <h2>Office</h2>
      <p className="lead">The {AGENTS.length} agents and the owner in one open office. What they do here is an animation of what the app has recorded (event log, proposals, audit log), not agents working in real time, and no real language model was tested behind it. The page is read-only: approve or reject on Today. Click a person for details; drag to turn, scroll to zoom.</p>
      <OfficeScene snap={snap} />
      <OfficeDemoBar />
    </div>
  );
}
