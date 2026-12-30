/** The prospecting run: every night, or when the owner presses the button.
 *   1. pick the next market and product (prospect.ts), 2. the buyer researcher searches the web, 3. code refuses competitors, shops and duplicates,
 *   4. the pages behind the rest are opened and checked (verify.ts) and the legal entity is looked up, 5. they are scored like any lead,
 *   6. the best get a message written and reviewed (outreach.ts), which waits for the owner as a proposal. The second and third message
 *   are prepared by the autopilot when their day comes. All slow work happens outside the data transaction; nothing is sent from here. */
import type { Lead, Store } from "../types";
import { gmailLink, joinLetter, plainCompany, splitLetter } from "./letter";
import { load, transact, uid, audit, propose, localDay } from "../store";
import { aiResearch, obj, str, oneOf, arr } from "../ai/gateway";
import { withBrief } from "../agents/briefs";
import { emit } from "../agents/bus";
import { syncLeads } from "../agents/registry";
import { scoreLead, gleifLookup, discoverConfigured, searchWeb, candidateFromResult, outreachDraft } from "../agents/leads";
import { CATEGORY_LABEL } from "../agents/rfq";
import { claimsCheck } from "../agents/marketing";
import { detectInjection } from "../ai/guard";
import { planOn } from "../ai/plan";
import { nextArms, refuse, sales, settingsOf, toLead, publicUrl, type Candidate } from "./prospect";
import { checkCandidate, type FetchFn } from "./verify";
import { aboutCompany, namesPerson, writeOutreach, type Outreach } from "./outreach";
import { missing, offerFor, offerNote, offTopic } from "./offer";
import { mailNote, marketOf, searchHints } from "./markets";
import type { Arm, ProspectRun } from "./types";
import { underWay } from "./stand";
import { routeNote } from "../market/watch";

const FOUND = obj<{ companies: Candidate[] }>({ companies: arr(obj<Candidate>({ name: str(120), website: str(300), basedIn: str(120), type: oneOf("importer", "distributor", "wholesaler", "brand", "retailer", "producer", "unknown") as never, evidence: str(700), evidenceUrl: str(600), email: str(120), fit: oneOf("strong", "possible", "weak") as never }), 10) });
export interface Deps { research?: (arm: Arm, known: string[]) => Promise<{ value: { companies: Candidate[] } | null; error?: string }>; fetch?: FetchFn; write?: typeof writeOutreach; legal?: typeof gleifLookup }
export const canProspect = () => planOn() || discoverConfigured();

async function research(arm: Arm, known: string[]): Promise<{ value: { companies: Candidate[] } | null; error?: string }> {
  if (!planOn() && discoverConfigured()) {                                                             // the older way: a search key, titles and snippets only
    try { const r = await searchWeb(`${arm.angle} ${arm.market}`); return { value: { companies: r.map((x) => ({ x, c: candidateFromResult(x, arm.market) })).filter((y) => y.c).map(({ x, c }) => ({ name: c!.companyName!, website: c!.website ?? "", basedIn: "", type: c!.type ?? "unknown", evidence: x.snippet, evidenceUrl: x.url, email: "", fit: "possible" })) } }; } catch (e) { return { value: null, error: (e as Error).message }; }
  }
  const hints = searchHints(arm.market, arm.category), system = ["Search the web and return real companies.", `Make five to eight different searches${hints ? `, most of them in ${hints.language}, because English queries mainly find exporters from Indonesia. Start from phrases like: ${hints.phrases.join("; ")}` : ""}. Add a city or a word for wholesale, import or distributor when the results are thin. Look at what each result says the company does.`,
    `Up to 8 companies based in the market. website: the company's own site, or empty. basedIn: city and country as the page gives them. type: what they do; "producer" if they make charcoal, "retailer" if they only sell to consumers. evidence: one or two factual sentences from the results that show they import, wholesale or distribute this kind of product, including anything that speaks against them. evidenceUrl: the page it comes from. email: only if a result shows it, otherwise empty. fit: "strong" when the results show them importing or distributing this kind of product in volume; "possible" when they sell it wholesale but importing is not shown; "weak" when something speaks against a full container of this product (buys by the pallet, sells another kind of charcoal, small shop).`].join("\n");
  return aiResearch("prospect.research", { system: withBrief("Buyer researcher", system), validate: FOUND, user: `Market: ${arm.market}\nProduct we sell: ${CATEGORY_LABEL[arm.category]}, by the 20ft or 40ft container\nLook for: ${arm.angle}\n${known.length ? `We already have these, do not return them: ${known.join("; ")}` : ""}` });
}

/** The proposal the owner sees: the message itself, what it says in English, where the claim comes from and how it may be sent. */
export function proposeOutreach(s: Store, l: Lead, step: 1 | 2 | 3, m: Outreach) {
  return propose(s, { agent: "Lead finder", level: 2, title: `Outreach ${step}/3 to ${l.companyName} (${l.country}, tier ${l.tier})`, summary: aboutLetter(s, l, m), detail: joinLetter(m.subject, m.body), action: { type: "send_outreach", data: { leadId: l.id, step, rules: LETTER_RULES } } });
}
function aboutLetter(s: Store, l: Lead, m: Outreach): string {
  const chk = claimsCheck(`${m.subject}\n${m.body}`, s.settings), p = l.prospect;
  return [`Send to: ${l.email ? `${l.email}${p && !p.emailSeen ? " (not seen on their site: check it)" : ""}` : l.website ? `the contact form on ${l.website}` : l.linkedinUrl ?? "(add a contact)"}. ${mailNote(l.country)}`,
      p ? `Why them: ${p.evidence.slice(0, 300)} Source${p.seen === "confirmed" ? ", checked" : p.seen === "not reachable" ? ", could not be opened for a check" : ", unclear: look yourself"}: ${p.evidenceUrl}` : "", offerNote(offerFor(l)), m.meaning ? `In English: ${m.meaning}` : "", m.reviewed ? `Second opinion, ${m.reviewed}` : "", routeNote(s, l.country) ? `Market watch: ${routeNote(s, l.country)!.title}. The letter promises no delivery.` : "", chk.ok ? "" : `Claims check FLAGGED: ${chk.flags.join(", ")}.`].filter(Boolean).join("\n");
}
/** Once after an update of the rules: letters that still wait and speak about the wrong charcoal, come from the older plain text that named one
 *  product only, or carry a person's name are written again. So is a letter the owner said yes to and still has to send himself: it is not out, he reads it
 *  before he sends it, and the page says that the text is new. What the owner had changed, sent or refused is left alone; there only the name goes. */
export const LETTER_RULES = 4;
const OLD_SIGN = /^Iko, (?=PT\.? Kraka)/m;
const open = (p: Store["proposals"][number]) => p.status === "pending" || p.byHand?.state === "open";
export const outdated = (s: Store): { id: string; lead: Lead; step: 1 | 2 | 3; detail: string }[] => s.proposals.flatMap((p) => {
  const d = p.action.data as { leadId?: string; step?: 1 | 2 | 3; rules?: number }; if (!open(p) || p.action.type !== "send_outreach" || !p.detail) return []; const lead = s.leads.find((x) => x.id === d.leadId), step = d.step ?? 1; if (!lead) return []; const offer = offerFor(lead), his = !!p.redraftOf || !!p.editedFrom;
  return (offTopic(p.detail, offer) && !p.editedFrom) || (!his && (namesPerson(p.detail, aboutCompany(lead)) || (step === 1 && ((/^I am writing from PT/m.test(p.detail) && !/We also have /.test(p.detail)) || (offer.all && (d.rules ?? 0) < 4 && missing(p.detail).length > 0))))) ? [{ id: p.id, lead, step, detail: p.detail }] : [];
});
export async function lettersTick(write: typeof writeOutreach = writeOutreach): Promise<number> {
  const signed = (s: Store) => s.proposals.filter((p) => p.status === "pending" && p.action.type === "send_outreach" && p.redraftOf && OLD_SIGN.test(p.detail ?? ""));
  if (!g.__letters && signed(load()).length) transact((s) => { for (const p of signed(s)) { p.detail = p.detail!.replace(OLD_SIGN, ""); audit(s, "Lead finder", "letter.signature", p.id); } });
  if (g.__letters || (load().sales?.letters === LETTER_RULES && !outdated(load()).length)) return 0; g.__letters = true; let n = 0;
  const put = (id: string, was: string, leadId: string, m: Outreach) => transact((s) => { const p = s.proposals.find((y) => y.id === id), l = s.leads.find((y) => y.id === leadId); if (!p || !l || !open(p) || p.detail !== was) return false; p.detail = joinLetter(m.subject, m.body); p.summary = aboutLetter(s, l, m); (p.action.data as { rules?: number }).rules = LETTER_RULES; if (p.byHand) p.byHand.renewed = new Date().toISOString(); audit(s, "Lead finder", "letter.rewritten", `${p.id} ${l.companyName}: ${offerNote(offerFor(l))}`); return true; });
  try {
    const list = outdated(load()).map((x) => { const t = splitLetter(outreachDraft(x.lead, x.step))!, m: Outreach = { ...t, meaning: "", lang: "en", byModel: false }; if (put(x.id, x.detail, x.lead.id, m)) n++; return { ...x, detail: joinLetter(m.subject, m.body) }; });   // the plain letter with the right charcoal, at once
    transact((s) => { sales(s).letters = LETTER_RULES; });
    for (const x of list) { try { const m = await write(x.lead, offerFor(x.lead).lead, x.step, load().settings, { keep: true }); if (m.byModel && !m.drop && m.body && !offTopic(joinLetter(m.subject, m.body), offerFor(x.lead))) put(x.id, x.detail, x.lead.id, m); } catch { /* the plain letter stays */ } }
    return n;
  } finally { g.__letters = false; }
}
const waiting = underWay;

const g = globalThis as unknown as { __letters?: boolean; __looking?: boolean; __prospecting?: boolean; __prospectAgain?: number };
export const prospectingNow = () => !!g.__prospecting;
export interface RunReport { runs: ProspectRun[]; drafts: number; error?: string }
/** So many first messages may wait for the owner. Beyond that nothing new is searched or written at night: a pile nobody reads helps nobody and costs usage. */
export const MAX_WAITING = 8;
const waitingOutreach = (s: Store) => s.proposals.filter((p) => p.status === "pending" && p.action.type === "send_outreach").length;
/** Good companies that were found but not written to yet, the best first. */
export const unwritten = (s: Store): Lead[] => s.leads.filter((l) => l.prospect && !l.prospect.reviewer && l.tier !== "C" && l.prospect.fit !== "weak" && ["new", "verified"].includes(l.status) && !l.outreach.length && !!(l.email || l.website || l.linkedinUrl) && !waiting(s, l.id) && !refused(s, l.id, 1)).sort((a, b) => b.score - a.score);
/** One full run. by: "nightly" or the owner. */
export async function prospect(by: string, d: Deps = {}, o: { markets?: string[]; now?: number; search?: boolean } = {}): Promise<RunReport> {
  if (g.__prospecting) return { runs: [], drafts: 0, error: "a run is already going" };
  g.__prospecting = true; const now = o.now ?? Date.now(), out: RunReport = { runs: [], drafts: 0 }, f = d.fetch ?? fetch, write = d.write ?? writeOutreach;
  try {
    const cfg = settingsOf(load()), seed = Number(localDay(new Date(now)).replace(/-/g, "")) + (load().sales?.prospecting?.runs.length ?? 0), arms = o.search === false ? [] : nextArms(load(), o.markets?.length ? Math.max(1, Math.min(o.markets.length, 3)) : cfg.searches, seed, now, o.markets);
    for (const arm of arms) {
      const t0 = Date.now(), found = await (d.research ?? research)(arm, load().leads.filter((l) => l.country === arm.market).map((l) => l.companyName).slice(-60));
      const run: ProspectRun = { id: uid("PS"), t: new Date(now).toISOString(), arm: { market: arm.market, category: arm.category, angle: arm.angle }, found: found.value?.companies.length ?? 0, kept: [], rejected: [], drafts: 0, seconds: 0, by, ...(found.error ? { note: found.error.slice(0, 200) } : {}) };
      const good: Candidate[] = [];
      for (const c of found.value?.companies ?? []) { const why = detectInjection(`${c.name} ${c.evidence}`).flagged ? "its page text tries to give instructions" : refuse(c, arm.market, load()) ?? (good.some((x) => publicUrl(x.website)?.hostname === publicUrl(c.website)?.hostname && c.website) ? "twice in the same result" : null); if (why) run.rejected.push({ name: c.name.slice(0, 90), why }); else good.push(c); }
      const ready = await Promise.all(good.map(async (c) => {
        const [k, legal] = await Promise.all([checkCandidate(c, f), (d.legal ?? gleifLookup)(c.name, arm.market, f).catch(() => undefined)]);
        const l = toLead({ ...c, name: plainCompany(c.name) }, arm.market, uid("LD")); l.prospect = { runId: run.id, arm: run.arm, evidence: c.evidence.slice(0, 700), evidenceUrl: c.evidenceUrl, fit: (["strong", "possible", "weak"] as const).find((x) => x === c.fit), seen: k.seen, emailSeen: k.emailSeen };
        l.scan = k.scan; l.email = k.email ?? (k.seen === "not reachable" && /^[\w.+-]+@[\w-]+(\.[\w-]+)+$/.test(c.email.trim()) ? c.email.trim().toLowerCase() : undefined); if (legal && !legal.error) l.verification = legal;
        return l;
      }));
      transact((s) => {
        for (const l of ready) { const why = refuse({ name: l.companyName, website: l.website ?? "", basedIn: "", type: l.type, evidence: l.notes, evidenceUrl: l.prospect!.evidenceUrl, email: "" }, l.country, s); if (why) { run.rejected.push({ name: l.companyName, why }); continue; } Object.assign(l, scoreLead(l, s.settings)); s.leads.push(l); run.kept.push(l.id); }
        run.seconds = Math.round((Date.now() - t0) / 1000); const p = (sales(s).prospecting ??= { runs: [] }); p.runs.push(run); if (p.runs.length > 200) p.runs.splice(0, p.runs.length - 200);
        audit(s, "Buyer researcher", "prospects.searched", `${run.id} ${arm.market}, ${arm.category}: ${run.found} found, ${run.kept.length} kept, ${run.rejected.length} refused${run.note ? ` (${run.note})` : ""}`); syncLeads(s);
      });
      out.runs.push(run); if (found.error && /limit|cap of|paused|not (?:installed|signed)/.test(found.error)) { out.error = found.error; break; }
    }
    // messages: today's best new companies first, then earlier good ones that never got one, then follow-ups that are due
    const s0 = load(), fresh = unwritten(s0);
    for (const l of fresh.slice(0, Math.min(cfg.drafts, Math.max(0, MAX_WAITING - waitingOutreach(s0))))) { const n = await draftFor(l, 1, write); if (n) { out.drafts++; const r = out.runs.find((x) => x.kept.includes(l.id)); if (r) r.drafts++; } }
    transact((s) => {
      const p = sales(s).prospecting; for (const r of out.runs) { const x = p?.runs.find((y) => y.id === r.id); if (x) x.drafts = r.drafts; }
      const kept = out.runs.reduce((a, r) => a + r.kept.length, 0); if (!out.runs.length && !out.drafts) return;
      const e = emit(s, "prospects.found", "Lead finder", { runs: out.runs.map((r) => r.id), kept, drafts: out.drafts });
      e.notices.push(kept || out.drafts ? `Prospecting: ${kept} new possible buyer(s) in ${[...new Set(out.runs.map((r) => r.arm.market))].join(" and ") || "earlier markets"}, ${out.drafts} first message(s) wait for your approval.` : `Prospecting found nobody new${out.error ? ` (${out.error})` : ""}.`);
    });
    return out;
  } finally { g.__prospecting = false; }
}
/** Companies without an e-mail address: their contact page and imprint are read once, one company at a time. With an address KCMAS can send the approved letter itself, where the country allows it. */
export async function addressTick(d: Pick<Deps, "fetch"> = {}): Promise<string | null> {
  const l = load().leads.filter((x) => x.prospect && !x.email && x.website && !x.lookedForMail && ["new", "verified"].includes(x.status) && !x.flags.some((y) => /takes no mail/.test(y))).sort((a, b) => b.score - a.score)[0]; if (!l || g.__looking) return null; g.__looking = true;
  try {
    const k = await checkCandidate({ name: l.companyName, website: l.website!, evidenceUrl: "", email: "", basedIn: "", type: l.type, evidence: "" }, d.fetch ?? fetch).catch(() => null);
    return transact((s) => { const x = s.leads.find((y) => y.id === l.id); if (!x) return null; x.lookedForMail = new Date().toISOString(); if (!k?.email || x.email) return null; x.email = k.email; x.prospect!.emailSeen = true; Object.assign(x, scoreLead(x, s.settings)); audit(s, "Lead finder", "lead.address", `${x.companyName}: address found on their website`); return k.email; });
  } finally { g.__looking = false; }
}
/** The owner said no to this message: it is not written again by itself. */
const refused = (s: Store, leadId: string, step: number) => s.proposals.some((p) => { const d = p.action.data as { leadId?: string; step?: number }; return (p.status === "rejected" || p.byHand?.state === "dropped") && p.action.type === "send_outreach" && d.leadId === leadId && d.step === step; });

/** Writes one message and files it. A company the reviewer would not write to is set aside with the reason, not written to. */
export async function draftFor(l: Lead, step: 1 | 2 | 3, write: typeof writeOutreach = writeOutreach, keep = false): Promise<boolean> {
  const s0 = load(), before = [...s0.proposals].sort((a, b) => (b.decidedAt ?? "").localeCompare(a.decidedAt ?? "")).find((p) => p.status === "approved" && p.action.type === "send_outreach" && (p.action.data as { leadId?: string }).leadId === l.id)?.detail;
  const m = await write(l, offerFor(l).lead, step, s0.settings, { before, keep });
  return transact((s) => {
    const x = s.leads.find((y) => y.id === l.id); if (!x || waiting(s, x.id)) return false;
    if (m.drop) { x.status = "skip"; if (x.prospect) x.prospect.reviewer = m.drop; x.flags = [...x.flags, `set aside by the reviewer: ${m.drop}`]; audit(s, "Lead finder", "lead.set_aside", `${x.id} ${x.companyName}: ${m.drop}`); return false; }
    proposeOutreach(s, x, step, m); return true;
  });
}
/** Second and third messages whose day has come, for companies already written to and not yet answered. */
export const outreachDue = (s: Store): Lead[] => s.leads.filter((x) => x.status === "contacted" && x.outreach.length > 0 && x.outreach.length < 3 && x.nextAction && x.nextAction <= s.today && !waiting(s, x.id) && !refused(s, x.id, x.outreach.length + 1));

/** Called by the scheduler every 30 seconds; works once a day after the set time. A machine that was asleep catches up when it wakes. */
export async function salesTick(now = new Date(), d: Deps = {}): Promise<RunReport | null> {
  const s = load(), cfg = settingsOf(s), date = localDay(now), hhmm = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
  if (!cfg.on || g.__prospecting || (g.__prospectAgain ?? 0) > now.getTime() || (!canProspect() && !d.research) || hhmm < cfg.time || s.sales?.prospecting?.lastDate === date) return null;
  const full = waitingOutreach(s) >= MAX_WAITING;
  transact((x) => { (sales(x).prospecting ??= { runs: [] }).lastDate = date; if (full) audit(x, "Buyer researcher", "prospects.skipped", `${MAX_WAITING} or more first messages already wait for the owner: no new search`); });   // marked first: a crash must not repeat the searches all day
  if (full) return null;
  // The search is the most expensive work of the day. With good companies left for tonight's letters it is not needed: write to those first, search again when they run out.
  const enough = cfg.drafts > 0 && unwritten(s).length >= cfg.drafts; if (enough) transact((x) => audit(x, "Buyer researcher", "prospects.enough", `${unwritten(s).length} good companies still wait for their first letter: no new search tonight`));
  const r = await prospect("nightly", d, { now: now.getTime(), search: !enough });
  if (r.error && !r.runs.some((x) => x.kept.length)) { g.__prospectAgain = now.getTime() + 3600000; transact((x) => { if (x.sales?.prospecting) x.sales.prospecting.lastDate = undefined; }); }   // the plan's limit or a missing sign-in: tried again every hour today, so the day is not lost
  return r;
}
/** Where the owner can send an approved message with one tap: his own Gmail with everything filled in. Only where e-mail is acceptable and the address is known. */
export function mailLink(l: Lead, detail: string, max = 7500): string | null { const m = splitLetter(detail); return !l.email || !m || marketOf(l.country)?.mail === "consent" ? null : gmailLink(l.email, m.subject, m.body, max); }
