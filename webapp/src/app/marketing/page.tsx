import Link from "next/link";
import { load } from "@/lib/store";
import { budgetPlan } from "@/lib/agents/marketing";
import { ActionButton, ContentForm, ProposalCard } from "@/components/Actions";
import { ago, dayOf, rp, usd } from "@/lib/format";
import { marginTable } from "@/lib/agents/quote";
import { adBudget, audienceCells, campaignResults } from "@/lib/agents/ads";
import { inIdr, lastsDays, liveOf, period, type Cut } from "@/lib/ads/live";
import { metaReady } from "@/lib/ads/meta";
import { googleKey, googleScript } from "@/lib/ads/google";
import { AddChannel, AdImport, ChannelEditor, CopyScript, CountriesEditor, PickAccount } from "@/components/Ads";
import { DayBars } from "@/components/DayBars";
import { Table } from "@/components/Table";
import { Bar, Empty, Head, Kpi, Sec } from "@/components/ui";

export const metadata = { title: "Marketing" };
export const dynamic = "force-dynamic";

const META = "#2f7de1", GOOGLE = "#d9730d", SPANS = [7, 30, 90], STATUS = { on: { cls: "ok", label: "running" }, paused: { cls: "", label: "paused" }, ended: { cls: "", label: "ended" }, problem: { cls: "high", label: "has a problem" } } as const;
const n1 = (x: number) => (Math.round(x * 10) / 10).toLocaleString("en-US");
/** Up or down against the days before. less: a fall is the good news. */
const Than = ({ now, was, less, days }: { now: number; was: number; less?: boolean; days: number }) => { if (!was || !now) return null; const p = Math.round((100 * (now - was)) / was); return <span className={!p || less === undefined ? "" : p > 0 !== less ? "ok" : "bad"} style={{ display: "block", fontSize: 13.5 }}>{p ? `${p > 0 ? "▲" : "▼"} ${Math.abs(p)}% ${p > 0 ? "more" : "less"} than` : "the same as"} the {days} days before</span>; };

export default async function Marketing({ searchParams }: { searchParams: Promise<{ days?: string }> }) {
  const q = await searchParams, s = load(), span = SPANS.find((x) => String(x) === q.days) ?? 30;
  const rate = s.settings.idrPerUsd || 1, meta = liveOf(s, "meta"), google = liveOf(s, "google"), ready = metaReady(), p = period(s, span), camps = campaignResults(s, p.from), any = !!s.ads?.rows.length, state = new Map([...(meta.campaigns ?? []).map((c) => [`meta|${c.name}`, c] as const), ...(google.campaigns ?? []).map((c) => [`google|${c.name}`, c] as const)]);
  const leads = camps.reduce((a, c) => a + c.leads, 0), serious = camps.reduce((a, c) => a + c.specsKnown, 0), week = period(s, 7).now.spend, ab = camps.filter((c) => c.spend > 0).length > 1 ? adBudget(s, Math.max(10000, Math.round(week / 10000) * 10000 || 500000), p.from) : null, days7 = lastsDays(s, "meta");
  const mt = marginTable(s.products).sort((a, b) => b.marginPerContainer - a.marginPerContainer), props = s.proposals.filter((x) => x.status === "pending" && x.agent === "Marketing agent"), base = process.env.PUBLIC_BASE_URL ?? "", script = base ? googleScript(base, googleKey()) : "", last = s.ads?.imports.at(-1);
  const others = s.channels, plan = others.some((c) => c.spendUsd > 0) ? budgetPlan(others.filter((c) => c.spendUsd > 0), 100) : [], ages: Cut[] = meta.cuts?.age ?? audienceCells(s).map((c) => ({ label: `${c.age}, ${c.gender}`, spend: c.spend, impressions: c.impressions, clicks: 0, results: c.results }));
  const Cuts = ({ title, xs, cur }: { title: string; xs?: Cut[]; cur: string }) => { if (!xs?.length) return null; const most = Math.max(...xs.map((c) => c.spend), 1); return <section className="card"><h4>{title}</h4><table><thead><tr><th></th><th className="num">Spent</th><th className="num">Results</th><th className="num">For one</th></tr></thead><tbody>{xs.slice(0, 8).map((c) => <tr key={c.label}><td>{c.label}<Bar part={c.spend / most} tone="cool" /></td><td className="num">{rp(inIdr(c.spend, cur, rate))}</td><td className="num">{n1(c.results)}</td><td className="num">{c.results ? rp(inIdr(c.spend, cur, rate) / c.results) : "-"}</td></tr>)}</tbody></table></section>; };
  return (
    <div>
      <Head title="Marketing" how={<><p>Meta is asked for the results every three hours; Google Ads sends its own every hour. KCMAS only reads. You start, stop and pay for ads in Ads Manager and Google Ads as before.</p><p>The platforms count results: conversations started for Meta, conversions for Google. KCMAS knows which of those people became real buyers, so every campaign also shows what a serious lead costs. A lead counts for a campaign when the buyer&apos;s country is one the campaign targets and the first message came while it ran. That is an estimate, because the platforms do not say who clicked which ad.</p>{(meta.account?.currency === "USD" || google.account?.currency === "USD") && <p>An account in dollars is shown in rupiah at Rp {rate.toLocaleString("en-US")} per dollar (Settings).</p>}</>}>What your ads cost, and which ones bring real buyers.</Head>

      <div className="card links2">
        <div><div className="row"><span><b>Meta Ads</b> <span className={`tag ${meta.error ? "high" : meta.at ? "ok" : ""}`}>{meta.error ? "needs you" : meta.at ? "connected" : ready ? "first look in a moment" : "not connected"}</span>
          {meta.account && <span className="mute"> {meta.account.name}, updated {ago(meta.at)}</span>}</span>{ready && <ActionButton url="/api/ads/live" body={{ act: "meta" }} label="Refresh now" alt done="{note}" />}</div>
          {meta.error && <p className="warn" style={{ margin: "8px 0 0" }}>{meta.error}</p>}{meta.account?.problem && <p className="bad" style={{ margin: "8px 0 0" }}>{meta.account.problem}. Open Ads Manager.</p>}
          {meta.account?.left && <p style={{ margin: "8px 0 0" }} className={days7 !== null && days7 <= 3 ? "warn" : ""}><b>{meta.account.left.amount !== undefined ? `${meta.account.currency === "IDR" ? rp(meta.account.left.amount) : `${meta.account.currency} ${meta.account.left.amount.toLocaleString("en-US")}`} left on the account` : meta.account.left.text}</b>{days7 !== null && <>, enough for about {days7} {days7 === 1 ? "day" : "days"} at the pace of last week{days7 <= 3 ? ". Top up soon." : ""}</>}</p>}
          {(meta.accounts?.length ?? 0) > 1 && <PickAccount now={meta.account?.id} all={meta.accounts!} />}
          {!ready && !meta.at && <ol><li>In Meta Business settings, System users, KCMAS: assign your ad account and allow &ldquo;View performance&rdquo;.</li><li>Generate a token with <code>ads_read</code> ticked too, next to the permissions for posting.</li><li>On the Mac, run <code>npm run meta:setup</code> and paste it. The numbers appear here by themselves.</li></ol>}</div>
        <div><div className="row"><span><b>Google Ads</b> <span className={`tag ${google.at ? (Date.now() - Date.parse(google.at) > 48 * 3600000 ? "medium" : "ok") : ""}`}>{google.at ? "connected" : "not connected"}</span>{google.account && <span className="mute"> {google.account.name}, updated {ago(google.at)}</span>}</span></div>
          {google.at && Date.now() - Date.parse(google.at) > 48 * 3600000 && <p className="warn" style={{ margin: "8px 0 0" }}>Nothing came for {ago(google.at).replace(" ago", "")}. In Google Ads, open Scripts and look whether &ldquo;KCMAS&rdquo; still runs every hour.</p>}
          <details className="more"><summary>{google.at ? "The script again" : "Connect it, about five minutes, once"}</summary>
            {script ? <><ol><li>Open <a href="https://ads.google.com/aw/bulk/scripts" target="_blank" rel="noreferrer noopener">Google Ads, Tools, Bulk actions, Scripts</a> and press the blue plus, New script.</li><li>Delete what is in the box, press the button here, and paste. Name it KCMAS.</li><li>Press Authorize and allow it. Then press Run.</li><li>Back in the list, set Frequency to Hourly.</li></ol><CopyScript text={script} /><details className="more small"><summary>Look at the script</summary><pre style={{ maxHeight: 260, overflow: "auto" }}>{script}</pre></details><p className="mute small" style={{ margin: 0 }}>It only reads the results and sends them to {base.replace(/^https?:\/\//, "")}. When the Mac is closed, the next run sends everything again.</p></>
              : <p className="warn">KCMAS does not know its own web address yet. Run <code>npm run meta:setup</code> once on the Mac: it fills in PUBLIC_BASE_URL.</p>}</details></div>
      </div>

      {any ? <>
        <nav className="chips" aria-label="Period" style={{ margin: "18px 0" }}>{SPANS.map((d) => <Link key={d} className="chip" aria-current={d === span ? "page" : undefined} href={`/marketing?days=${d}`} scroll={false}>Last {d} days</Link>)}</nav>
        <div className="kpis"><Kpi n={rp(p.now.spend)}>spent{p.hasBefore && <Than now={p.now.spend} was={p.before.spend} days={span} />}</Kpi><Kpi n={n1(p.now.results)}>conversations and conversions{p.hasBefore && <Than now={p.now.results} was={p.before.results} less={false} days={span} />}</Kpi><Kpi n={p.now.results ? rp(p.now.spend / p.now.results) : "-"}>for one{p.hasBefore && p.before.results > 0 && p.now.results > 0 && <Than now={p.now.spend / p.now.results} was={p.before.spend / p.before.results} less days={span} />}</Kpi><Kpi n={leads}>real leads in KCMAS, {serious} serious</Kpi></div>
        <div className="grid2" style={{ gap: 14 }}><div className="card" style={{ margin: 0 }}><DayBars title="Spent per day" unit="Rp " days={p.lines.map((l) => l.day)} series={[{ name: "Meta", color: META, values: p.lines.map((l) => l.meta.spend) }, { name: "Google", color: GOOGLE, values: p.lines.map((l) => l.google.spend) }]} /></div><div className="card" style={{ margin: 0 }}><DayBars title="Results per day" days={p.lines.map((l) => l.day)} series={[{ name: "Meta", color: META, values: p.lines.map((l) => l.meta.results) }, { name: "Google", color: GOOGLE, values: p.lines.map((l) => l.google.results) }]} /></div></div>

        <Sec title="Campaigns" />{camps.length ? <Table find="campaigns"><table>
          <thead><tr><th>Campaign</th><th className="num">Spent</th><th className="num">Results</th><th className="num">Cost of one</th><th className="num">Clicks</th><th className="num">Leads</th><th className="num">Serious</th><th className="num">Cost of a serious one</th></tr></thead>
          <tbody>{camps.map((c) => { const st = state.get(`${c.source}|${c.campaign}`), m = (v: number) => rp(inIdr(v, c.currency, rate)); return <tr key={c.source + c.campaign}>
            <td>{c.campaign}<div className="mute">{c.source === "meta" ? "Meta" : "Google"}{st?.budgetDay ? `, ${m(st.budgetDay)} a day` : ""}{st && <> <span className={`tag ${STATUS[st.status].cls}`} title={st.why}>{STATUS[st.status].label}</span></>}</div><details className="small" style={{ marginTop: 4 }}><summary className="mute">{c.countries.length ? (c.countries.length < 3 ? c.countries.join(" and ") : `${c.countries.length} countries`) : "Which countries?"}</summary><CountriesEditor key={c.countries.join()} campaign={c.campaign} countries={c.countries} /></details></td>
            <td className="num" data-v={inIdr(c.spend, c.currency, rate)}><b>{m(c.spend)}</b></td><td className="num">{n1(c.results)}</td><td className="num" data-v={c.costPerResult ?? 1e15}>{c.costPerResult === null ? "-" : m(c.costPerResult)}</td><td className="num">{c.clicks.toLocaleString("en-US")}</td><td className="num">{c.leads}</td><td className="num">{c.specsKnown}</td><td className="num" data-v={c.costPerQualified ?? 1e15}>{c.costPerQualified === null ? "-" : m(c.costPerQualified)}</td></tr>; })}</tbody>
        </table></Table> : <Empty title={`No ads ran in the last ${span} days`} />}
        <p className="mute">Serious: the buyer told you product and quantity. KCMAS only knows the leads that reached it, through <Link href="/chats">WhatsApp</Link>, the website or by hand.</p>
        {ab && ab.rows.length > 1 && <details className="more card"><summary>Where to put next week&apos;s money</summary><p className="mute">Last week you spent {rp(week)}. Split by {ab.basis}, this is how KCMAS would share it. Every campaign keeps at least 5%, so a new one gets a fair try. You change budgets yourself in Ads Manager.</p>
          <table><thead><tr><th>Campaign</th><th>Chance it is the best</th><th className="num">Put here</th></tr></thead><tbody>{ab.rows.map((r) => <tr key={r.channel}><td>{r.channel}</td><td><div className="row" style={{ margin: 0, gap: 8, flexWrap: "nowrap" }}><span style={{ width: 40 }}>{r.probBestPct}%</span><Bar part={r.probBestPct / 100} tone="ok" /></div></td><td className="num"><b>{rp(r.suggestedUsd)}</b></td></tr>)}</tbody></table></details>}
        {(meta.cuts || google.cuts || ages.length > 0) && <><Sec title="Who sees them, last 30 days" /><div className="cuts"><Cuts title="Meta: countries" xs={meta.cuts?.country} cur={meta.account?.currency ?? "IDR"} /><Cuts title="Meta: age" xs={ages} cur={meta.account?.currency ?? "IDR"} /><Cuts title="Meta: where it was shown" xs={meta.cuts?.place} cur={meta.account?.currency ?? "IDR"} /><Cuts title="Google: what people searched" xs={google.cuts?.words} cur={google.account?.currency ?? "IDR"} /><Cuts title="Google: countries" xs={google.cuts?.country} cur={google.account?.currency ?? "IDR"} /></div></>}
      </> : <Empty title="No ad results yet">Connect Meta Ads or Google Ads above, and what you spend and what comes back appears here by itself.</Empty>}

      <details className="more"><summary>Put in a file instead</summary><p className="mute">For an account that is not connected: export a CSV from Ads Manager or Google Ads, with the Day column.{last ? ` Last file: ${last.file}, ${dayOf(last.from)} to ${dayOf(last.to)}.` : ""}</p><AdImport /></details>

      <Sec title="Other places you pay for" />
      {others.length > 0 && <Table sort={false}><table>
        <thead><tr><th>Place</th><th className="num">Spent so far</th><th className="num">Serious inquiries</th><th></th><th className="num">Cost of one</th><th>Chance it is the best</th></tr></thead>
        <tbody>{others.map((c) => { const idr = c.spendIdr ?? Math.round(c.spendUsd * rate), r = plan.find((x) => x.channel === c.name); return <tr key={c.id}><td>{c.name}</td><ChannelEditor key={`${idr}|${c.qualifiedRfqs}`} c={{ id: c.id, name: c.name, spendIdr: idr, qualifiedRfqs: c.qualifiedRfqs }} /><td className="num">{c.qualifiedRfqs ? rp(idr / c.qualifiedRfqs) : "-"}</td><td>{r ? <div className="row" style={{ margin: 0, gap: 8, flexWrap: "nowrap" }}><span style={{ width: 36 }}>{r.probBestPct}%</span><Bar part={r.probBestPct / 100} tone="ok" /></div> : <span className="mute">no numbers yet</span>}</td></tr>; })}</tbody>
      </table></Table>}
      <p className="mute">Only what the two platforms above cannot see, for example a marketplace or a fair.</p><AddChannel />

      <Sec title="What to push" />
      <Table sort={false}><table><thead><tr><th>Product</th><th>You earn on a 40 ft</th><th className="num">Markup</th></tr></thead><tbody>{mt.map((r) => <tr key={r.product.id}><td>{r.product.name}</td><td><div className="row" style={{ margin: 0, gap: 10, flexWrap: "nowrap" }}><span style={{ width: 90 }}>{usd(r.marginPerContainer)}</span><Bar part={r.marginPerContainer / Math.max(1, mt[0].marginPerContainer)} tone="ok" /></div></td><td className="num">{r.markupPct}%</td></tr>)}</tbody></table></Table>
      <Sec title="Write a text" />
      <p className="mute">Uses only facts you have confirmed: {s.settings.verifiedClaims.join("; ")}. Anything else is marked for you to check.</p>
      <ContentForm />
      {props.map((x) => <ProposalCard key={x.id} p={x} />)}
    </div>
  );
}
