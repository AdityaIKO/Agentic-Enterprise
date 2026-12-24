import { load } from "@/lib/store";
import OfficeScene from "@/components/OfficeScene";
import { OfficeDemoBar } from "@/components/OfficeControls";
import { AGENTS } from "@/lib/office/layout";
import { officeView } from "@/lib/office/feed";
import { Head } from "@/components/ui";

export const metadata = { title: "Office" };

export const dynamic = "force-dynamic";

/** Read-only: this page only reads the store. It has no action that approves, rejects, sends or edits anything. */
export default function Office() {
  const snap = officeView(load());          // amounts are masked and proposal titles left out before anything leaves the server
  return (
    <div>
      <Head title="Office" how={<><p>This is an animation of what the app records: the event log, the decisions and the audit log, as they are written. It does not show agents thinking, and nothing from outside appears unless it reaches the app, for example through WhatsApp.</p><p>You can ask an agent for something from its card. Approving, rejecting and sending stay on Today.</p></>}>The {AGENTS.length} agents and you, live. Click a person for details, drag to turn, scroll to zoom.</Head>
      <OfficeScene snap={snap} />
      <OfficeDemoBar />
    </div>
  );
}
