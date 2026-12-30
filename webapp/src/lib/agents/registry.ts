/** Lead registry: one record per lead, inbound (a buyer who wrote to us) or outbound (an importer the Lead finder found), with one ID that
 *  every inquiry, proposal, order, invoice and shipment carries. The stage moves forward by itself from evidence in the app's own data, and
 *  every move is kept with its reason. Moving a lead to "lost" and merging two records are proposals for the owner, because a wrong "lost"
 *  or a wrong merge is costly. The owner's own status note sits next to the stage, as he writes it. Rules and counting only: no model. */
import type { BuyerProfile, Lead, Store } from "../types";
import { audit, propose } from "../store";
import { buyerKey, rebuildBuyers, buyerOf } from "./customer";

export const STAGES = ["new", "engaged", "specs_known", "quoted", "negotiating", "sample", "order", "paid", "shipped", "repeat"] as const;
export const SIDE = ["quiet", "lost", "do_not_contact"] as const;
export type Stage = (typeof STAGES)[number] | (typeof SIDE)[number];
export const STAGE_NAME: Record<Stage, string> = { new: "new", engaged: "engaged", specs_known: "specs known", quoted: "quoted", negotiating: "negotiating", sample: "sample", order: "order", paid: "paid", shipped: "shipped", repeat: "repeat", quiet: "quiet", lost: "lost", do_not_contact: "do not contact" };
export const QUIET_DAYS = 21;

export interface StageChange { t: string; from: Stage | null; to: Stage; reason: string; by: string }
export interface LeadRecord {
  id: string; name: string; origin: "inbound" | "outbound";
  buyerId?: string; prospectId?: string; country?: string; product?: string;
  stage: Stage; stageSince: string; lastMain: (typeof STAGES)[number];   // the furthest forward stage, to come back to after quiet or lost
  history: StageChange[];
  note?: { text: string; t: string };        // the owner's own status line, kept as he wrote it
  mergedInto?: string; createdAt: string; updatedAt: string;
}
export interface LeadLinks { inquiries: string[]; proposals: string[]; orders: string[]; invoices: string[]; shipments: string[] }

const idx = (st: Stage) => (STAGES as readonly string[]).indexOf(st);
const recs = (s: Store) => (s.leadRecords ??= {});
export const liveRecords = (s: Store) => Object.values(s.leadRecords ?? {}).filter((r) => !r.mergedInto);
const DAY = 86400000;
const PRODUCT: Record<string, string> = { coconut: "Shisha", "bbq-coconut": "Coconut BBQ", sawdust: "Sawdust", hardwood: "Hardwood" };
const norm = (t: string) => t.toLowerCase().replace(/[^\p{L}\p{N} ]/gu, " ").replace(/\s+/g, " ").trim();

function productOf(b?: BuyerProfile, l?: Lead): string | undefined {
  const c = Object.entries(b?.interests.categories ?? {}).sort((x, y) => y[1] - x[1]);
  if (c.length > 1 && c[0][1] === c[1][1]) return "All";
  if (c.length) return PRODUCT[c[0][0]] ?? c[0][0];
  return l ? undefined : undefined;
}
/** The owner's naming: country, last four digits of the number, product (e.g. "Turkey 2399 Shisha"). Outbound leads: company and country. */
export function nameOf(b?: BuyerProfile, l?: Lead): string {
  if (l && !b) return `${l.companyName}${l.country ? `, ${l.country}` : ""}`;
  const last4 = (b?.phone?.masked ?? b?.contact ?? "").replace(/\D/g, "").slice(-4);
  const parts = [b?.country, last4 || undefined, productOf(b)].filter(Boolean);
  return parts.length >= 2 ? parts.join(" ") : b?.name ?? "Unnamed lead";
}

function nextId(s: Store) { const n = Object.keys(recs(s)).map((k) => +k.replace(/\D/g, "")).filter(Number.isFinite); return `LEAD-${String((n.length ? Math.max(...n) : 0) + 1).padStart(4, "0")}`; }
function create(s: Store, o: { origin: LeadRecord["origin"]; buyerId?: string; prospectId?: string; t?: string }): LeadRecord {
  const t = o.t ?? new Date().toISOString(), b = o.buyerId ? s.buyers?.[o.buyerId] : undefined, l = o.prospectId ? s.leads.find((x) => x.id === o.prospectId) : undefined;
  const r: LeadRecord = { id: nextId(s), name: nameOf(b, l), origin: o.origin, buyerId: o.buyerId, prospectId: o.prospectId, country: b?.country ?? l?.country, product: productOf(b, l),
    stage: "new", stageSince: t, lastMain: "new", history: [{ t, from: null, to: "new", reason: o.origin === "inbound" ? "first message from the buyer" : `found by the Lead finder (${l?.source ?? "import"})`, by: "Lead registry" }], createdAt: t, updatedAt: t };
  recs(s)[r.id] = r; return r;
}
export const leadOfBuyer = (s: Store, buyerId?: string) => buyerId ? liveRecords(s).find((r) => r.buyerId === buyerId) : undefined;
export const leadOfProspect = (s: Store, prospectId?: string) => prospectId ? liveRecords(s).find((r) => r.prospectId === prospectId) : undefined;
export const getLead = (s: Store, id: string) => { let r = s.leadRecords?.[id]; while (r?.mergedInto) r = s.leadRecords?.[r.mergedInto]; return r; };

/** Finds a lead by its ID (LEAD-0003), a buyer code (B-005), the last four digits of the number (2399) or part of its name. */
export function findLead(s: Store, q: string): LeadRecord | undefined {
  const k = q.trim().toLowerCase(); if (!k) return undefined;
  const live = liveRecords(s);
  return live.find((r) => r.id.toLowerCase() === k)
    ?? live.find((r) => r.buyerId && s.buyers?.[r.buyerId]?.code?.toLowerCase() === k)
    ?? (/^\d{4}$/.test(k) ? live.find((r) => r.name.includes(k)) : undefined)
    ?? live.find((r) => r.name.toLowerCase().includes(k));
}

export function setStage(s: Store, r: LeadRecord, to: Stage, reason: string, by: string, t = new Date().toISOString()) {
  if (r.stage === to) return false;
  r.history.push({ t, from: r.stage, to, reason, by }); if (r.history.length > 60) r.history.splice(1, r.history.length - 60);
  r.stage = to; r.stageSince = t; r.updatedAt = t; if (idx(to) > idx(r.lastMain)) r.lastMain = to as LeadRecord["lastMain"];
  audit(s, by, "lead.stage", `${r.id} ${r.name}: ${STAGE_NAME[r.history.at(-1)!.from ?? "new"]} -> ${STAGE_NAME[to]} (${reason})`);
  syncProspect(s, r);
  return true;
}
export function setNote(s: Store, r: LeadRecord, text: string, by = "owner") {
  r.note = text.trim() ? { text: text.trim().slice(0, 300), t: new Date().toISOString() } : undefined; r.updatedAt = new Date().toISOString();
  audit(s, by, "lead.note", `${r.id}: ${text.trim().slice(0, 120) || "(cleared)"}`);
}

/** Every record that belongs to this lead. */
export function linksOf(s: Store, r: LeadRecord): LeadLinks {
  const inq = s.inquiries.filter((i) => i.leadId === r.id).map((i) => i.id);
  const ord = s.orders.filter((o) => o.leadId === r.id).map((o) => o.id);
  const props = s.proposals.filter((p) => leadOfProposal(s, p.action.data) === r.id).map((p) => p.id);
  return { inquiries: inq, proposals: props, orders: ord, invoices: s.invoices.filter((x) => ord.includes(x.orderId)).map((x) => x.id), shipments: s.shipments.filter((x) => ord.includes(x.orderId)).map((x) => x.id) };
}
export function leadOfProposal(s: Store, data: unknown): string | undefined {
  const d = (data ?? {}) as { leadId?: string; buyerId?: string; inquiryId?: string; orderId?: string; order?: { id?: string; leadId?: string } };
  if (d.leadId && s.leadRecords?.[d.leadId]) return getLead(s, d.leadId)?.id;
  if (d.order?.leadId) return getLead(s, d.order.leadId)?.id;
  if (d.buyerId) { const r = leadOfBuyer(s, d.buyerId); if (r) return r.id; }
  if (d.inquiryId) { const i = s.inquiries.find((x) => x.id === d.inquiryId); if (i?.leadId) return getLead(s, i.leadId)?.id; }
  const oid = d.orderId ?? d.order?.id; if (oid) { const o = s.orders.find((x) => x.id === oid); if (o?.leadId) return getLead(s, o.leadId)?.id; }
  const l = (d as { leadId?: string }).leadId; if (l) return leadOfProspect(s, l)?.id;   // outreach proposals carry the Lead finder's id
  return undefined;
}

/** The furthest stage the evidence supports, and why. */
export function evidence(s: Store, r: LeadRecord, now = Date.now()): { stage: (typeof STAGES)[number]; why: string } {
  const b = r.buyerId ? s.buyers?.[r.buyerId] : undefined, l = r.prospectId ? s.leads.find((x) => x.id === r.prospectId) : undefined;
  const L = linksOf(s, r), orders = s.orders.filter((o) => L.orders.includes(o.id));
  if (orders.length >= 2) return { stage: "repeat", why: `${orders.length} orders (${orders.map((o) => o.id).join(", ")})` };
  const sh = s.shipments.find((x) => L.shipments.includes(x.id) && (x.status === "sailed" || x.status === "arrived"));
  if (sh) return { stage: "shipped", why: `shipment ${sh.id} ${sh.status}` };
  const dp = s.invoices.find((x) => L.invoices.includes(x.id) && x.kind === "DP" && x.paid);
  if (dp) return { stage: "paid", why: `down payment ${dp.id} received` };
  if (orders.length) return { stage: "order", why: `order ${orders[0].id}` };
  if (l?.status === "won") return { stage: "order", why: "marked won on the Lead finder" };
  const deal = b?.deal?.stage;
  if (deal === "sample") return { stage: "sample", why: `the buyer's messages: ${b!.deal!.why}` };
  if (deal === "negotiating") return { stage: "negotiating", why: `the buyer's messages: ${b!.deal!.why}` };
  const q = s.proposals.find((p) => p.action.type === "send_quote" && p.status === "approved" && L.proposals.includes(p.id));
  if (deal === "quoted" || q) return { stage: "quoted", why: q ? `quote ${q.id} approved` : `the conversation: ${b!.deal!.why}` };
  const spec = s.inquiries.find((i) => L.inquiries.includes(i.id) && (i.parsed.productId || i.parsed.category) && (i.parsed.qtyT || i.parsed.container));
  if (spec || deal === "ready") return { stage: "specs_known", why: spec ? `inquiry ${spec.id}: product and ${spec.parsed.qtyT ? "quantity" : "container"} known` : `the buyer's messages: ${b!.deal!.why}` };
  if (l?.status === "rfq") return { stage: "specs_known", why: "asked for a quote (Lead finder)" };
  const th = b?.thread ?? [];
  const replied = th.some((m, i) => m.from === "buyer" && th.slice(0, i).some((x) => x.from === "owner"));
  if (replied || th.filter((m) => m.from === "buyer").length >= 2) return { stage: "engaged", why: replied ? "the buyer answered our message" : "the buyer wrote more than once" };
  if (l?.status === "replied") return { stage: "engaged", why: "replied to outreach (Lead finder)" };
  return { stage: "new", why: "no answer yet" };
}

/** What a stage means for the Lead finder's own status, so outbound leads update themselves too. */
function syncProspect(s: Store, r: LeadRecord) {
  const l = r.prospectId ? s.leads.find((x) => x.id === r.prospectId) : undefined; if (!l) return;
  const want: Lead["status"] | undefined = r.stage === "engaged" ? "replied" : ["specs_known", "quoted", "negotiating", "sample"].includes(r.stage) ? "rfq" : ["order", "paid", "shipped", "repeat"].includes(r.stage) ? "won" : r.stage === "lost" ? "lost" : undefined;
  const rank: Lead["status"][] = ["new", "verified", "contacted", "replied", "rfq", "won"];
  if (want && ((want === "lost" && l.status !== "skip" /* set aside stays set aside */) || (want !== "lost" && rank.indexOf(want) > rank.indexOf(l.status)))) l.status = want;
}

const lastBuyerMsg = (b?: BuyerProfile) => [...(b?.thread ?? [])].reverse().find((m) => m.from === "buyer")?.t;
const lastAny = (b?: BuyerProfile) => b?.thread?.at(-1)?.t ?? b?.lastSeen;

/** Brings every record up to date: creates records for new buyers and prospects, links inquiries and orders, moves stages from evidence,
 *  and proposes "lost" and merges for the owner. Safe to run as often as needed. Returns what it changed. */
export function syncLeads(s: Store, now = Date.now()): { created: string[]; moved: string[]; proposed: string[]; linked: number } {
  const out = { created: [] as string[], moved: [] as string[], proposed: [] as string[], linked: 0 };
  if ((!s.buyers || !Object.keys(s.buyers).length) && (s.orders.length || s.inquiries.length)) rebuildBuyers(s);   // first run on older data: build buyer profiles from history
  for (const b of Object.values(s.buyers ?? {})) if (!leadOfBuyer(s, b.id)) out.created.push(create(s, { origin: "inbound", buyerId: b.id, t: b.firstSeen }).id);
  for (const l of s.leads) if (!leadOfProspect(s, l.id)) out.created.push(create(s, { origin: "outbound", prospectId: l.id, t: l.createdAt }).id);
  // links: inquiries through the buyer they came from, orders through their inquiry, buyer profile or buyer name
  for (const i of s.inquiries) { if (i.leadId && getLead(s, i.leadId)) { i.leadId = getLead(s, i.leadId)!.id; continue; } const r = leadOfBuyer(s, buyerOf(s, i)?.id); if (r) { i.leadId = r.id; out.linked++; } }
  for (const o of s.orders) {
    if (o.leadId && getLead(s, o.leadId)) { o.leadId = getLead(s, o.leadId)!.id; continue; }
    const inq = o.inquiryId ? s.inquiries.find((x) => x.id === o.inquiryId) : undefined;
    const bid = o.buyerId ?? (inq ? buyerOf(s, inq)?.id : undefined) ?? buyerKey({ raw: o.buyer, parsed: { buyerName: o.buyer } as never, source: undefined }).id;
    const r = leadOfBuyer(s, bid) ?? (inq?.leadId ? getLead(s, inq.leadId) : undefined);
    if (r) { o.leadId = r.id; o.buyerId ??= r.buyerId; out.linked++; }
  }
  for (const r of liveRecords(s)) {
    const b = r.buyerId ? s.buyers?.[r.buyerId] : undefined, l = r.prospectId ? s.leads.find((x) => x.id === r.prospectId) : undefined;
    const name = nameOf(b, l); if (name !== r.name && name !== "Unnamed lead") r.name = name; r.product = productOf(b, l) ?? r.product; r.country ??= b?.country ?? l?.country;
    const ev = evidence(s, r, now), lb = lastBuyerMsg(b);
    let moved = false;
    if (b?.doNotContact && r.stage !== "do_not_contact") moved = setStage(s, r, "do_not_contact", "you stopped follow-ups for this buyer", "Lead registry");
    else if (l && !b && (l.status === "lost" || l.status === "skip") && r.stage !== "lost") moved = setStage(s, r, "lost", `marked ${l.status} on the Lead finder`, "Lead registry");
    else if ((r.stage === "quiet" || r.stage === "lost") && ((lb && Date.parse(lb) > Date.parse(r.stageSince)) || idx(ev.stage) > idx(r.lastMain))) {
      const back = idx(ev.stage) >= idx(r.lastMain) ? ev.stage : r.lastMain;
      moved = setStage(s, r, back, idx(ev.stage) > idx(r.lastMain) ? `${ev.why}, after being ${STAGE_NAME[r.stage]}` : `the buyer wrote again after being ${STAGE_NAME[r.stage]}`, "Lead registry");
    } else if (r.stage !== "quiet" && r.stage !== "lost" && r.stage !== "do_not_contact" && idx(ev.stage) > idx(r.stage)) moved = setStage(s, r, ev.stage, ev.why, "Lead registry");
    else if (!(SIDE as readonly string[]).includes(r.stage) && idx(r.stage) <= idx("sample") && b && lastAny(b) && now - Date.parse(lastAny(b)!) > QUIET_DAYS * DAY)
      moved = setStage(s, r, "quiet", `no message either way for ${QUIET_DAYS} days`, "Lead registry", new Date(now).toISOString());
    if (moved) out.moved.push(r.id);
    syncProspect(s, r);
    // "lost" is proposed, never set: the evidence is the conversation or an inquiry marked lost
    const lostWhy = b?.deal?.stage === "lost" ? `the buyer's messages: ${b.deal.why}` : s.inquiries.find((i) => i.leadId === r.id && i.status === "lost") ? "an inquiry of this lead is marked lost" : undefined;
    if (lostWhy && !["lost", "do_not_contact"].includes(r.stage) && idx(r.lastMain) < idx("order") && !s.proposals.some((p) => p.action.type === "lead_status" && (p.action.data as { leadId?: string }).leadId === r.id && (p.status === "pending" || Date.parse(p.decidedAt ?? p.createdAt) > Date.parse(r.stageSince)))) {
      const p = propose(s, { agent: "Lead registry", level: 2, title: `Mark ${r.name} (${r.id}) as lost?`, summary: `Now ${STAGE_NAME[r.stage]}. Why lost: ${lostWhy}. If you reject, it stays ${STAGE_NAME[r.stage]}; a later message from the buyer reopens it anyway.`, action: { type: "lead_status", data: { leadId: r.id, to: "lost", reason: lostWhy } } });
      out.proposed.push(p.id);
    }
  }
  // duplicates: same name and country, or an outbound company that matches an inbound buyer's name
  const live = liveRecords(s);
  for (let i = 0; i < live.length; i++) for (let j = i + 1; j < live.length; j++) {
    const a = live[i], c = live[j]; if (a.buyerId && c.buyerId && a.buyerId === c.buyerId) continue;
    const an = keyName(s, a), cn = keyName(s, c);
    if (!an || !cn || an !== cn || (a.country && c.country && a.country.toLowerCase() !== c.country.toLowerCase())) continue;
    if (s.proposals.some((p) => p.action.type === "lead_merge" && [a.id, c.id].every((x) => [(p.action.data as { keep: string }).keep, (p.action.data as { drop: string }).drop].includes(x)))) continue;
    const [keep, drop] = a.origin === "inbound" || c.origin !== "inbound" ? [a, c] : [c, a];
    const p = propose(s, { agent: "Lead registry", level: 2, title: `Same lead? ${keep.name} (${keep.id}) and ${drop.name} (${drop.id})`, summary: `Both are "${an}"${keep.country ? ` in ${keep.country}` : ""}. Approve to merge ${drop.id} into ${keep.id}: its history and links move over and ${drop.id} points to ${keep.id}. Reject if they are different companies.`, action: { type: "lead_merge", data: { keep: keep.id, drop: drop.id } } });
    out.proposed.push(p.id);
  }
  return out;
}
function keyName(s: Store, r: LeadRecord): string | undefined {
  const b = r.buyerId ? s.buyers?.[r.buyerId] : undefined, l = r.prospectId ? s.leads.find((x) => x.id === r.prospectId) : undefined;
  const n = norm(b?.name && !/^unidentified buyer|^buyer \+/i.test(b.name) ? b.name : l?.companyName ?? "");
  return n.length >= 4 ? n.replace(/\b(llc|ltd|co|company|trading|import|export|inc|sarl|ltd sti|as)\b/g, "").replace(/\s+/g, " ").trim() || undefined : undefined;
}

/** Executes an approved merge: the dropped record's history, note and links move to the kept one. */
export function mergeLeads(s: Store, keepId: string, dropId: string) {
  const keep = getLead(s, keepId), drop = s.leadRecords?.[dropId]; if (!keep || !drop || drop.mergedInto || keep.id === drop.id) return;
  keep.buyerId ??= drop.buyerId; keep.prospectId ??= drop.prospectId; keep.country ??= drop.country;
  keep.history.push({ t: new Date().toISOString(), from: keep.stage, to: keep.stage, reason: `merged ${drop.id} (${drop.name}) into this lead`, by: "owner" });
  if (!keep.note && drop.note) keep.note = drop.note;
  if (idx(drop.lastMain) > idx(keep.lastMain)) keep.lastMain = drop.lastMain;
  for (const i of s.inquiries) if (i.leadId === drop.id) i.leadId = keep.id;
  for (const o of s.orders) if (o.leadId === drop.id) o.leadId = keep.id;
  drop.mergedInto = keep.id; drop.updatedAt = new Date().toISOString();
  audit(s, "owner", "lead.merged", `${drop.id} -> ${keep.id}`);
}

/** Stage changes in a window, newest first. */
export function recentChanges(s: Store, days: number, now = Date.now()) {
  return liveRecords(s).flatMap((r) => r.history.filter((h) => h.from && now - Date.parse(h.t) <= days * DAY).map((h) => ({ r, h })))
    .sort((a, b) => b.h.t.localeCompare(a.h.t));
}
