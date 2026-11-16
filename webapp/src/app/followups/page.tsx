import Link from "next/link";
import { load } from "@/lib/store";
import { followUpCandidates, QUIET, GAP, SNOOZE, MAX_TOUCHES } from "@/lib/agents/followup";
import { FollowUpButton } from "@/components/Forms2";

export const dynamic = "force-dynamic";

export default function FollowUps() {
  const s = load(); const list = followUpCandidates(s);
  return (
    <div>
      <h2>Follow-ups</h2>
      <p className="lead">The Follow-up agent finds buyers who went quiet and drafts a short message for each. Drafts appear on Today as proposals; nothing is sent until you approve, and you send it yourself or through a channel you connect.</p>
      <p className="mute">Rules: quote nudge after {QUIET.quote} days, re-engage after {QUIET.reengage} days, one win-back after {QUIET.winback} days. At most {MAX_TOUCHES.hot}/{MAX_TOUCHES.warm}/{MAX_TOUCHES.cold} touches for hot/warm/cold buyers, {GAP} days apart; a rejected draft pauses the buyer for {SNOOZE} days. No prices or promises in drafts.</p>
      <FollowUpButton count={list.length} />
      <table><thead><tr><th>Buyer</th><th>Type</th><th>Why</th><th>Intent</th><th>Draft</th></tr></thead><tbody>
        {list.map((c) => <tr key={c.buyer.id}><td><Link href={`/customers/${c.buyer.id}`}>{c.buyer.name}</Link></td><td>{c.kind.replace("_", " ")}</td><td className="mute">{c.why}</td><td>{c.buyer.intent.level} {c.buyer.intent.score}</td><td style={{ whiteSpace: "pre-wrap" }}>{c.draft}</td></tr>)}
        {!list.length && <tr><td className="mute" colSpan={5}>No one needs a follow-up right now.</td></tr>}
      </tbody></table>
    </div>
  );
}
