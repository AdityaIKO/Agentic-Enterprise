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
      <p className="lead">The {AGENTS.length} agents and the owner in one open office. It is an animation of what the app records (event log, proposals, audit log), shown as it is recorded: the feed is live for events inside this app, and nothing from outside appears unless it reaches the app, for example through the WhatsApp webhook. It is not agents thinking in real time, and no real language model was tested behind it. You can ask an agent for something from its details card, but this page cannot approve, reject or send: that stays on Today. Click a person for details; drag to turn, scroll to zoom.</p>
      <OfficeScene snap={snap} />
      <OfficeDemoBar />
    </div>
  );
}
