import { load } from "@/lib/store";
import { budgetPlan } from "@/lib/agents/marketing";
import { ContentForm, ProposalCard } from "@/components/Actions";
import { usd } from "@/lib/format";
import { marginTable } from "@/lib/agents/quote";
import { campaignResults, weekly, audienceCells, adBudget } from "@/lib/agents/ads";
import { AdImport, CountriesEditor } from "@/components/Ads";

export const dynamic = "force-dynamic";

export default function Marketing() {
  const s = load();
  const plan = budgetPlan(s.channels, 500);
  const mt = marginTable(s.products).sort((a, b) => b.marginPerContainer - a.marginPerContainer);
  const props = s.proposals.filter((p) => p.status === "pending" && p.agent === "Marketing agent");
  const camps = campaignResults(s), wk = weekly(s), cells = audienceCells(s), weeklyIdr = 500000, ab = camps.length ? adBudget(s, weeklyIdr) : null;
  const idr = (v: number | null) => (v === null ? "n/a" : `IDR ${Math.round(v).toLocaleString("en-US")}`);
  const weeks = [...new Set(wk.map((w) => w.week))], names = camps.map((c) => c.campaign), last = s.ads?.imports.at(-1);
  return (
    <div>
      <h2>Marketing agent</h2>
      <p className="lead">Two jobs: (1) tell you where next week's ad budget is most likely to bring qualified RFQs, and (2) draft ad and outreach text that only uses claims you have verified. It does not buy ads or send messages: you paste the approved text into the platform (or connect an integration later).</p>
      <h3>Ad results and buyer quality</h3>
      <p className="mute">Import the CSV you export from Ads Manager (Meta) or Google Ads. Ads Manager counts conversations; the Lead registry knows which of those buyers became real leads, so each campaign shows its cost per lead at each stage. A lead is credited to a campaign when the buyer's country is one the campaign targets and the first message came while it ran: approximate, because the ad platforms do not say which buyer clicked which ad. Correct the countries if the guess from the campaign name is wrong.</p>
      <AdImport />
      {last && <p className="mute">Last import: {last.file}, {last.rows} rows, {last.from} to {last.to} ({last.t.slice(0, 10)}).</p>}
      {camps.length > 0 && <>
        <table>
          <thead><tr><th>Campaign</th><th>Dates</th><th className="num">Spent</th><th className="num">Conversations</th><th className="num">Cost per conversation</th><th className="num">Leads in registry</th><th className="num">Engaged</th><th className="num">Specs known</th><th className="num">Quoted</th><th className="num">Cost per qualified lead</th><th>Countries it targets</th></tr></thead>
          <tbody>{camps.map((c) => <tr key={c.source + c.campaign}>
            <td>{c.campaign}<br /><span className="mute">{c.source === "meta" ? "Meta" : "Google Ads"}</span></td><td>{c.from} to {c.to}</td>
            <td className="num">{idr(c.spend)}</td><td className="num">{c.results}</td><td className="num">{idr(c.costPerResult)}</td>
            <td className="num">{c.leads}</td><td className="num">{c.engaged}</td><td className="num">{c.specsKnown}</td><td className="num">{c.quoted}</td><td className="num">{idr(c.costPerQualified)}</td>
            <td><CountriesEditor campaign={c.campaign} countries={c.countries} /></td></tr>)}</tbody>
        </table>
        <p className="mute">Qualified lead = reached "specs known" or further in the Lead registry. Leads logged in the Leads bot are the only ones the registry knows; a campaign with conversations but no leads here usually means its buyers have not been logged yet.</p>
        {ab && <>
          <h4>Suggested split of IDR {weeklyIdr.toLocaleString("en-US")} a week, by {ab.basis}</h4>
          <table><thead><tr><th>Campaign</th><th className="num">Chance it is best</th><th className="num">Share</th><th className="num">Amount</th></tr></thead>
            <tbody>{ab.rows.map((r) => <tr key={r.channel}><td>{r.channel}</td><td className="num">{r.probBestPct}%</td><td className="num">{r.suggestedPct}%</td><td className="num">{idr(r.suggestedUsd)}</td></tr>)}</tbody></table>
          <p className="mute">{ab.basis === "conversations" ? "Ranked on conversations because fewer than 5 attributed leads have reached specs known yet. Conversations are not buyers: log your leads in the Leads bot and the split switches to qualified leads by itself." : "Ranked on leads that reached specs known or further."} Thompson sampling, every campaign keeps at least 5% so the estimate keeps learning. A suggestion: you change budgets in Ads Manager yourself.</p>
        </>}
        <h4>Week by week</h4>
        <table><thead><tr><th>Week of</th>{names.map((n) => <th key={n} className="num">{n.replace(/^KrakaCoal\s*[-–]\s*/, "")}</th>)}</tr></thead>
          <tbody>{weeks.map((w) => <tr key={w}><td>{w}</td>{names.map((n) => { const e = wk.find((x) => x.week === w && x.campaign === n); return <td key={n} className="num">{e ? `${Math.round(e.spend / 1000)}k / ${e.results}` : ""}</td>; })}</tr>)}</tbody></table>
        <p className="mute">Each cell: spend in thousand IDR / conversations.</p>
        {cells.length > 0 && <>
          <h4>Age and gender (cells with at least 3% of spend)</h4>
          <table><thead><tr><th>Age</th><th>Gender</th><th className="num">Spent</th><th className="num">Conversations</th><th className="num">Cost per conversation</th></tr></thead>
            <tbody>{cells.map((c) => <tr key={c.age + c.gender}><td>{c.age}</td><td>{c.gender}</td><td className="num">{idr(c.spend)}</td><td className="num">{c.results}</td><td className="num">{idr(c.costPerResult)}</td></tr>)}</tbody></table>
        </>}
      </>}

      <h3>Other channels: where to put next week's USD 500 (sample figures until you enter yours)</h3>
      <table>
        <thead><tr><th>Channel</th><th className="num">Spent so far</th><th className="num">Qualified RFQs</th><th className="num">Cost per RFQ</th><th className="num">Chance it is best</th><th className="num">Suggested budget</th></tr></thead>
        <tbody>{plan.map((r) => <tr key={r.channel}><td>{r.channel}</td><td className="num">{usd(r.spendUsd)}</td><td className="num">{r.rfqs}</td><td className="num">{r.costPerRfq ? usd(r.costPerRfq) : "-"}</td><td className="num">{r.probBestPct}%</td><td className="num"><b>{usd(r.suggestedUsd)}</b> ({r.suggestedPct}%)</td></tr>)}</tbody>
      </table>
      <p className="mute">Method: Thompson sampling. Channels with few results still get a share (at least 5%) so the estimate keeps improving. Enter your real spend and RFQ counts in <code>data/store.json</code> (channels).</p>
      <h3>Which product to push (margin per 40ft container)</h3>
      <table><thead><tr><th>Product</th><th className="num">Markup</th><th className="num">Margin per 40ft</th></tr></thead><tbody>{mt.map((r) => <tr key={r.product.id}><td>{r.product.name}</td><td className="num">{r.markupPct}%</td><td className="num">{usd(r.marginPerContainer)}</td></tr>)}</tbody></table>
      <h3>Draft content (guardrail: verified claims only)</h3>
      <p className="mute">Verified claims used: {s.settings.verifiedClaims.join("; ")}. Anything else (certifications, capacity figures, guarantees, price superlatives) is flagged for your review.</p>
      <ContentForm />
      {props.map((p) => <ProposalCard key={p.id} p={p} />)}
    </div>
  );
}
