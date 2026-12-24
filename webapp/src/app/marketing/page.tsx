import { load } from "@/lib/store";
import { budgetPlan } from "@/lib/agents/marketing";
import { ContentForm, ProposalCard } from "@/components/Actions";
import { usd } from "@/lib/format";
import { marginTable } from "@/lib/agents/quote";
import { campaignResults, weekly, audienceCells, adBudget } from "@/lib/agents/ads";
import { AdImport, ChannelEditor, CountriesEditor } from "@/components/Ads";
import { Table } from "@/components/Table";
import { Bar, Head, Sec } from "@/components/ui";
import { dayOf } from "@/lib/format";

export const metadata = { title: "Marketing" };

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
      <Head title="Marketing" how={<><p>Import the CSV from Ads Manager (Meta) or Google Ads. The ad platforms count conversations; the Lead registry knows which of those people became real buyers, so every campaign shows what a real lead costs.</p><p>A lead counts for a campaign when the buyer&apos;s country is one the campaign targets and the first message came while it ran. That is an estimate, because the platforms do not say who clicked which ad. Correct the countries when the guess from the campaign name is wrong.</p></>}>Where your advertising money brings real buyers, and where to put it next week.</Head>
      <AdImport />
      {last ? <p className="mute">Last import: {last.file}, {last.rows} rows, {dayOf(last.from)} to {dayOf(last.to)}.</p> : <p className="mute">No ad results yet. In Ads Manager choose Export, CSV, and drop the file here.</p>}
      {camps.length > 0 && <>
        <Sec title="Campaigns" /><Table><table>
          <thead><tr><th>Campaign</th><th>Dates</th><th className="num">Spent</th><th className="num">Conversations</th><th className="num">Cost per conversation</th><th className="num">Leads in registry</th><th className="num">Engaged</th><th className="num">Specs known</th><th className="num">Quoted</th><th className="num">Cost per qualified lead</th><th>Countries it targets</th></tr></thead>
          <tbody>{camps.map((c) => <tr key={c.source + c.campaign}>
            <td>{c.campaign}<br /><span className="mute">{c.source === "meta" ? "Meta" : "Google Ads"}</span></td><td>{c.from} to {c.to}</td>
            <td className="num">{idr(c.spend)}</td><td className="num">{c.results}</td><td className="num">{idr(c.costPerResult)}</td>
            <td className="num">{c.leads}</td><td className="num">{c.engaged}</td><td className="num">{c.specsKnown}</td><td className="num">{c.quoted}</td><td className="num">{idr(c.costPerQualified)}</td>
            <td><CountriesEditor campaign={c.campaign} countries={c.countries} /></td></tr>)}</tbody>
        </table></Table>
        <p className="mute">Qualified lead = reached "specs known" or further in the Lead registry. Leads logged in the Leads bot are the only ones the registry knows; a campaign with conversations but no leads here usually means its buyers have not been logged yet.</p>
        {ab && <>
          <h3>Suggested split of IDR {weeklyIdr.toLocaleString("en-US")} a week, by {ab.basis}</h3>
          <table><thead><tr><th>Campaign</th><th className="num">Chance it is best</th><th className="num">Share</th><th className="num">Amount</th></tr></thead>
            <tbody>{ab.rows.map((r) => <tr key={r.channel}><td>{r.channel}</td><td className="num">{r.probBestPct}%</td><td className="num">{r.suggestedPct}%</td><td className="num">{idr(r.suggestedUsd)}</td></tr>)}</tbody></table>
          <p className="mute">{ab.basis === "conversations" ? "Ranked on conversations because fewer than 5 attributed leads have reached specs known yet. Conversations are not buyers: log your leads in the Leads bot and the split switches to qualified leads by itself." : "Ranked on leads that reached specs known or further."} Thompson sampling, every campaign keeps at least 5% so the estimate keeps learning. A suggestion: you change budgets in Ads Manager yourself.</p>
        </>}
        <h3>Week by week</h3>
        <Table sort={false}><table><thead><tr><th>Week of</th>{names.map((n) => <th key={n} className="num">{n.replace(/^KrakaCoal\s*[-–]\s*/, "")}</th>)}</tr></thead>
          <tbody>{weeks.map((w) => <tr key={w}><td>{w}</td>{names.map((n) => { const e = wk.find((x) => x.week === w && x.campaign === n); return <td key={n} className="num">{e ? `${Math.round(e.spend / 1000)}k / ${e.results}` : ""}</td>; })}</tr>)}</tbody></table></Table>
        <p className="mute">Each cell: spend in thousand IDR / conversations.</p>
        {cells.length > 0 && <>
          <h3>Age and gender (cells with at least 3% of spend)</h3>
          <table><thead><tr><th>Age</th><th>Gender</th><th className="num">Spent</th><th className="num">Conversations</th><th className="num">Cost per conversation</th></tr></thead>
            <tbody>{cells.map((c) => <tr key={c.age + c.gender}><td>{c.age}</td><td>{c.gender}</td><td className="num">{idr(c.spend)}</td><td className="num">{c.results}</td><td className="num">{idr(c.costPerResult)}</td></tr>)}</tbody></table>
        </>}
      </>}

      <Sec title="Other channels: next week's USD 500" />
      <Table sort={false}><table>
        <thead><tr><th>Channel</th><th className="num">Spent, USD</th><th className="num">Serious inquiries</th><th className="num">Cost of one</th><th>Chance it is the best</th><th className="num">Put here</th></tr></thead>
        <tbody>{plan.map((r) => { const c = s.channels.find((x) => x.name === r.channel); return <tr key={r.channel}><td>{r.channel}</td>{c ? <ChannelEditor c={c} /> : <><td className="num">{r.spendUsd}</td><td className="num">{r.rfqs}</td></>}<td className="num">{r.costPerRfq ? usd(r.costPerRfq) : "-"}</td><td><div className="row" style={{ margin: 0, gap: 8, flexWrap: "nowrap" }}><span style={{ width: 36 }}>{r.probBestPct}%</span><Bar part={r.probBestPct / 100} tone="ok" /></div></td><td className="num"><b>{usd(r.suggestedUsd)}</b></td></tr>; })}</tbody>
      </table></Table>
      <p className="mute">These start as examples: type your real numbers and the split follows. Every channel keeps at least 5%, so a new one gets a fair try.</p>
      <Sec title="What to push" />
      <Table sort={false}><table><thead><tr><th>Product</th><th>You earn on a 40 ft</th><th className="num">Markup</th></tr></thead><tbody>{mt.map((r) => <tr key={r.product.id}><td>{r.product.name}</td><td><div className="row" style={{ margin: 0, gap: 10, flexWrap: "nowrap" }}><span style={{ width: 90 }}>{usd(r.marginPerContainer)}</span><Bar part={r.marginPerContainer / Math.max(1, mt[0].marginPerContainer)} tone="ok" /></div></td><td className="num">{r.markupPct}%</td></tr>)}</tbody></table></Table>
      <Sec title="Write a text" />
      <p className="mute">Uses only facts you have confirmed: {s.settings.verifiedClaims.join("; ")}. Anything else is marked for you to check.</p>
      <ContentForm />
      {props.map((p) => <ProposalCard key={p.id} p={p} />)}
    </div>
  );
}
