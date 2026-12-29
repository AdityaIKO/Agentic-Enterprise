import Link from "next/link";
import { load } from "@/lib/store";
import { allBuyers } from "@/lib/agents/customer";
import { ActionButton } from "@/components/Actions";
import { AddChat, Bottom, Fresh, Reply, Sort } from "@/components/Chats";
import { ContactToggle, PhoneCell } from "@/components/Contacts";
import { Empty, Head, Sec } from "@/components/ui";
import { ago, dayOf, when } from "@/lib/format";
import { heldChats } from "@/lib/leads/chats";
import { statusLine, turn } from "@/lib/leads/conversation";
import { lastBuyerAt } from "@/lib/leads/wa-flow";
import { canSend, windowLeftH } from "@/lib/whatsapp";
import { ycloudKey } from "@/lib/ycloud";

export const metadata = { title: "WhatsApp" };
export const dynamic = "force-dynamic";

const LOOK: Record<string, string> = { "very high": "fire", high: "ok", medium: "medium" };
export default async function Chats({ searchParams }: { searchParams: Promise<{ b?: string; show?: string }> }) {
  const q = await searchParams, s = load(), all = allBuyers(s).filter((b) => b.thread?.length).sort((a, b) => b.thread!.at(-1)!.t.localeCompare(a.thread!.at(-1)!.t)), mine = all.filter((b) => turn(b) === "you" && !b.doNotContact), held = heldChats(), show = q.show === "sort" ? "sort" : q.show === "mine" ? "mine" : "";
  const list = show === "mine" ? mine : all, b = all.find((x) => x.id === q.b), on = !!ycloudKey() || !!process.env.WHATSAPP_APP_SECRET, can = canSend(), name = (x: (typeof all)[number]) => x.alias || x.name;
  const likely = held.filter((h) => h.likely).length, pick = (x: string) => `/chats${x ? `?show=${x}` : ""}`;
  return (
    <div><Fresh />
      <Head title="WhatsApp" how={<><p>Every conversation with a buyer, both ways: what they wrote, and what you sent from your phone or from here. From it KCMAS knows whose turn it is, how serious the buyer is, and prepares inquiries, quotes and follow-ups.</p><p>Your business number also gets suppliers, forwarders and family. New Indonesian numbers, chats you started and older chats wait under &ldquo;To sort&rdquo;. When you say &ldquo;Not a buyer&rdquo;, the messages are deleted here and new ones are not kept. In WhatsApp nothing changes.</p><p>Numbers are stored encrypted. Voice notes and pictures stay in WhatsApp; here you see that there was one.</p></>}>All buyer chats in one place, with a reply ready in their language.</Head>
      <div className={`pre${b ? " has" : ""}`}>{on ? <p className="mute"><span className="tag ok">connected</span>{s.wa?.lastIn ? `Last message ${ago(s.wa.lastIn)}.` : "Waiting for the first message."}{!!s.wa?.historyAt && Date.now() - Date.parse(s.wa.historyAt) < 600000 && " Older chats are still coming in."}</p>
        : <div className="card"><b>New messages do not come in by themselves yet.</b><p className="mute" style={{ margin: "6px 0 0" }}>WhatsApp allows this for a number on your phone only through a partner company. KCMAS is ready for YCloud, which has a free plan. Your app on the phone keeps working.</p>
          <details className="more"><summary>Connect it, about fifteen minutes, once</summary><ol><li>Make a free account at <a href="https://www.ycloud.com" target="_blank" rel="noreferrer noopener">ycloud.com</a>. Do not connect the number yet.</li><li>There, open Developers, API Keys, press Add API Key and copy it.</li><li>On the Mac, run <code>npm run whatsapp:setup</code>, paste the key, then <code>npm run autostart -- restart</code>.</li><li>Back at YCloud: Create channels, &ldquo;WhatsApp Business App Coexistence&rdquo;, the way with the QR code. Scan the code with the WhatsApp Business app and allow your chat history to be shared.</li></ol><p className="mute small" style={{ margin: 0 }}>YCloud then sees these messages too, like every company that connects WhatsApp for others. Open the app on your phone at least every 13 days, or WhatsApp ends the connection.</p></details></div>}
      <AddChat open={!on && !all.length} />
      {(all.length > 0 || held.length > 0) && <nav className="chips" aria-label="Which chats" style={{ margin: "16px 0" }}>{([["", "All", all.length], ["mine", "Your turn", mine.length], ["sort", "To sort", held.length]] as const).map(([k, t, n]) => <Link key={k} className="chip" aria-current={show === k ? "page" : undefined} href={pick(k)}>{t} <i>{n}</i></Link>)}</nav>}</div>

      {show === "sort" ? <>
        <p className="mute">{held.length ? `Is this a buyer? ${likely ? `The first ${likely === 1 ? "one looks" : `${likely} look`} like it.` : ""}` : "Nothing to sort."}</p>
        <ul className="todo card" style={{ padding: "4px 16px" }} hidden={!held.length}>{held.slice(0, 60).map((h) => <li key={h.hash}><div className="row" style={{ justifyContent: "space-between", padding: "4px 0" }}><div style={{ flex: "1 1 260px", minWidth: 0 }}><b>{h.name || h.masked}</b> <span className="mute">{h.name ? `${h.masked}, ` : ""}{h.n} {h.n === 1 ? "message" : "messages"}, {dayOf(h.last)}</span><div className="mute clip" dir="auto">{h.text}</div></div><Sort hash={h.hash} /></div></li>)}</ul>{held.length > 60 && <p className="mute">And {held.length - 60} more, shown when these are sorted.</p>}
      </> : all.length > 0 && <div className={`chats${b ? " one" : ""}`}>
        <ul className="chat-list" aria-label="Chats">{list.map((x) => { const m = x.thread!.at(-1)!; return <li key={x.id}><Link href={`/chats?${show ? `show=${show}&` : ""}b=${encodeURIComponent(x.id)}`} aria-current={x.id === b?.id ? "page" : undefined} scroll={false}><span><b>{name(x)}</b><time>{ago(m.t)}</time></span><span className="mute clip" dir="auto">{m.from === "owner" ? "You: " : ""}{(m.en ?? m.text).slice(0, 90)}</span>{turn(x) === "you" && !x.doNotContact && <i className="dot high" title="Your turn" />}</Link></li>; })}{!list.length && <li className="mute" style={{ padding: 16 }}>Nobody waits for you.</li>}</ul>
        {b ? <section className="chat" aria-label={`Chat with ${name(b)}`}>
          <header><Link className="btn sm alt back" href={pick(show)}>Back</Link><div><b>{name(b)}</b> <span className={`tag ${LOOK[b.interest?.level ?? ""] ?? ""}`}>{b.interest?.level ?? "no"} interest</span><div className="mute small">{[b.code, b.country].filter(Boolean).join(", ")} <PhoneCell id={b.id} masked={b.phone?.masked} /></div></div><span className="row"><Link className="btn sm alt" href={`/customers/${b.id}`}>Profile</Link></span></header>
          <p className="mute small" style={{ margin: 0, padding: "8px 16px 0" }}>{statusLine(b)}{b.doNotContact ? ". Asked not to be contacted." : ""}</p>
          <div className="talk">{b.thread!.map((x, i) => { const d = dayOf(x.t), new_ = d !== (i ? dayOf(b.thread![i - 1].t) : ""); return <div key={i} style={{ display: "contents" }}>{new_ && <p className="day">{d}</p>}<div className={x.from === "buyer" ? "" : "me"} dir="auto">{x.text}{x.en && x.en !== x.text && <em>{x.en}</em>}<time>{when(x.t).split(", ")[1] ?? when(x.t)}</time></div></div>; })}<Bottom n={`${b.id}${b.thread!.length}`} /></div>
          <Reply key={b.id} id={b.id} can={can} left={windowLeftH(lastBuyerAt(b))} />
          <details className="more small" style={{ padding: "0 16px" }}><summary>More</summary><div className="row"><ContactToggle id={b.id} stopped={Boolean(b.doNotContact)} />{b.phone && !b.counts.orders && <ActionButton url="/api/chats" body={{ act: "drop", id: b.id }} label="Not a buyer" ask="Yes, delete this chat here" alt done="Left out from now on" />}</div></details>
        </section> : <section className="chat none"><Empty title="Choose a chat">{mine.length ? `${mine.length} ${mine.length === 1 ? "buyer waits" : "buyers wait"} for your answer.` : "Nobody waits for your answer."}</Empty></section>}
      </div>}
      {!all.length && !held.length && <><Sec title="Chats" /><Empty title="No chats yet">{on ? "The next message to your business number appears here." : "Put one in by hand above, or connect the number."}</Empty></>}
    </div>
  );
}
