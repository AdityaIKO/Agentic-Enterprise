import Link from "next/link";
import { load } from "@/lib/store";
import { followUpCandidates, QUIET, GAP, SNOOZE, MAX_TOUCHES } from "@/lib/agents/followup";
import { FollowUpButton } from "@/components/Forms2";
import { Empty, Head, Sec } from "@/components/ui";
import { Icon } from "@/components/Icon";
import { awaitingOwner, dealOf, STAGE_LABEL, statusLine } from "@/lib/leads/conversation";

export const metadata = { title: "Follow-ups" };
export const dynamic = "force-dynamic";

export default function FollowUps() {
  const s = load(), list = followUpCandidates(s), waiting = awaitingOwner(s);
  return (
    <div>
      <Head title="Follow-ups" actions={list.length ? <FollowUpButton count={list.length} /> : undefined} how={<><p>A nudge comes {QUIET.quote} days after a quote, another try after {QUIET.reengage} days, and one last message after {QUIET.winback} days. Hot, warm and cold buyers get at most {MAX_TOUCHES.hot}, {MAX_TOUCHES.warm} and {MAX_TOUCHES.cold} messages, {GAP} days apart. A draft you reject pauses the buyer for {SNOOZE} days. Drafts hold no prices and no promises.</p><p>When both sides of the conversation are logged (in the Leads bot or on the buyer&apos;s page), that decides: nobody is nudged while it is your turn, a buyer who asked you to wait is left alone until then, and a buyer who asked to stop is never contacted.</p></>}>Buyers who went quiet, with a message ready for each. You approve every one.</Head>
      <Sec title="Waiting for your answer" />
      {waiting.length ? <ul className="todo card" style={{ padding: "6px 16px" }}>{waiting.map((w) => <li key={w.buyer.id}><Link className="line" href={`/customers/${w.buyer.id}`}><i className={`dot ${w.hours > 24 ? "high" : "medium"}`} /><span>{w.buyer.name}<small>{STAGE_LABEL[dealOf(w.buyer).stage]}, {statusLine(w.buyer)}</small></span><b>{w.hours < 48 ? `${w.hours} h` : `${Math.round(w.hours / 24)} days`}</b><Icon name="arrow" size={18} /></Link></li>)}</ul> : <p className="mute">No buyer is waiting for you.</p>}
      <Sec title={`Went quiet${list.length ? ` (${list.length})` : ""}`} />
      {list.length ? list.map((c) => <article className="card" key={c.buyer.id}><div className="row" style={{ marginTop: 0 }}><Link href={`/customers/${c.buyer.id}`}><b>{c.buyer.name}</b></Link><span className="tag">{c.kind.replace("_", " ")}</span><span className={`tag ${c.buyer.intent.level === "hot" ? "fire" : c.buyer.intent.level === "warm" ? "medium" : ""}`}>{c.buyer.intent.level}</span><span className="mute">{c.why}</span></div><pre dir="auto">{c.draft}</pre></article>) : <Empty title="Everybody has been answered">Nobody needs a follow-up right now.</Empty>}
    </div>
  );
}
