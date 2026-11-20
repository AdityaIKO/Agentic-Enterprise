import Link from "next/link";
import { load } from "@/lib/store";
import { followUpCandidates, QUIET, GAP, SNOOZE, MAX_TOUCHES } from "@/lib/agents/followup";
import { FollowUpButton } from "@/components/Forms2";
import { awaitingOwner, dealOf, STAGE_LABEL, statusLine } from "@/lib/leads/conversation";

export const dynamic = "force-dynamic";

export default function FollowUps() {
  const s = load(); const list = followUpCandidates(s); const waiting = awaitingOwner(s);
  return (
    <div>
      <h2>Follow-ups</h2>
      <p className="lead">The Follow-up agent finds buyers who went quiet and drafts a short message for each. Drafts appear on Today as proposals; nothing is sent until you approve, and you send it yourself or through a channel you connect.</p>
      <p className="mute">Rules: quote nudge after {QUIET.quote} days, re-engage after {QUIET.reengage} days, one win-back after {QUIET.winback} days. At most {MAX_TOUCHES.hot}/{MAX_TOUCHES.warm}/{MAX_TOUCHES.cold} touches for hot/warm/cold buyers, {GAP} days apart; a rejected draft pauses the buyer for {SNOOZE} days. No prices or promises in drafts.</p>
      <p className="mute">When you log the conversation both ways (buyer messages and what you sent, in the Leads bot or on a buyer's page), it decides instead: no nudge while it is your turn; after you wrote, a nudge after {QUIET.quote} days once a price is on the table ({QUIET.answer} days while the buyer is still asking); a paused buyer is checked on when the pause ends; a buyer who asks to stop is never contacted.</p>
      <h3>Waiting for your answer</h3>
      <table><thead><tr><th>Buyer</th><th>Waiting</th><th>Stage</th><th>Now</th></tr></thead><tbody>
        {waiting.map((w) => <tr key={w.buyer.id}><td><Link href={`/customers/${w.buyer.id}`}>{w.buyer.code} {w.buyer.name}</Link></td><td>{w.hours < 48 ? `${w.hours} h` : `${Math.round(w.hours / 24)} days`}</td><td>{STAGE_LABEL[dealOf(w.buyer).stage]}</td><td className="mute">{statusLine(w.buyer)}</td></tr>)}
        {!waiting.length && <tr><td className="mute" colSpan={4}>No buyer is waiting for your answer.</td></tr>}
      </tbody></table>
      <h3>Due for a follow-up</h3>
      <FollowUpButton count={list.length} />
      <table><thead><tr><th>Buyer</th><th>Type</th><th>Why</th><th>Intent</th><th>Draft</th></tr></thead><tbody>
        {list.map((c) => <tr key={c.buyer.id}><td><Link href={`/customers/${c.buyer.id}`}>{c.buyer.name}</Link></td><td>{c.kind.replace("_", " ")}</td><td className="mute">{c.why}</td><td>{c.buyer.intent.level} {c.buyer.intent.score}</td><td style={{ whiteSpace: "pre-wrap" }}>{c.draft}</td></tr>)}
        {!list.length && <tr><td className="mute" colSpan={5}>No one needs a follow-up right now.</td></tr>}
      </tbody></table>
    </div>
  );
}
