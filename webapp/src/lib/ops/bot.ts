/** Bot Operasi: the third Telegram bot, for running the business day to day (own token TELEGRAM_OPS_BOT_TOKEN, own pairing on the Settings page).
 *  The content bot handles posts, the Leads bot handles buyer conversations; this one carries everything the owner decides or watches:
 *  By itself:
 *   08:30  the morning briefing (what is urgent today)
 *   17:30  the day report (what happened, what is still open)
 *   at once  an approval card for every new proposal, with Approve and Reject; a large order (3 or more 40ft) asks a second time
 *   at once  Division 7 warnings and critical findings with the diagnosis (critical ones also while muted); a repair card when one fits,
 *            and a minute after an approved repair, whether it worked
 *  On request: /today /approvals /orders /order SO-.. /cash /suppliers /rate /rates <port> /track /vessels /untrack /bl /health /mute <hours> /help
 *  Approving here is the owner's decision, the same as on the Today page (governance.decide). The bot never approves anything itself,
 *  and nothing here sends a message to a buyer or a supplier. Only the paired chat is answered. */
import { load, transact, audit } from "../store";
import { decide } from "../governance";
import { redraftAfterReject } from "../redraft";
import { REJECT_CODES, codeLabel, editableText, candidateRules, decideRule, type RejectCode } from "../feedback";
import { briefing } from "../agents/briefing";
import { receivables, cashGap } from "../agents/finance";
import { shipmentRisk } from "../agents/logistics";
import { aiLog, aiUsage, routingTable, setModelPause } from "../ai/gateway";
import { localClock } from "../routines";
import { UNITS, summary, type Finding, type Verified } from "../agents/reliability";
import { FIXES, type Diagnosis } from "./fixes";
import { urgencyOf } from "../leads/interest";
import { checkReliability } from "./runtime";
import { storeRates, ratesFor, RATE_HELP } from "./rates";
import { makeApi, runPolling, type Api, type BotSlot } from "../telegram-core";
import type { Lead, Proposal, Store } from "../types";
import { canProspect, mailLink, prospect, prospectingNow, type RunReport } from "../sales/run";
import { moneyText, moves } from "../sales/money";
import { markPaid } from "../sales/progress";
import { MARKETS, mailNote } from "../sales/markets";
import { scorecards } from "../agents/goals";
import { weeklyReport, saveReport } from "../platform/report";
import { weekOf } from "../platform/history";
import { BRIEFS } from "../agents/briefs";
import { parseTrack, track, untrack, trackText, parseWatch, watchVessel } from "../agents/vessel";
import { reviewBl, checkText, vesselFromBl } from "../agents/blcheck";
import { startAis, aisKey, aisStatus } from "./ais";

export interface OpsSlot extends BotSlot { mutedUntil?: string; notified?: string[]; lastBrief?: string; lastReport?: string; lastWeekly?: string }
export const WEEKLY_DAY = 5;   // Friday, after the day report
export const BRIEF_AT = "08:30", REPORT_AT = "17:30";
type Btn = { text: string; callback_data: string };
const kb = (rows: Btn[][]) => ({ inline_keyboard: rows });
const usd = (n: number) => `USD ${Math.round(n).toLocaleString("en-US")}`;
export const slot = (s: Store): OpsSlot => s.settings.opsBot ?? {};
const muted = (s: Store, now = Date.now()) => { const m = slot(s).mutedUntil; return !!m && Date.parse(m) > now; };
const mins = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3));
const LEVEL: Record<string, string> = { critical: "CRITICAL", warn: "Warning", info: "Note", ok: "OK" };

// ---- texts (pure, tested)
export function briefText(s: Store): string {
  const items = briefing(s).filter((b) => b.priority <= 2).slice(0, 10);
  const pend = s.proposals.filter((p) => p.status === "pending").length;
  const rel = s.reliability?.findings ? summary(s.reliability.findings) : null;
  const due = Object.values(s.buyers ?? {}).map((b) => ({ b, u: urgencyOf(b, b.interest?.level ?? "none") })).filter((x) => x.u.urgency === "now" || x.u.urgency === "today");
  return [`Good morning. ${s.today}`, pend ? `${pend} proposal(s) wait for you: /approvals` : "Nothing waits for your approval.",
    ...(due.length ? [`Buyers to answer or follow up today: ${due.length} (${due.filter((x) => x.u.urgency === "now").length} now). Leads bot: /waiting, /followups`] : []),
    "", ...(items.length ? items.map((b) => `${b.priority === 1 ? "!" : "-"} ${b.agent}: ${b.text}`) : ["Nothing urgent today."]),
    ...(rel && (rel.critical || rel.warn) ? ["", `System: ${rel.critical} critical, ${rel.warn} warning(s). /health`] : [])].join("\n");
}
export function reportText(s: Store, now = Date.now()): string {
  const day = new Date(now).toISOString().slice(0, 10), today = s.audit.filter((a) => a.t.slice(0, 10) === day);
  const n = (ev: string | RegExp) => today.filter((a) => (typeof ev === "string" ? a.event === ev : ev.test(a.event))).length;
  const u = aiUsage(aiLog().filter((c) => c.t.slice(0, 10) === day));
  const pend = s.proposals.filter((p) => p.status === "pending");
  return [`Day report ${day}`,
    `Inquiries read: ${n("inquiry.parsed")}${n("inquiry.needs_clarification") ? ` (${n("inquiry.needs_clarification")} need clarification)` : ""}`,
    `Buyer messages logged: ${n("buyer.reply") + n("inquiry.parsed")}, your replies logged: ${n("buyer.sent")}`,
    `Decisions: ${n("proposal.approved")} approved, ${n("proposal.rejected")} rejected`,
    `Orders created: ${n("order.created")}`,
    `Freight quotes stored: ${n("freight.added")} message(s)`,
    u.calls ? `Model calls: ${u.calls} (${u.failures} failed), about USD ${u.costUsd.toFixed(2)}` : "Model calls: none",
    `System alerts: ${n("reliability.alert")}`,
    "", pend.length ? `Still open for you: ${pend.length} proposal(s). /approvals` : "Nothing left open for you."].join("\n");
}
export function approvalCard(p: Proposal): { text: string; markup: unknown } {
  const text = [`Approval needed · ${p.agent}`, p.title, "", p.summary, ...(p.detail ? ["", p.detail.slice(0, 1500)] : []), ...(p.large ? ["", "Large order: you will be asked to confirm twice."] : [])].join("\n");
  const row: Btn[] = [{ text: "Approve", callback_data: `ap:${p.id}` }, ...(editableText(p) !== undefined ? [{ text: "Edit", callback_data: `ed:${p.id}` }] : []), { text: "Reject", callback_data: `rj:${p.id}` }];
  return { text: p.redraftOf ? `Redraft of ${p.redraftOf}\n${text}` : text, markup: kb([row]) };
}
export function alertText(f: Finding, d?: Diagnosis, p?: Proposal): string {
  const fix = p?.action.type === "system_fix" ? FIXES.find((x) => x.id === (p.action.data as { fixId?: string }).fixId) : undefined;
  return [`${LEVEL[f.level]} · Division 7, ${f.unit} ${UNITS[f.unit]}`, f.title, d?.byModel ? d.explanation : f.detail, ...(d?.byModel ? [`Likely cause: ${d.cause}`] : []),
    fix ? `Proposed repair: ${fix.title}. The approval card follows; nothing runs until you approve.` : f.suggest ? `Suggested: ${f.suggest}` : ""].filter(Boolean).join("\n");
}
export const verifiedText = (v: Verified) => { const fix = FIXES.find((x) => x.id === v.fixId); return v.ok ? `Fixed · Division 7\n${fix?.title ?? v.fixId} worked: the check is clear now.` : `Not fixed · Division 7\n${fix?.title ?? v.fixId} did not clear it: ${v.title}. It needs you or a developer; /health shows the details.`; };
export function findText(s: Store, r: RunReport): string {
  const kept = r.runs.flatMap((x) => x.kept).map((id) => s.leads.find((l) => l.id === id)).filter((l): l is Lead => !!l).sort((a, b) => b.score - a.score), no = r.runs.flatMap((x) => x.rejected);
  return [r.error ? `The search stopped early: ${r.error}` : `Search done in ${[...new Set(r.runs.map((x) => x.arm.market))].join(" and ") || "no market"}: ${kept.length} new possible buyer(s).`, ...kept.slice(0, 8).map((l) => `${l.score} · ${l.companyName} (${l.type})${l.website ? ` ${l.website}` : ""}`),
    no.length ? `Refused ${no.length}: ${no.slice(0, 4).map((x) => `${x.name} (${x.why})`).join("; ")}` : "", r.drafts ? `${r.drafts} message(s) wait for your approval; the cards follow.` : ""].filter(Boolean).join("\n");
}
export function ordersText(s: Store): string {
  const open = s.orders.filter((o) => o.status !== "closed");
  if (!open.length) return "No open orders.";
  return [`Open orders (${open.length}):`, ...open.slice(0, 15).map((o) => `- ${o.id} ${o.buyer}: ${o.qtyT} t ${o.container}, ${o.status}, PO ${o.poStatus}, ship by ${o.deadline}`), "", "Details: /order SO-..."].join("\n");
}
export function orderText(s: Store, id: string): string {
  const o = s.orders.find((x) => x.id.toLowerCase() === id.trim().toLowerCase()); if (!o) return `No order ${id || "given"}. Send /orders for the list.`;
  const p = s.products.find((x) => x.id === o.productId), sh = s.shipments.find((x) => x.orderId === o.id), inv = s.invoices.filter((i) => i.orderId === o.id);
  const risk = sh ? shipmentRisk(sh, o, s.today) : null;
  return [`${o.id} · ${o.buyer} (${o.country})`, `${p?.name ?? o.productId}, ${o.qtyT} t, ${o.container}, ${o.incoterm} ${o.destination}`, `Status ${o.status}; purchase order ${o.poStatus}; ship by ${o.deadline}`,
    ...(risk ? [`Shipment ${sh!.id}: risk ${risk.level}${risk.reasons[0] ? `, ${risk.reasons[0]}` : ""}`] : ["No shipment booked yet."]),
    ...(inv.length ? ["Invoices:", ...inv.map((i) => `- ${i.id} ${i.kind} ${usd(i.amountUsd)} due ${i.due}${i.paid ? " (paid)" : ""}`)] : [])].join("\n");
}
export function cashText(s: Store): string {
  const r = receivables(s).filter((x) => x.status !== "later"), g = cashGap(s);
  return [r.length ? "Money to collect soon:" : "No invoice overdue or due within 7 days.", ...r.map((x) => `- ${x.invoice.id} ${usd(x.invoice.amountUsd)} ${x.status === "overdue" ? `${-x.daysToDue} days overdue` : `due in ${x.daysToDue} days`}${x.order ? ` (${x.order.buyer})` : ""}`),
    "", g.totalGapUsd > 0 ? `Supplier payments for open orders exceed down payments received by about ${usd(g.totalGapUsd)}.` : "Down payments received cover the supplier payments for open orders."].join("\n");
}
export function suppliersText(s: Store): string {
  return ["Suppliers:", ...s.suppliers.map((x) => `- ${x.name}${x.active ? "" : " (inactive)"}: ${x.categories.join(", ")}, ${x.capacityTPerMonth} t/month, on time ${Math.round(x.reliability * 100)}%, lead ${x.leadDays20ft}/${x.leadDays40ft} days (20ft/40ft)`)].join("\n");
}
export function healthText(s: Store): string {
  const fs_ = s.reliability?.findings ?? [], sm = summary(fs_), shown = fs_.filter((f) => f.level !== "ok");
  const route = routingTable();
  return [`System check ${s.reliability?.lastRun ? s.reliability.lastRun.slice(0, 16).replace("T", " ") : "not run yet"}: ${sm.critical} critical, ${sm.warn} warning(s), ${sm.info} note(s), ${sm.ok} ok`,
    ...shown.slice(0, 10).map((f) => `- ${LEVEL[f.level]} (${f.unit}): ${f.title}`),
    "", "Models by role:", ...route.map((r) => `- ${r.role}: ${r.model ?? "none (rules only)"}${r.provider ? ` at ${r.provider}` : ""}`)].join("\n");
}
export function vesselsText(s: Store, now = Date.now()): string {
  const vs = Object.values(s.vessels ?? {}); const a = aisStatus();
  if (!vs.length) return "No vessel tracked. For an order: /track SO-2402 MV Baltic Star 563012345 BL-123. Any ship: paste its MMSI or IMO, for example 563012345 MV Baltic Star to Mersin.";
  const feed = !aisKey() ? "AIS feed off (no AISSTREAM_API_KEY)." : a.state === "connected" ? `AIS feed connected, ${a.messages} message(s) since ${a.since?.slice(11, 16) ?? "start"} UTC.` : `AIS feed ${a.state}${a.error ? `: ${a.error}` : ""}.`;
  return [feed, "", ...vs.map((v) => trackText(s, v, now))].join("\n\n");
}
export const HELP = ["Bot Operasi", "/today: this morning's briefing", "/approvals: proposals waiting for you, with Approve and Reject", "/money: what earns the most now", "/find, /find Turkey: look for new buyers now", "/paid INV-...: the money of an invoice is in", "/orders, /order SO-...: open orders and one order in detail", "/cash: money to collect and the supplier payment gap", "/suppliers: capacity, lead time, on-time rate", "/rate: store forwarder rates (one lane per line)", "/rates Hamburg: freight estimate and latest quotes for a port", "/health: system check and which model does which job", "/mute 3: quiet for 3 hours (critical alerts still come); /mute 0 to undo", "/model on: end a model pause you approved", "/rules: rules learned from your feedback, to confirm or dismiss", "/goals: each agent's goal and whether it is on track", "/report: the weekly system report now (it also comes by itself on Friday evening)", "/track SO-2402 MV Baltic Star 563012345 BL-123: follow the vessel on AIS once the B/L is out", "Any ship, no order needed: /track MSC AMEERA III, paste its MMSI or IMO, or paste a B/L (even an old one)", "/vessels: where the tracked vessels are; /untrack SO-2402 or /untrack 563012345 to stop", "/bl SO-2402: check the forwarder's B/L draft (paste it after)", "",
  "Reject asks why; the agent learns from it and, where it makes sense, tries once more. Edit lets you send your own version and approves it.", "",
  "System problems come with a diagnosis and, where one exists, a repair card. A repair runs only when you approve it; a minute later you hear whether it worked.", "", `By itself: briefing at ${BRIEF_AT}, day report at ${REPORT_AT}, an approval card for each new proposal, and system alerts.`];

export function createOpsBot(api: Api) {
  let wrongPairs = 0; const denied = new Set<number>(), confirm = new Set<string>(); let rate = false, blFor: string | undefined;
  let why: { id: string; code: RejectCode } | undefined, editing: string | undefined;     // waiting for the owner's words after Reject or Edit
  const send = (chat: number, text: string, markup?: unknown) => api.call("sendMessage", { chat_id: chat, text: text.slice(0, 4000), ...(markup ? { reply_markup: markup } : {}), disable_web_page_preview: true });
  const owner = () => slot(load()).chatId;

  function decideFromChat(chat: number, id: string, d: "approved" | "rejected", second = false) {
    const p = load().proposals.find((x) => x.id === id);
    if (!p) return send(chat, "That proposal is gone.");
    if (p.status !== "pending") return send(chat, `${p.id} was already ${p.status}.`);
    if (d === "approved" && p.large && !second) { confirm.add(id); return send(chat, `${p.title}\n\nLarge order. Did you check the buyer's credit, the supplier's capacity and the down payment?`, kb([[{ text: "Yes, approve", callback_data: `ap2:${id}` }, { text: "Not yet", callback_data: `no:${id}` }]])); }
    try { transact((s) => decide(s, id, d, "owner (Bot Operasi)", { confirmLarge: second })); confirm.delete(id); return send(chat, `${d === "approved" ? "Approved" : "Rejected"}: ${p.title}${d === "approved" && p.action.type === "system_fix" ? "\nRepair started. Division 7 checks again in about a minute and tells you whether it worked." : d === "approved" && /send|publish|follow|reminder/.test(p.action.type) ? "\nNothing was sent: you send it yourself, as on the Today page." : ""}`).then((x) => (d === "approved" ? sendHelp(chat, id) : undefined) ?? x); }
    catch (e) { return send(chat, `Could not record it: ${(e as Error).message}`); }
  }

  /** After an approved outreach message: the text on its own, easy to copy, with a button that opens it in Gmail where a business e-mail is acceptable. */
  function sendHelp(chat: number, id: string) {
    const s = load(), p = s.proposals.find((x) => x.id === id); if (p?.status !== "approved" || p.action.type !== "send_outreach" || !p.detail) return;
    const l = s.leads.find((x) => x.id === (p.action.data as { leadId?: string }).leadId); if (!l) return; const url = mailLink(l, p.detail, 1900);
    return send(chat, `${p.detail.replace(/^Subject:.*\n+/, "")}\n\n${"-".repeat(12)}\n${url ? `To ${l.email}.${url.includes("&body=") ? "" : " The button fills in address and subject; paste the text above."}` : `${mailNote(l.country)} ${l.website ?? l.linkedinUrl ?? ""}`}`, url ? kb([[{ text: "Open in Gmail", url } as unknown as Btn]]) : undefined);
  }
  function askWhy(chat: number, id: string) {
    const p = load().proposals.find((x) => x.id === id); if (!p) return send(chat, "That proposal is gone."); if (p.status !== "pending") return send(chat, `${p.id} was already ${p.status}.`);
    const b = REJECT_CODES.map((c) => ({ text: c.label, callback_data: `rc:${c.id}:${id}` }));
    return send(chat, `Why not? ${p.title}\nThe agent learns from your reason${editableText(p) !== undefined ? " and tries once more" : ""}.`, kb([b.slice(0, 3), b.slice(3)]));
  }
  async function rejectWith(chat: number, id: string, code: RejectCode, text?: string) {
    why = undefined;
    const p = load().proposals.find((x) => x.id === id); if (!p) return send(chat, "That proposal is gone."); if (p.status !== "pending") return send(chat, `${p.id} was already ${p.status}.`);
    try { transact((s) => decide(s, id, "rejected", "owner (Bot Operasi)", { reason: { code, text } })); } catch (e) { return send(chat, `Could not record it: ${(e as Error).message}`); }
    await send(chat, `Rejected: ${p.title}\nReason: ${codeLabel(code)}${text ? `, "${text}"` : ""}`);
    const r = await redraftAfterReject(id);
    if (!r.proposal) return send(chat, r.note);
    transact((x) => { x.settings.opsBot = { ...slot(x), notified: [...(slot(x).notified ?? []), r.proposal!.id].slice(-300) }; });
    const c = approvalCard(r.proposal); return send(chat, c.text, c.markup);
  }
  function approveEdited(chat: number, id: string, text: string) {
    editing = undefined;
    const p = load().proposals.find((x) => x.id === id); if (!p) return send(chat, "That proposal is gone."); if (p.status !== "pending") return send(chat, `${p.id} was already ${p.status}.`);
    try { transact((s) => decide(s, id, "approved", "owner (Bot Operasi)", { editedText: text })); } catch (e) { return send(chat, `Could not record it: ${(e as Error).message}`); }
    return send(chat, `Approved your version: ${p.title}\nYour changes are noted for the ${p.agent}. Nothing was sent: you send it yourself.`).then((x) => sendHelp(chat, id) ?? x);
  }
  async function rulesText(chat: number) {
    const c = candidateRules(load()); if (!c.length) return send(chat, "No new rules. A rule is suggested when the same reason or the same edit shows up twice.");
    if (c.length > 5) await send(chat, `${c.length} rules wait; the newest 5 follow. All are on the Agent feedback page.`);
    for (const r of [...c].reverse().slice(0, 5)) await send(chat, `${r.agent}\n${r.rule}\n${r.basis}`, kb([[{ text: "Use this rule", callback_data: `ru:a:${r.id}` }, { text: "Dismiss", callback_data: `ru:d:${r.id}` }]]));
  }

  function watchFromChat(chat: number, text: string, fromBl?: { vessel?: string; imo?: string; dest?: string; blNo?: string }) {
    const a = fromBl ?? parseWatch(text); if ("error" in a) return send(chat, a.error);
    if (!a.vessel && !("mmsi" in a && a.mmsi) && !a.imo) return send(chat, "No vessel name or IMO found in that text. Send the vessel name, MMSI or IMO instead.");
    try {
      const v = transact((x) => watchVessel(x, a, "owner (Bot Operasi)")); if (aisKey()) startAis();
      return send(chat, [...(fromBl ? [`From the B/L${fromBl.blNo ? ` ${fromBl.blNo}` : ""}: vessel ${fromBl.vessel ?? "?"}${fromBl.imo ? `, IMO ${fromBl.imo}` : ""}${fromBl.dest ? `, to ${fromBl.dest}` : ""}. (An old B/L is fine: the ship keeps its name and numbers.)`] : []),
        `Watching ${v.vessel}${v.dest ? ` to ${v.dest}` : ""}. No order is linked, so there are no milestone cards: /vessels shows where it is.`,
        !v.mmsi ? (aisKey() ? `Looking for its MMSI: ships broadcast their name and IMO every few minutes, so I listen for ${v.imo ? `IMO ${v.imo}` : `"${v.seek?.name}"`} for up to 30 minutes. This works when the ship is within range of land receivers.` : "AIS needs the MMSI, which I can find from the ship's own broadcast once AISSTREAM_API_KEY is set in webapp/.env. Or send the MMSI if you have it.")
          : aisKey() ? "The first position usually comes within minutes near the coast; in the open ocean it can take longer." : "The AIS feed is off: put AISSTREAM_API_KEY in webapp/.env and restart.",
        `Stop with /untrack ${v.mmsi ?? v.imo ?? v.vessel}.`].join("\n"));
    } catch (e) { return send(chat, (e as Error).message); }
  }
  function checkBlFromChat(chat: number, id: string, text: string) {
    try { const c = transact((x) => reviewBl(x, id, text, "owner (Bot Operasi)")); return send(chat, `${checkText(c)}\nThe card follows: ${c.accept ? "approve to mark the B/L as done" : "edit the correction request if you like, approve, then send it to the forwarder yourself"}.`); }
    catch (e) { return send(chat, (e as Error).message); }
  }

  async function handle(u: any) {
    const msg = u.message, cb = u.callback_query, chat: number | undefined = msg?.chat?.id ?? cb?.message?.chat?.id; if (!chat) return;
    const text: string = (msg?.text ?? "").trim();
    if (/^\/pair\b/.test(text)) {
      const code = text.split(/\s+/)[1] ?? "", want = slot(load()).pairCode;
      if (want && code === want && wrongPairs < 5) {
        const waiting = transact((s) => { const pend = s.proposals.filter((p) => p.status === "pending").map((p) => p.id); s.settings.opsBot = { chatId: chat, pairedAt: new Date().toISOString(), notified: pend.slice(0, 300) }; audit(s, "owner", "opsbot.paired", `chat ${chat}`); return pend.length; });
        wrongPairs = 0; return send(chat, `Paired. Briefing at ${BRIEF_AT}, day report at ${REPORT_AT}, a card for each new proposal, and system alerts.${waiting ? ` ${waiting} older proposal(s) already wait: /approvals.` : ""} /help lists the commands.`);
      }
      wrongPairs++; transact((s) => { audit(s, "ops bot", "bot.pair_failed", `wrong code from chat ${chat}`); if (wrongPairs >= 5) s.settings.opsBot = { ...slot(s), pairCode: undefined }; });
      return send(chat, "That code is wrong or expired. Make a new one on the Settings page.");
    }
    if (chat !== owner()) { if (!denied.has(chat)) { denied.add(chat); await send(chat, "This is a private bot."); } return; }
    if (cb) {
      await api.call("answerCallbackQuery", { callback_query_id: cb.id }).catch(() => undefined);
      const data: string = cb.data ?? "", id = data.slice(data.indexOf(":") + 1);
      if (data.startsWith("ap:")) return decideFromChat(chat, id, "approved");
      if (data.startsWith("ap2:")) return confirm.has(id) ? decideFromChat(chat, id, "approved", true) : send(chat, "Tap Approve on the card again.");
      if (data.startsWith("rj:")) return askWhy(chat, id);
      if (data.startsWith("rc:")) {
        const [, code, pid] = data.split(":") as [string, RejectCode, string];
        if (code === "timing") return rejectWith(chat, pid, code);
        why = { id: pid, code }; editing = undefined;
        return send(chat, `${codeLabel(code)}. In a few words, what was wrong? (It helps the redraft.)`, kb([[{ text: "Skip", callback_data: `rs:${pid}` }]]));
      }
      if (data.startsWith("rs:")) return why?.id === id ? rejectWith(chat, id, why.code) : send(chat, "Tap Reject on the card again.");
      if (data.startsWith("ed:")) {
        const p = load().proposals.find((x) => x.id === id); const t = p ? editableText(p) : undefined;
        if (!p || t === undefined) return send(chat, "That one cannot be edited here.");
        editing = id; why = undefined;
        await send(chat, "Send your corrected version as one message. I approve it as you write it. Here is the current text to copy:");
        return send(chat, t);
      }
      if (data.startsWith("ru:")) { const [, d, rid] = data.split(":"); try { const r = transact((s) => decideRule(s, rid, d === "a" ? "active" : "dismissed", "owner (Bot Operasi)")); return send(chat, d === "a" ? `Confirmed for the ${r.agent}: ${r.rule}` : "Dismissed."); } catch (e) { return send(chat, (e as Error).message); } }
      if (data.startsWith("no:")) { confirm.delete(id); return send(chat, "Left pending. It stays on Today and in /approvals."); }
      return;
    }
    if (text && !text.startsWith("/") && why) return rejectWith(chat, why.id, why.code, text.slice(0, 600));
    if (text && !text.startsWith("/") && editing) return approveEdited(chat, editing, text);
    if (text && !text.startsWith("/") && blFor) { const id = blFor; blFor = undefined; return checkBlFromChat(chat, id, text); }
    if (text && !text.startsWith("/") && /^(imo|mmsi)?:?\s*(\d{7}|\d{9})\b/i.test(text) && !rate) return watchFromChat(chat, text);   // a vessel number pasted on its own
    if (text && !text.startsWith("/") && !rate && text.includes("\n") && /bill of lading|\bb\s*\/\s*l\b|port of discharge/i.test(text)) return watchFromChat(chat, text, vesselFromBl(text));   // a B/L pasted with no order
    if (text && !text.startsWith("/")) { if (rate) { rate = false; return send(chat, await storeRates(text, "Bot Operasi")); } return send(chat, "Send a command. /help lists them."); }
    const cmd = text.split(/\s+/)[0].toLowerCase().replace(/@\w+$/, ""), arg = text.slice(text.split(/\s+/)[0].length).trim(); rate = false; blFor = undefined; why = undefined; editing = undefined;
    const s = load();
    if (cmd === "/today") return send(chat, briefText(s));
    if (cmd === "/approvals") {
      const pend = s.proposals.filter((p) => p.status === "pending"), worth = new Map(moves(s).filter((m) => m.ready).map((m) => [m.ready!, m.usd])), best = [...pend].reverse().sort((a, b) => (worth.get(b.id) ?? 0) - (worth.get(a.id) ?? 0)); if (!pend.length) return send(chat, "Nothing waits for your approval.");
      await send(chat, `${pend.length} proposal(s) wait for you${pend.length > 5 ? "; the 5 that are worth the most follow, the rest are on Today" : ""}.`);
      for (const p of best.slice(0, 5)) { const c = approvalCard(p); await send(chat, c.text, c.markup); }
      return;
    }
    if (cmd === "/rules") return rulesText(chat);
    if (cmd === "/report") { const rep = await weeklyReport(s); transact((x) => saveReport(x, rep)); return send(chat, `Weekly system report\n\n${rep.text}`); }
    if (cmd === "/goals") {
      const c = scorecards(s, BRIEFS), mark = { ok: "on goal", watch: "watch", off: "OFF GOAL", no_data: "not enough data" } as const;
      return send(chat, ["Agent goals (details on the Agent goals and feedback page):", ...c.map((x) => `${mark[x.status]}: ${x.agent}. ${x.goal.goal}${x.status === "off" || x.status === "watch" ? `\n   ${x.scores.filter((m) => m.status === "off" || m.status === "watch").map((m) => `${m.label} ${m.shown}, target ${m.target}`).join("; ")}` : ""}`)].join("\n"));
    }
    if (cmd === "/money") return send(chat, moneyText(s));
    if (cmd === "/paid") {
      if (!arg) { const u = receivables(s); return send(chat, u.length ? `Which invoice? For example /paid ${u[0].invoice.id}\n${u.slice(0, 10).map((r) => `${r.invoice.id}: ${usd(r.invoice.amountUsd)}, ${r.order?.buyer ?? "?"}, due ${r.invoice.due}`).join("\n")}` : "No unpaid invoices."); }
      try { return send(chat, transact((x) => markPaid(x, arg, "owner (Bot Operasi)"))); } catch (e) { return send(chat, (e as Error).message); }
    }
    if (cmd === "/find") {                                    // look for buyers now; /find Turkey looks there
      if (!canProspect()) return send(chat, "Finding buyers needs your plan: AI_PROVIDER=plan in webapp/.env, then npm run doctor.");
      if (prospectingNow()) return send(chat, "A search is already running.");
      const m = arg ? MARKETS.find((x) => x.name.toLowerCase().startsWith(arg.toLowerCase())) : undefined; if (arg && !m) return send(chat, `I do not know that market. Choose one of: ${MARKETS.map((x) => x.name).join(", ")}.`);
      void prospect("owner (Bot Operasi)", {}, { markets: m ? [m.name] : undefined }).then((r) => send(chat, findText(load(), r))).catch((e) => send(chat, `The search stopped: ${(e as Error).message}`)).catch(() => undefined);
      return send(chat, `Looking for buyers${m ? ` in ${m.name}` : ""}. It takes one to four minutes; I write when it is done.`);
    }
    if (cmd === "/orders") return send(chat, ordersText(s));
    if (cmd === "/order") return send(chat, orderText(s, arg));
    if (cmd === "/cash") return send(chat, cashText(s));
    if (cmd === "/suppliers") return send(chat, suppliersText(s));
    if (cmd === "/rate") { if (arg) return send(chat, await storeRates(arg, "Bot Operasi")); rate = true; return send(chat, RATE_HELP); }
    if (cmd === "/rates") return send(chat, ratesFor(arg));
    if (cmd === "/track") {
      if (!arg) return send(chat, vesselsText(s));
      if (!/^so-\d+/i.test(arg)) return watchFromChat(chat, arg);
      const a = parseTrack(arg); if ("error" in a) return send(chat, a.error);
      try { const v = transact((x) => track(x, a, "owner (Bot Operasi)")); if (aisKey()) startAis(); return send(chat, [`Tracking ${v.vessel} for ${v.orderId}.`, !v.mmsi ? "AIS follows ships by MMSI: look it up once from the IMO on a public vessel site and /track again with it." : aisKey() ? "Positions come in as the ship reports them. /vessels shows where it is." : "The AIS feed is off: put AISSTREAM_API_KEY in webapp/.env and restart. The vessel is saved meanwhile.", "Milestones (departed, through Suez or round the Cape, near, arrived) come as cards: you approve the status and send the buyer update yourself."].join("\n")); }
      catch (e) { return send(chat, (e as Error).message); }
    }
    if (cmd === "/vessels") return send(chat, vesselsText(s));
    if (cmd === "/untrack") return send(chat, transact((x) => untrack(x, arg, "owner (Bot Operasi)")) ? `Stopped tracking ${arg.toUpperCase()}.` : `${arg || "That order"} is not tracked.`);
    if (cmd === "/bl") {
      const id = arg.split(/\s+/)[0]; if (!id) return send(chat, "Which order? /bl SO-2402, then paste the B/L draft.");
      const body = arg.slice(id.length).trim(); if (body) return checkBlFromChat(chat, id, body);
      blFor = id.toUpperCase(); return send(chat, `Paste the B/L draft for ${blFor} as one message (the text, copied from the forwarder's email or PDF).`);
    }
    if (cmd === "/health") { await checkReliability({ force: true }); return send(chat, healthText(load())); }
    if (cmd === "/model") {
      if (arg.toLowerCase() !== "on") return send(chat, load().settings.aiPausedUntil ? `The model is paused until ${load().settings.aiPausedUntil!.slice(0, 16).replace("T", " ")} UTC. /model on turns it back on.` : "The model is not paused.");
      transact((x) => { x.settings.aiPausedUntil = undefined; audit(x, "owner (Bot Operasi)", "model.resumed", "model pause lifted"); }); setModelPause(null);
      return send(chat, "Model on again.");
    }
    if (cmd === "/mute") {
      const h = arg ? Number(arg) : 2; if (!(h >= 0 && h <= 24)) return send(chat, "Between 0 and 24 hours, for example /mute 3.");
      transact((x) => { x.settings.opsBot = { ...slot(x), mutedUntil: h ? new Date(Date.now() + h * 3600000).toISOString() : undefined }; });
      return send(chat, h ? `Quiet for ${h} hour(s). Critical alerts still come. Approval cards arrive when the quiet time ends.` : "Not muted.");
    }
    return send(chat, HELP.join("\n"));
  }

  /** Runs every scheduler tick (30 s): Division 7 checks, then whatever is due to be sent. */
  async function tick(now = Date.now()) {
    const r = await checkReliability({ now });
    const s = load(), chat = slot(s).chatId; if (!chat) return;
    const quiet = muted(s, now), c = localClock(now, new Date(now).getTimezoneOffset());
    const cardsNow = r.fresh.filter((x) => x.proposal && (x.f.level === "critical" || !quiet)).map((x) => x.proposal!.id);
    if (cardsNow.length) transact((x) => { x.settings.opsBot = { ...slot(x), notified: [...(slot(x).notified ?? []), ...cardsNow].slice(-300) }; });
    for (const x of r.fresh) if (x.f.level === "critical" || !quiet) {
      await send(chat, alertText(x.f, x.d, x.proposal)).catch(() => undefined);
      if (x.proposal) { const card = approvalCard(x.proposal); await send(chat, card.text, card.markup).catch(() => undefined); }   // the repair card right under its alert, also while muted for critical ones
    }
    for (const v of r.verified) await send(chat, verifiedText(v)).catch(() => undefined);
    if (quiet) return;
    if (c.minutes >= mins(BRIEF_AT) && c.minutes < mins(REPORT_AT) && slot(s).lastBrief !== c.date) { transact((x) => { x.settings.opsBot = { ...slot(x), lastBrief: c.date }; }); await send(chat, briefText(load())).catch(() => undefined); }
    if (c.minutes >= mins(REPORT_AT) && slot(s).lastReport !== c.date) { transact((x) => { x.settings.opsBot = { ...slot(x), lastReport: c.date }; }); await send(chat, reportText(load(), now)).catch(() => undefined); }
    const wk = weekOf(c.date);
    if (new Date(c.date + "T00:00:00Z").getUTCDay() === WEEKLY_DAY && c.minutes >= mins(REPORT_AT) && slot(s).lastWeekly !== wk) {
      transact((x) => { x.settings.opsBot = { ...slot(x), lastWeekly: wk }; });
      const rep = await weeklyReport(load(), { now }); transact((x) => saveReport(x, rep));
      await send(chat, `Weekly system report\n\n${rep.text}\n\nAlso on the Evaluation page.`).catch(() => undefined);
    }
    const seen = new Set(slot(load()).notified ?? []), night = c.minutes < 7 * 60 || c.minutes >= 21 * 60, fresh2 = load().proposals.filter((p) => p.status === "pending" && !seen.has(p.id) && !(night && p.action.type === "send_outreach")).reverse();   // the nightly search works while he sleeps: its cards wait for the morning
    if (!fresh2.length) return;
    transact((x) => { const all = [...(slot(x).notified ?? []), ...fresh2.map((p) => p.id)]; x.settings.opsBot = { ...slot(x), notified: all.slice(-300) }; });
    for (const p of fresh2.slice(0, 5)) { const card = approvalCard(p); await send(chat, card.text, card.markup).catch(() => undefined); }
    if (fresh2.length > 5) await send(chat, `${fresh2.length - 5} more proposal(s) are on Today. /approvals shows the five worth the most.`).catch(() => undefined);
  }
  return { handle, tick };
}

const g = globalThis as unknown as { __opsBot?: ReturnType<typeof createOpsBot> };
/** Starts Bot Operasi once per server process (only when TELEGRAM_OPS_BOT_TOKEN is set). */
export function startOpsBot() {
  const api = makeApi(process.env.TELEGRAM_OPS_BOT_TOKEN!), bot = (g.__opsBot ??= createOpsBot(api));
  return runPolling("ops", api, bot.handle, () => slot(load()).offset, (offset) => transact((s) => { if (s.settings.opsBot?.chatId) s.settings.opsBot = { ...s.settings.opsBot, offset }; }));
}
/** Called by the scheduler: always runs the Division 7 checks; sends only when Bot Operasi is running and paired. */
export async function opsTick(now = Date.now()) { if (g.__opsBot) return g.__opsBot.tick(now); await checkReliability({ now }); }
