import { notFound } from "next/navigation";
import { load } from "@/lib/store";
import { priceFor, quoteText } from "@/lib/sales/steps";
import { CATEGORY_LABEL } from "@/lib/agents/rfq";
import { ActionButton, ProposalCard, NegotiationBox } from "@/components/Actions";
import { usd } from "@/lib/format";
import { ClarifyBox } from "@/components/Clarify";

export const dynamic = "force-dynamic";

export default async function Inquiry({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const s = load();
  const inq = s.inquiries.find((i) => i.id === id);
  if (!inq) notFound();
  const p = inq.parsed;
  const x = priceFor(s, inq), prod = x?.product ?? s.products.find((y) => y.id === p.productId), q = x?.q ?? null, withInner = !!x?.withInner;
  const grades = p.category ? s.products.filter((y) => y.category === p.category) : [];
  const reply = x ? quoteText(inq, x) : "";
  const props = s.proposals.filter((x) => x.status === "pending" && ((x.action.data as any)?.inquiryId === id));
  return (
    <div>
      <h2>Inquiry {inq.id}</h2>
      <p className="lead">Status: <b>{inq.status}</b></p>
      <h3>Buyer message</h3>
      <pre>{inq.raw}</pre>
      {inq.read?.english && <p className="mute">In English{inq.read.lang ? ` (from ${inq.read.lang}, read by the model)` : ""}: {inq.read.english}</p>}
      {inq.clarify?.needed && (
        <div className="card"><b>Needs clarification</b> <span className="mute">(missing: {inq.clarify.missing.join(", ")}). No quote until this is filled in.</span>
          {inq.clarify.questions.length > 0 && <><p style={{ margin: "6px 0 2px" }}>Ask the buyer{inq.clarify.lang ? ` (${inq.clarify.lang})` : ""}:</p><pre>{inq.clarify.questions.join("\n")}</pre></>}
          {inq.clarify.questionsEn.length > 0 && <p className="mute" style={{ margin: "2px 0" }}>{inq.clarify.questions.length ? "Meaning: " : "Ask the buyer: "}{inq.clarify.questionsEn.join(" ")}</p>}
          <ClarifyBox id={inq.id} missing={inq.clarify.missing} />
        </div>
      )}
      {inq.ai && (inq.ai.flags.length > 0 || inq.ai.conflicts.length > 0 || inq.ai.usedModel) && (
        <div className="card"><b>AI reading</b> <span className="mute">(source trust {inq.ai.trust}{inq.ai.trusted ? ", trusted" : ", not yet trusted"})</span>
          <ul className="tight">{inq.ai.usedModel && <li className="ok">A language model filled: {inq.ai.filledByModel.join(", ") || "nothing (rules already read everything)"}.</li>}{inq.ai.conflicts.map((c, i) => <li key={i} className="warn">{c}</li>)}{inq.ai.flags.map((f, i) => <li key={i} className="warn">{f}</li>)}</ul></div>
      )}

      <h3>What the RFQ agent understood</h3>
      <table><tbody>
        <tr><th>Product</th><td>{p.category ? CATEGORY_LABEL[p.category] : <span className="bad">missing</span>}</td><th>Grade</th><td>{p.productId ? prod?.name : <span className="bad">not stated{prod ? ` (pricing with ${prod.name})` : ""}</span>}</td></tr>
        <tr><th>Quantity</th><td>{p.qtyT !== null ? `${p.qtyT} t (${p.container})` : <span className="bad">missing</span>}</td><th>Incoterm</th><td>{p.incoterm ?? <span className="bad">missing (assuming FOB)</span>}</td></tr>
        <tr><th>Destination</th><td>{p.destination ?? p.country ?? <span className="bad">missing</span>}{p.country && p.destination ? `, ${p.country}` : ""}</td><th>Target price</th><td>{p.targetPriceUsdT ? `USD ${p.targetPriceUsdT}/t` : "not stated"}</td></tr>
        <tr><th>Shipment deadline</th><td>{p.deadline ?? <span className="bad">missing</span>}</td><th>Packaging</th><td>{p.packaging ?? "not stated"}</td></tr>
        <tr><th>Buyer</th><td>{p.buyerName ?? "unknown"}</td><th></th><td></td></tr>
      </tbody></table>
      {p.warnings.map((w, i) => <p key={i} className="warn">Warning: {w}</p>)}
      {p.missing.length > 0 && <p className="bad">Ask the buyer for: {p.missing.join(", ")}.</p>}
      {!p.productId && grades.length > 0 && (
        <table><thead><tr><th>Grades you can offer</th><th>Spec</th><th className="num">List USD/t FOB</th></tr></thead><tbody>{grades.map((g) => <tr key={g.id}><td>{g.name}</td><td>{g.spec}</td><td className="num">{g.listPriceUsdT}</td></tr>)}</tbody></table>
      )}

      {q && prod && (
        <>
          <h3>Price check</h3>
          <table>
            <tbody>
              <tr><td>Your list price ({prod.name}{withInner ? ", with inner boxes" : ""}), FOB Central Java, freight not included</td><td className="num"><b>USD {q.listFobUsdT}/t</b></td></tr>
              <tr><td>Supplier price (stored)</td><td className="num">USD {q.supplierPriceUsdT}/t</td></tr>
              <tr><td>Your markup at list price</td><td className="num"><b>{q.markupPct}%</b> (USD {q.grossMarginPerT}/t)</td></tr>
              <tr><td>Negotiation floor (max discount {s.settings.maxDiscountPct}% or min markup {s.settings.minMarkupPct}%, whichever is higher)</td><td className="num">USD {q.floorFobUsdT}/t ({q.floorMarkupPct}% markup)</td></tr>
              <tr><th>Offer to buyer (FOB Central Java)</th><th className="num">USD {x!.price}/t</th></tr>
              <tr><td>Your margin at the offer price, on {p.qtyT} t</td><td className="num">{usd((x!.price - q.supplierPriceUsdT) * p.qtyT!)}</td></tr>
              {q.targetMarkupPct !== null && <tr><td>Buyer's target {p.targetPriceUsdT}: markup at that price</td><td className="num">{q.targetMarkupPct}%</td></tr>}
            </tbody>
          </table>
          {q.verdictText && <p><span className={"tag " + (q.verdict === "accept" ? "ok" : q.verdict === "decline" ? "high" : "medium")}>{q.verdict}</span><b>{q.verdictText}</b></p>}
          {q.notes.map((n, i) => <p key={i} className="mute">{n}</p>)}

          <h3>Negotiation agent (capped concessions)</h3>
          <NegotiationBox productId={prod.id} listFob={q.listFobUsdT} floor={q.floorFobUsdT} withInner={withInner} />

          <h3>Reply with this price</h3>
          <pre>{reply}</pre>
          <p className="mute">The proposal is written in the buyer&apos;s language when a model is connected, with exactly these figures, and shown to you with its English meaning.</p>
          <div className="row">
            <ActionButton url={`/api/inquiries/${id}/quote`} label={`Prepare the quote at USD ${x!.price}/t for your approval`} />
            <ActionButton url={`/api/inquiries/${id}/order`} body={{ productId: prod.id, priceUsdT: x!.price }} label="Buyer agreed: propose creating the order" />
          </div>
        </>
      )}
      {props.map((x) => <ProposalCard key={x.id} p={x} />)}
    </div>
  );
}
