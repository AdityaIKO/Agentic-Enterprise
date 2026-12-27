import Link from "next/link";
import { notFound } from "next/navigation";
import { load } from "@/lib/store";
import { priceFor, quoteText } from "@/lib/sales/steps";
import { CATEGORY_LABEL } from "@/lib/agents/rfq";
import { ActionButton, ProposalCard, NegotiationBox } from "@/components/Actions";
import { dayOf, usd } from "@/lib/format";
import { ClarifyBox } from "@/components/Clarify";
import { Table } from "@/components/Table";
import { Bar, Head, Sec } from "@/components/ui";
import { WatchBox } from "@/components/Watch";

export const dynamic = "force-dynamic";
export const generateMetadata = async ({ params }: { params: Promise<{ id: string }> }) => ({ title: `Inquiry ${(await params).id}` });

export default async function Inquiry({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params, s = load(), inq = s.inquiries.find((i) => i.id === id);
  if (!inq) notFound();
  const p = inq.parsed, x = priceFor(s, inq), prod = x?.product ?? s.products.find((y) => y.id === p.productId), q = x?.q ?? null, withInner = !!x?.withInner;
  const grades = p.category ? s.products.filter((y) => y.category === p.category) : [], reply = x ? quoteText(inq, x) : "";
  const props = s.proposals.filter((y) => y.status === "pending" && ((y.action.data as any)?.inquiryId === id)), no = (t: string) => <span className="warn">{t}</span>;
  return (
    <div>
      <Head title={p.buyerName ?? "Inquiry"}>{inq.id}, {dayOf(inq.createdAt)}. <span className="tag">{inq.status}</span></Head>
      {props.map((y) => <ProposalCard key={y.id} p={y} />)}
      {inq.status !== "won" && <WatchBox s={s} country={p.country} category={p.category} />}
      {inq.clarify?.needed && <div className="card pending"><h3 style={{ marginTop: 0 }}>First ask the buyer: {inq.clarify.missing.join(", ")}</h3><p className="mute">There is no quote until this is known.</p>
        {inq.clarify.questions.length > 0 && <pre dir="auto">{inq.clarify.questions.join("\n")}</pre>}{inq.clarify.questionsEn.length > 0 && <p className="mute">{inq.clarify.questions.length ? "In English: " : ""}{inq.clarify.questionsEn.join(" ")}</p>}
        <ClarifyBox id={inq.id} missing={inq.clarify.missing} /></div>}
      <div className="split">
        <div>
          <Sec title="What the buyer wants" />
          <div className="card"><dl className="kv">
            <div><dt>Product</dt><dd>{p.category ? CATEGORY_LABEL[p.category] : no("missing")}</dd></div><div><dt>Grade</dt><dd>{p.productId ? prod?.name : <>{no("not said")}{prod ? <span className="mute"> priced as {prod.name}</span> : null}</>}</dd></div>
            <div><dt>Quantity</dt><dd>{p.qtyT !== null ? `${p.qtyT} t, ${p.container}` : no("missing")}</dd></div><div><dt>Terms</dt><dd>{p.incoterm ?? no("not said, FOB assumed")}</dd></div><div><dt>To</dt><dd>{p.destination ?? p.country ?? no("missing")}{p.country && p.destination ? `, ${p.country}` : ""}</dd></div>
            <div><dt>Target price</dt><dd>{p.targetPriceUsdT ? `USD ${p.targetPriceUsdT} a ton` : "not said"}</dd></div><div><dt>Ship by</dt><dd>{p.deadline ? dayOf(p.deadline) : no("not said")}</dd></div><div><dt>Packing</dt><dd>{p.packaging ?? "not said"}</dd></div></dl>
            {p.warnings.map((w, i) => <p key={i} className="warn" style={{ margin: "14px 0 0" }}>{w}</p>)}{p.missing.length > 0 && !inq.clarify?.needed && <p className="warn" style={{ margin: "14px 0 0" }}>Still to ask: {p.missing.join(", ")}.</p>}</div>
          {!p.productId && grades.length > 0 && <Table sort={false}><table><thead><tr><th>Grades you can offer</th><th>Spec</th><th className="num">List, USD a ton</th></tr></thead><tbody>{grades.map((g) => <tr key={g.id}><td>{g.name}</td><td>{g.spec}</td><td className="num">{g.listPriceUsdT}</td></tr>)}</tbody></table></Table>}
        </div>
        <div><Sec title="The message" /><pre dir="auto" style={{ marginTop: 0 }}>{inq.raw}</pre>{inq.read?.english && <p className="mute">In English{inq.read.lang ? ` (from ${inq.read.lang})` : ""}: {inq.read.english}</p>}
          {inq.ai && (inq.ai.flags.length > 0 || inq.ai.conflicts.length > 0 || inq.ai.usedModel) && <details className="more"><summary>How it was read</summary><ul className="tight">{inq.ai.usedModel && <li>The model filled in: {inq.ai.filledByModel.join(", ") || "nothing, the rules had read everything"}.</li>}{inq.ai.conflicts.map((c, i) => <li key={i} className="warn">{c}</li>)}{inq.ai.flags.map((f, i) => <li key={i} className="warn">{f}</li>)}<li className="mute">Trust in this source: {inq.ai.trust}</li></ul></details>}</div>
      </div>
      {q && prod && x && <>
        <Sec title="The price" />
        <div className="card">
          <dl className="kv"><div><dt>Offer, FOB</dt><dd style={{ fontSize: 24 }}>USD {x.price} <span className="mute" style={{ fontSize: 15 }}>a ton</span></dd></div><div><dt>You earn on {p.qtyT} t</dt><dd style={{ fontSize: 24 }}>{usd((x.price - q.supplierPriceUsdT) * p.qtyT!)}</dd></div><div><dt>You pay</dt><dd>USD {q.supplierPriceUsdT} a ton</dd></div><div><dt>Your floor</dt><dd>USD {q.floorFobUsdT} <span className="mute">{q.floorMarkupPct}% markup</span></dd></div><div><dt>List price{withInner ? " with inner boxes" : ""}</dt><dd>USD {q.listFobUsdT} <span className="mute">{q.markupPct}% markup</span></dd></div>{q.targetMarkupPct !== null && <div><dt>At the buyer&apos;s {p.targetPriceUsdT}</dt><dd>{q.targetMarkupPct}% markup</dd></div>}</dl>
          <div style={{ margin: "18px 0 4px" }}><Bar part={(x.price - q.supplierPriceUsdT) / Math.max(1, q.listFobUsdT - q.supplierPriceUsdT)} tone="ok" label="Share of the list margin you keep" /></div><p className="mute small">Share of your full margin that is left at this price.</p>
          {q.verdictText && <p><span className={"tag " + (q.verdict === "accept" ? "ok" : q.verdict === "decline" ? "high" : "medium")}>{q.verdict}</span><b>{q.verdictText}</b></p>}{q.notes.map((n, i) => <p key={i} className="mute">{n}</p>)}
          <div className="row"><ActionButton url={`/api/inquiries/${id}/quote`} label={`Prepare the quote at USD ${x.price}`} kind="go" done="The quote is on Today for your approval" /><ActionButton url={`/api/inquiries/${id}/order`} body={{ productId: prod.id, priceUsdT: x.price }} label="Buyer agreed: make the order" alt done="The order is on Today for your approval" /></div>
          <details className="more"><summary>Read the reply</summary><pre dir="auto">{reply}</pre><p className="mute">It is written in the buyer&apos;s language when a model is connected, with exactly these numbers, and shown to you with its English meaning.</p></details>
        </div>
        <Sec title="If the buyer wants less" /><NegotiationBox productId={prod.id} listFob={q.listFobUsdT} floor={q.floorFobUsdT} withInner={withInner} />
      </>}
      <p><Link href="/inquiries">All inquiries</Link></p>
    </div>
  );
}
