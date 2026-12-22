/** The Leads bot: a second Telegram bot, separate from the content bot (own token TELEGRAM_LEADS_BOT_TOKEN, own pairing on the Customers page).
 *  It is where the owner keeps the WhatsApp and email conversations with buyers in step with the app:
 *   /lead <number> <message>   first message from a buyer (the number decides who it is)
 *   /in B-005 <message>        the buyer wrote again
 *   /sent B-005 <message>      what you sent the buyer
 *   /write B-005 <what to say> your words, put into the buyer's language (needs a language model)
 *   /read B-005                the bot's read of the whole conversation: the buyer's stance and evidence, order specs known and missing, goal, what to avoid
 *   /buyer B-005, /waiting, /followups, /stop B-005, /resume B-005, /rate (only while Bot Operasi is not set up; then rates go there)
 *  Before any suggested reply the bot thinks the conversation through first (think.ts) and the draft follows that read.
 *  Replying (Telegram "reply") to a buyer card with text asks whether it is from the buyer, what you sent, or something to translate.
 *  Only the paired chat is answered. Replies show the masked number only. Nothing is sent to a buyer except when the owner taps
 *  "Send on WhatsApp" under a draft (Cloud API set up, within 24 hours of the buyer's last message; leads/wa-flow.ts). */
import { load, transact, transactAsync, audit } from "../store";
import { logLeadMessage, logKnownBuyerMessage, findByCode, type LeadResult } from "../agents/leadin";
import { followUpCandidates, runFollowUps } from "../agents/followup";
import { CATEGORY_LABEL } from "../agents/rfq";
import { normalisePhone } from "../contacts";
import { addOwnerMessage, statusLine, awaitingOwner, dealOf, STAGE_LABEL, blanksIn } from "./conversation";
import { urgencyOf, inquiriesOf } from "./interest";
import { situationsFor, PLAYS, checkDraft, loadFacts } from "./playbook";
import { thinkThrough, readLines, type Read } from "./think";
import { assistReply, type Assist } from "./assist";
import { fillDraft } from "./fill";
import { PRODUCT_CHOICES } from "./read";
import { clarifyInquiry } from "../agents/intake";
import { storeRates, RATE_HELP } from "../ops/rates";
import { makeApi, runPolling, type Api, type BotSlot } from "../telegram-core";
import type { BuyerProfile, Store } from "../types";
import { recordSent, type Feedback } from "../feedback";
import { findLead, linksOf, setNote, leadOfBuyer, STAGE_NAME } from "../agents/registry";
import { canSend, windowLeftH, notifyOwner } from "../whatsapp";
import { sendApproved, lastBuyerAt, noteAfterCall } from "./wa-flow";

type Btn = { text: string; callback_data: string };
const kb = (rows: Btn[][]) => ({ inline_keyboard: rows });
export const slot = (s: Store): BotSlot => s.settings.leadsBot ?? {};
const label = (b: BuyerProfile | undefined, masked?: string) => !b ? `new buyer · ${masked ?? ""}` : `${b.code}${b.name && !/^Buyer B-\d+$/.test(b.name) ? ` ${b.name}` : ""}${b.country ? ` · ${b.country}` : ""} · ${b.phone?.masked ?? masked ?? "no number"}`;

/** "/lead +961 3 123 456 We need ..." -> number and message. The number may be on its own line or at the start. */
export function splitLead(arg: string): { phone?: string; text: string } {
  const m = arg.match(/^\s*((?:\+|00)?\d[\d\s().-]{6,22}\d)\s*(?:\n|$|[:,-]\s|\s(?=\D))/);
  if (m && normalisePhone(m[1]).ok) return { phone: m[1].trim(), text: arg.slice(m[0].length).trim() };
  return { text: arg.trim() };
}
/** "B-005 rest of text" -> code and text. */
export function splitCode(arg: string): { code?: string; text: string } { const m = arg.match(/^\s*(B-\d{3,})\b[\s:,-]*/i); return m ? { code: m[1].toUpperCase(), text: arg.slice(m[0].length).trim() } : { text: arg.trim() }; }

function assistLines(a: Assist): string[] {
  if (!a.usedModel && !a.english) return a.note ? [`(${a.note})`] : [];
  const out: string[] = [];
  if (a.english) out.push("", `In English${a.lang ? ` (from ${a.lang})` : ""}: ${a.english}`);
  if (a.ok && a.draft) { out.push("", `Suggested reply${a.lang ? ` (${a.lang})` : ""}:`, a.draft, "", `Meaning: ${a.meaning}`); if (a.filled?.length) out.push(`Filled from your figures: ${a.filled.join("; ")}`); if (a.decide?.length) out.push(`You decide: ${a.decide.join("; ")}`); if (a.warnings?.length) out.push(`Check before sending: ${a.warnings.join("; ")}`); }
  else if (a.note) out.push("", a.note);
  return out;
}

function clarifyLines(c: import("../types").Inquiry["clarify"]): string[] {
  if (!c?.needed) return [];
  return [`NEEDS CLARIFICATION (missing ${c.missing.join(", ")}): no quote until this is known.`,
    ...(c.questions.length ? [`Ask (${c.lang ?? "buyer's language"}): ${c.questions.join(" ")}`, `Meaning: ${c.questionsEn.join(" ")}`] : c.questionsEn.length ? [`Ask: ${c.questionsEn.join(" ")}`] : []),
    c.missing.includes("product") ? "If you know the product, tap it below." : ""];
}
/** Your playbook for what the buyer just wrote (works without a model). */
export function playLines(b: import("../types").BuyerProfile): string[] {
  const sit = situationsFor(b, inquiriesOf(load(), b)); if (!sit.length) return [];
  return ["", "How you handle this:", ...sit.flatMap((x) => [`${PLAYS[x].title}:`, ...PLAYS[x].how.map((h) => `- ${h}`)])];
}
export const sitOf = (b: import("../types").BuyerProfile) => situationsFor(b, inquiriesOf(load(), b));
/** Think the conversation through first (thinker model if connected, otherwise rules). */
export const readOf = (b: import("../types").BuyerProfile, ownerAsk?: string) => thinkThrough(b, inquiriesOf(load(), b), { ownerAsk }).catch(() => undefined);
/** The card the bot sends after a buyer message. */
export function buyerCard(r: Exclude<LeadResult, { kind: "duplicate" | "error" }>, a?: Assist, read?: Read): string {
  const b = r.buyer, head = r.kind === "inquiry"
    ? [`${label(b, r.masked)}${r.isNew ? " (new buyer)" : r.matchedByName ? " (known buyer, matched by name; number added)" : ""}`,
      `Inquiry ${r.inquiry.id}: ${r.inquiry.parsed.category ? CATEGORY_LABEL[r.inquiry.parsed.category] : "product ?"}${r.inquiry.parsed.qtyT !== null ? `, ${r.inquiry.parsed.qtyT} t` : ""}${r.inquiry.parsed.destination ?? r.inquiry.parsed.country ? `, ${r.inquiry.parsed.destination ?? r.inquiry.parsed.country}` : ""}${r.inquiry.parsed.incoterm ? `, ${r.inquiry.parsed.incoterm}` : ""}`,
      r.inquiry.parsed.missing.length ? `Missing: ${r.inquiry.parsed.missing.join(", ")}` : "",
      ...(r.inquiry.ai?.flags ?? []).map((f) => `Flag: ${f}`),
      ...clarifyLines(r.inquiry.clarify)]
    : [`${label(b, r.masked)}: buyer wrote`, ...(r.model?.kind === "unclear" ? ["Unclear message: the model could not tell what the buyer wants.", ...(r.model.questions?.length ? [`Ask (${r.model.lang ?? "buyer's language"}): ${r.model.questions.join(" ")}`, `Meaning: ${r.model.questionsEn!.join(" ")}`] : [])] : [])];
  const en = !a?.english && r.model?.english && r.model.lang && !/^english$/i.test(r.model.lang) ? [`In English (from ${r.model.lang}): ${r.model.english}`] : [];
  return [...head.filter(Boolean), ...en,
    r.read.signals.length ? `Read: ${r.read.signals.join("; ")}` : "Read: no buying signal in this message",
    r.read.stage ? `Stage: ${STAGE_LABEL[r.read.stage.from]} → ${STAGE_LABEL[r.read.stage.to]}` : "",
    r.read.stopped ? "The buyer asked not to be contacted: follow-ups are stopped." : "",
    `Now: ${statusLine(b)}`,
    ...((lr) => lr ? [`Lead ${lr.id}: ${STAGE_NAME[lr.stage]}${lr.note ? ` · your note: ${lr.note.text}` : ""}`] : [])(leadOfBuyer(load(), b.id)),
    ...(read ? readLines(read) : []),
    ...playLines(b),
    ...(a ? assistLines(a) : []),
    "", a?.ok && a.draft && blanksIn(a.draft).length ? `Fill ${blanksIn(a.draft).join(", ")} when you send it, then log what you sent: /sent ${r.buyer.code} ...` : "Nothing was sent to the buyer. When you answer, log it with \"I sent the suggestion\" or /sent."].filter((x, i, l) => x !== "" || (i > 0 && l[i - 1] !== "")).join("\n");
}

interface St { lead?: { phone?: string }; rate?: boolean; compose?: string; pending?: { code: string; text: string }; lastReply?: { phone?: string; code?: string; text: string }; drafts: Record<string, string>; denied?: boolean }

export function createLeadsBot(api: Api, opts: { assist?: typeof assistReply } = {}) {
  const draftOnly = opts.assist ?? assistReply;
  const assist: typeof assistReply = async (b, settings, o) => fillDraft(load(), b, await draftOnly(b, settings, o));       // the owner's own prices and freight go into the blanks
  const chats = new Map<number, St>(); let wrongPairs = 0;
  const send = (chat: number, text: string, markup?: unknown) => api.call("sendMessage", { chat_id: chat, text: text.slice(0, 4000), ...(markup ? { reply_markup: markup } : {}), disable_web_page_preview: true });
  const owner = () => slot(load()).chatId;
  const remember = (buyerId: string, text: string) => transact((s) => { const x = s.buyers?.[buyerId]; if (x) x.suggestion = { t: new Date().toISOString(), text }; });
  const waBtn = (b: BuyerProfile, ok: boolean): Btn[] => ok && canSend() && b.phone?.enc && !b.doNotContact && windowLeftH(lastBuyerAt(b)) > 0 ? [{ text: "Send on WhatsApp", callback_data: `wa:${b.id}` }] : [];
  const cardButtons = (b: BuyerProfile, hasDraft: boolean, reply: boolean): Btn[][] => [
    ...(hasDraft && waBtn(b, true).length ? [waBtn(b, true)] : []),
    [...(hasDraft ? [{ text: "I sent the suggestion", callback_data: `sent:${b.id}` }] : []), { text: "Write my reply", callback_data: `own:${b.id}` }],
    [...(reply ? [{ text: "It is a new inquiry", callback_data: "asinq" }] : []), { text: b.doNotContact ? "Follow-ups are stopped" : "Stop follow-ups", callback_data: `dnc:${b.id}` }]];

  async function afterBuyer(chat: number, st: St, r: LeadResult, note?: string) {
    if (r.kind === "error") return send(chat, r.error);
    if (r.kind === "duplicate") return send(chat, `Already logged: this message from ${label(r.buyer, r.masked)} is on file. Nothing changed.`);
    const fresh = load().buyers?.[r.buyer.id] ?? r.buyer, read = r.buyer.doNotContact && r.read.stopped ? undefined : await readOf(fresh);   // think first, then draft
    const a = r.buyer.doNotContact && r.read.stopped ? undefined : await assist(fresh, load().settings, { situations: sitOf(fresh), read }).catch(() => undefined);
    if (a?.ok && a.draft) { st.drafts[r.buyer.id] = a.draft; remember(r.buyer.id, a.draft); } else delete st.drafts[r.buyer.id];
    st.lastReply = r.kind === "reply" ? { code: r.buyer.code, text: r.text } : undefined;
    const rows = cardButtons(r.buyer, !!(a?.ok && a.draft && !blanksIn(a.draft).length), r.kind === "reply");
    if (r.kind === "inquiry" && r.inquiry.clarify?.missing.includes("product")) rows.unshift(PRODUCT_CHOICES.map((c) => ({ text: c.label, callback_data: `cp:${r.inquiry.id}:${c.category}` })));
    return send(chat, `${note ? `${note}\n\n` : ""}${buyerCard(r, a, read)}`, kb(rows));
  }
  /** A buyer message that came in through the WhatsApp webhook: the same card as a pasted one, sent to the paired chat. */
  async function push(r: Exclude<LeadResult, { kind: "duplicate" | "error" }>, note?: string) {
    const chat = owner(); if (!chat) return notifyOwner(`WhatsApp: ${r.buyer.code} wrote${note ? `. ${note}` : ""} (pair the Leads bot to get cards)`);
    const st: St = chats.get(chat) ?? { drafts: {} }; chats.set(chat, st);
    return afterBuyer(chat, st, r, `On WhatsApp${note ? `: ${note}` : ""}`);
  }
  const runLead = async (chat: number, st: St, phone: string, text: string, force?: "inquiry" | "reply") => { st.lead = undefined; try { return afterBuyer(chat, st, await transactAsync((s) => logLeadMessage(s, phone, text, { channel: "whatsapp", force }))); } catch (e) { return send(chat, `Could not log it: ${(e as Error).message}`); } };
  const runIn = async (chat: number, st: St, code: string, text: string, force?: "inquiry" | "reply") => { try { return afterBuyer(chat, st, await transactAsync((s) => logKnownBuyerMessage(s, code, text, { force }))); } catch (e) { return send(chat, `Could not log it: ${(e as Error).message}`); } };

  function runSent(chat: number, st: St, code: string, text: string) {
    const blanks = blanksIn(text); if (blanks.length) return send(chat, `That still has ${blanks.join(", ")}. Paste the message as you actually sent it.`);
    let fb: Feedback | null = null;
    const b = transact((s) => { const x = findByCode(s, code); if (!x) return null; addOwnerMessage(s, x, text); fb = recordSent(s, x.id, text); return x; });
    if (!b) return send(chat, `No buyer ${code}.`);
    const f = fb as Feedback | null, noted = f?.kind === "sent_diff" ? (f.similarity! >= 0.3 ? "Your changes to the suggestion are noted; the Reply assistant learns from them." : "You wrote your own reply; it is kept as an example for the Reply assistant.") : "";
    delete st.drafts[b.id];
    const prevOwn = (b.thread ?? []).at(-2), pc = checkDraft(text, { buyerText: (b.thread ?? []).filter((m) => m.from === "buyer").map((m) => m.text).join("\n"), followUpRightAway: prevOwn?.from === "owner" && Date.now() - Date.parse(prevOwn.t) < 3 * 3600000, facts: loadFacts() });
    const u = urgencyOf(b, b.interest?.level ?? "none");
    return send(chat, [`Logged what you sent to ${label(b)}.`, ...(noted ? [noted] : []), `Now: ${statusLine(b)}`, u.due ? `Follow up on ${u.due} if no answer.` : u.why,
      ...(pc.block.length || pc.warn.length ? [`Playbook check: ${[...pc.block, ...pc.warn].join("; ")}`] : [])].join("\n"));
  }
  async function runWrite(chat: number, st: St, code: string, text: string) {
    st.compose = undefined; const b = findByCode(load(), code); if (!b) return send(chat, `No buyer ${code}.`);
    const read = await readOf(b, text);
    const a = await assist(b, load().settings, { instruction: text, situations: sitOf(b), read }).catch((e) => ({ ok: false, usedModel: false, note: (e as Error).message } as Assist));
    if (!a.ok || !a.draft) return send(chat, [a.note ?? "No draft.", ...(read ? readLines(read) : [])].join("\n"));
    st.drafts[b.id] = a.draft; remember(b.id, a.draft);
    return send(chat, [`For ${label(b)}${a.lang ? ` in ${a.lang}` : ""}:`, a.draft, "", `Meaning: ${a.meaning}`, a.filled?.length ? `Filled from your figures: ${a.filled.join("; ")}` : "", a.decide?.length ? `Check: ${a.decide.join("; ")}` : "", a.warnings?.length ? `Check before sending: ${a.warnings.join("; ")}` : "", ...(read ? readLines(read) : [])].filter(Boolean).join("\n"), kb([...(blanksIn(a.draft).length ? [] : [waBtn(b, true)].filter((x) => x.length)), [{ text: "I sent this", callback_data: `sent:${b.id}` }, { text: "Write it again", callback_data: `own:${b.id}` }]]));
  }
  async function runRate(chat: number, st: St, text: string) { st.rate = undefined; return send(chat, await storeRates(text, "Leads bot")); }
  function setContact(chat: number, buyerId: string, stop: boolean) {
    const b = transact((s) => { const x = s.buyers?.[buyerId]; if (!x) return null; x.doNotContact = stop; audit(s, "owner (Telegram)", stop ? "buyer.do_not_contact" : "buyer.contact_allowed", `${x.code ?? x.id}`); return x; });
    return send(chat, !b ? "Buyer not found." : stop ? `Follow-ups stopped for ${b.code}. Send /resume ${b.code} to allow them again.` : `Follow-ups allowed again for ${b.code}.`);
  }
  function buyerStatus(chat: number, code: string) {
    const b = findByCode(load(), code); if (!b) return send(chat, `No buyer ${code}.`);
    const th = (b.thread ?? []).slice(-6);
    return send(chat, [label(b), `Now: ${statusLine(b)}`, `Stage reason: ${dealOf(b).why}`, `Buying interest: ${b.interest?.level ?? "none"}${b.interest?.reasons.length ? ` (${b.interest.reasons.join("; ")})` : ""}`, `Follow-up: ${urgencyOf(b, b.interest?.level ?? "none").urgency}, ${urgencyOf(b, b.interest?.level ?? "none").why}`, `Score reasons: ${b.intent.reasons.slice(-6).join("; ") || "no signals yet"}`, b.doNotContact ? "Follow-ups are stopped." : "",
      th.length ? "\nLast messages:" : "", ...th.map((m) => `${m.from === "buyer" ? "Buyer" : "You"}, ${m.t.slice(0, 10)}: ${m.text.replace(/\s+/g, " ").slice(0, 200)}`)].filter(Boolean).join("\n"),
      kb([[{ text: "Suggest a reply", callback_data: `sug:${b.id}` }, { text: "Write my reply", callback_data: `own:${b.id}` }]]));
  }
  const needCode = (chat: number, cmd: string) => send(chat, `Which buyer? For example: ${cmd} B-005 ...`);

  async function handle(u: any) {
    const msg = u.message, cb = u.callback_query, chat: number | undefined = msg?.chat?.id ?? cb?.message?.chat?.id; if (!chat) return;
    const text: string = (msg?.text ?? "").trim();
    if (/^\/pair\b/.test(text)) {
      const code = text.split(/\s+/)[1] ?? "", want = slot(load()).pairCode;
      if (want && code === want && wrongPairs < 5) { transact((s) => { s.settings.leadsBot = { chatId: chat, pairedAt: new Date().toISOString() }; audit(s, "owner", "leadsbot.paired", `chat ${chat}`); }); wrongPairs = 0; return send(chat, "Paired. Send buyer messages and what you replied here, so the app knows where each conversation stands. Send /help for commands."); }
      wrongPairs++; transact((s) => { audit(s, "leads bot", "bot.pair_failed", `wrong code from chat ${chat}`); if (wrongPairs >= 5) s.settings.leadsBot = { ...slot(s), pairCode: undefined }; });
      return send(chat, "That code is wrong or expired. Make a new one on the Customers page.");
    }
    const st: St = chats.get(chat) ?? { drafts: {} }; chats.set(chat, st);
    if (chat !== owner()) { if (!st.denied) { st.denied = true; await send(chat, "This is a private bot."); } return; }

    if (cb) {
      await api.call("answerCallbackQuery", { callback_query_id: cb.id }).catch(() => undefined);
      const data: string = cb.data ?? "", id = data.slice(data.indexOf(":") + 1), b = id ? load().buyers?.[id] : undefined;
      if (data.startsWith("sent:")) {
        const d = st.drafts[id]; if (!d || !b) return send(chat, "That suggestion is no longer here. Paste what you sent with /sent.");
        const blanks = blanksIn(d); if (blanks.length) return send(chat, `The suggestion still has ${blanks.join(", ")}. Fill ${blanks.length > 1 ? "them" : "it"} in when you send it, then paste what you actually sent: /sent ${b.code} ...`);
        return runSent(chat, st, b.code!, d);
      }
      if (data.startsWith("wa:")) {
        const d = st.drafts[id]; if (!d || !b) return send(chat, "That draft is no longer here. Ask for a new one, or send it from your phone and log it with /sent.");
        const blanks = blanksIn(d); if (blanks.length) return send(chat, `The draft still has ${blanks.join(", ")}. Use "Write my reply" with the values, or send it from your phone.`);
        const res = await sendApproved(b.id, d); if (!res.ok) return send(chat, res.error);
        await send(chat, `Sent to ${label(res.b)} on WhatsApp.`); return runSent(chat, st, b.code!, d);
      }
      if (data.startsWith("own:")) { if (!b) return send(chat, "Buyer not found."); st.compose = b.code; return send(chat, `What do you want to tell ${b.code}? Write it in English or Indonesian; I will put it in the buyer's language.`); }
      if (data.startsWith("sug:")) { if (!b) return send(chat, "Buyer not found."); const read = await readOf(b); const a = await assist(b, load().settings, { situations: sitOf(b), read }); if (a.ok && a.draft) { st.drafts[b.id] = a.draft; remember(b.id, a.draft); } return send(chat, [label(b), ...(read ? readLines(read) : []), ...assistLines(a)].join("\n"), a.ok ? kb([...(a.draft && !blanksIn(a.draft).length ? [waBtn(b, true)].filter((x) => x.length) : []), [{ text: "I sent the suggestion", callback_data: `sent:${b.id}` }, { text: "Write my reply", callback_data: `own:${b.id}` }]]) : undefined); }
      if (data.startsWith("dnc:")) return setContact(chat, id, true);
      if (data.startsWith("cp:")) {
        const [, inqId, cat] = data.split(":"); const c = PRODUCT_CHOICES.find((x) => x.category === cat); if (!c) return;
        const inq = transact((s) => clarifyInquiry(s, inqId, { category: c.category }, "owner (Telegram)")); if (!inq) return send(chat, "Inquiry not found.");
        return send(chat, `${inq.id}: product set to ${c.label}.${inq.clarify?.needed ? ` Still missing: ${inq.clarify.missing.join(", ")}.` : " Ready to quote on the inquiry page."}`);
      }
      if (data === "asinq") { const r = st.lastReply; st.lastReply = undefined; if (!r) return send(chat, "Send the message again with /in."); return r.code ? runIn(chat, st, r.code, r.text, "inquiry") : runLead(chat, st, r.phone!, r.text, "inquiry"); }
      if (data.startsWith("rt:")) {
        const p = st.pending; st.pending = undefined; if (!p) return send(chat, "Send it again.");
        const how = data.slice(3); return how === "in" ? runIn(chat, st, p.code, p.text) : how === "out" ? runSent(chat, st, p.code, p.text) : runWrite(chat, st, p.code, p.text);
      }
      if (data === "fudraft") { const n = transact((s) => runFollowUps(s)); return send(chat, n.length ? `${n.length} follow-up draft(s) are on Today and the Follow-ups page for your approval. Nothing is sent until you approve, and then you send it yourself.` : "No one needed a follow-up after all."); }
      return;
    }

    const isCmd = text.startsWith("/");
    if (text && !isCmd) {
      if (st.rate) return runRate(chat, st, text);
      if (st.compose) return runWrite(chat, st, st.compose, text);
      if (st.lead) {
        if (!st.lead.phone) { const { phone, text: rest } = splitLead(text); if (!phone) { st.lead = undefined; const c = normalisePhone(text); return send(chat, `${c.ok ? "That number could not be read." : c.error} Send /lead again to start over.`); } if (rest) return runLead(chat, st, phone, rest); st.lead = { phone }; return send(chat, "Now paste the buyer's message."); }
        return runLead(chat, st, st.lead.phone, text);
      }
      const ref: string = msg?.reply_to_message?.text ?? "", code = ref.match(/\bB-\d{3,}\b/)?.[0];
      if (code) { st.pending = { code, text }; return send(chat, `Is this for ${code}…`, kb([[{ text: "From the buyer", callback_data: "rt:in" }, { text: "What I sent", callback_data: "rt:out" }], [{ text: "Put it in the buyer's language", callback_data: "rt:write" }]])); }
      return send(chat, "Start with a command: /lead (first message, with number), /in B-005 (buyer wrote), /sent B-005 (you sent), /write B-005 (translate your reply). Or reply to a buyer card. /help lists everything.");
    }
    const cmd = text.split(/\s+/)[0].toLowerCase().replace(/@\w+$/, ""), arg = text.slice(text.split(/\s+/)[0].length).trim();
    st.lead = undefined; st.rate = undefined; st.compose = undefined;
    if (cmd === "/lead") {
      const c = splitCode(arg); if (c.code) return c.text ? runIn(chat, st, c.code, c.text) : needCode(chat, "/in");
      const { phone, text: t } = splitLead(arg);
      if (phone && t) return runLead(chat, st, phone, t);
      if (phone) { st.lead = { phone }; return send(chat, "Now paste the buyer's message."); }
      st.lead = {}; return send(chat, "Send the buyer's WhatsApp number with the country code, for example +961 3 123 456.");
    }
    if (cmd === "/in" || cmd === "/sent" || cmd === "/write") {
      const c = splitCode(arg); if (!c.code) return needCode(chat, cmd);
      if (!c.text) { if (cmd === "/write") { st.compose = c.code; return send(chat, `What do you want to tell ${c.code}?`); } return send(chat, `Add the message after the code: ${cmd} ${c.code} ...`); }
      return cmd === "/in" ? runIn(chat, st, c.code, c.text) : cmd === "/sent" ? runSent(chat, st, c.code, c.text) : runWrite(chat, st, c.code, c.text);
    }
    if (cmd === "/buyer") { const c = splitCode(arg); return c.code ? buyerStatus(chat, c.code) : needCode(chat, "/buyer"); }
    if (cmd === "/read") { const c = splitCode(arg); if (!c.code) return needCode(chat, "/read"); const b = findByCode(load(), c.code); if (!b) return send(chat, `No buyer ${c.code}.`); const read = await readOf(b); return send(chat, [label(b), ...(read ? readLines(read) : ["Could not read this conversation."]), ...playLines(b)].join("\n")); }
    if (cmd === "/status") {                                 // the lead's one record: ID, stage, your note, last changes, linked records
      if (!arg) return send(chat, "Which lead? /status B-005, /status 2399 (last four digits), /status LEAD-0003 or part of the name.");
      const st = load(), r = findLead(st, arg); if (!r) return send(chat, `No lead matches "${arg}".`);
      const L = linksOf(st, r);
      return send(chat, [`${r.id} · ${r.name} · ${r.origin}`, `Stage: ${STAGE_NAME[r.stage]} since ${r.stageSince.slice(0, 10)}`, r.note ? `Your note: ${r.note.text}` : "Your note: none (add one with /note)",
        "Last changes:", ...[...r.history].reverse().slice(0, 4).map((h) => `- ${h.t.slice(0, 10)} ${h.from ? `${STAGE_NAME[h.from]} -> ` : ""}${STAGE_NAME[h.to]}: ${h.reason}`),
        `Linked: ${L.inquiries.length} inquiries, ${L.proposals.length} proposals, ${L.orders.length} orders${L.orders.length ? ` (${L.orders.join(", ")})` : ""}`].join("\n"));
    }
    if (cmd === "/note") {
      const m = arg.match(/^(\S+)\s+([\s\S]+)$/); if (!m) return send(chat, "Write: /note B-005 low-balling, don't chase");
      const r = transact((st) => { const r = findLead(st, m[1]); if (r) setNote(st, r, m[2]); return r; });
      return send(chat, r ? `Noted for ${r.id} ${r.name}: ${m[2].trim()}` : `No lead matches "${m[1]}".`);
    }
    if (cmd === "/waiting") {
      const w = awaitingOwner(load()); if (!w.length) return send(chat, "No buyer is waiting for your answer.");
      return send(chat, [`Waiting for your answer (${w.length}):`, ...w.slice(0, 15).map((x) => `- ${label(x.buyer)}: ${x.hours < 48 ? `${x.hours} h` : `${Math.round(x.hours / 24)} days`} · ${STAGE_LABEL[dealOf(x.buyer).stage]}`)].join("\n"));
    }
    if (cmd === "/followups") {
      const c = followUpCandidates(load()), w = awaitingOwner(load());
      const lines = c.length ? [`${c.length} buyer(s) due for a follow-up:`, ...c.slice(0, 10).map((x) => `- ${label(x.buyer)}: ${x.kind.replace("_", " ")}. ${x.why}`)] : ["No one needs a follow-up right now."];
      if (w.length) lines.push("", `${w.length} buyer(s) are waiting for your answer instead (/waiting).`);
      return send(chat, lines.join("\n"), c.length ? kb([[{ text: "Draft them for approval", callback_data: "fudraft" }]]) : undefined);
    }
    if (cmd === "/called") { const c = splitCode(arg), b = c.code ? findByCode(load(), c.code) : undefined; if (!b) return needCode(chat, cmd); return send(chat, canSend() ? await noteAfterCall(b.id) : "Sending is not set up (WHATSAPP_TOKEN, WHATSAPP_PHONE_NUMBER_ID). Tell the buyer from your phone that you handle enquiries by message."); }
    if (cmd === "/stop" || cmd === "/resume") { const c = splitCode(arg), b = c.code ? findByCode(load(), c.code) : undefined; if (!b) return needCode(chat, cmd); return setContact(chat, b.id, cmd === "/stop"); }
    if (cmd === "/rate") {
      if (process.env.TELEGRAM_OPS_BOT_TOKEN) return send(chat, "Freight rates now go to Bot Operasi: send /rate there.");
      if (arg) return runRate(chat, st, arg); st.rate = true; return send(chat, RATE_HELP);
    }
    return send(chat, HELP.join("\n"));
  }
  return { handle, push };
}
let active: ReturnType<typeof createLeadsBot> | undefined;
/** Used by the WhatsApp webhook: show a buyer card in the Leads bot (falls back to NOTIFY_URL when the bot is not running). */
export async function pushBuyerCard(r: Exclude<LeadResult, { kind: "duplicate" | "error" }>, note?: string) {
  if (active) return active.push(r, note);
  return notifyOwner(`WhatsApp: ${r.buyer.code} wrote${note ? `. ${note}` : ""}`);
}

export const HELP = ["Buyers:", "/lead +961 3 123 456 <message>: first message from a buyer", "/in B-005 <message>: the buyer wrote again", "/sent B-005 <message>: what you sent the buyer", "/write B-005 <what to say>: your reply in the buyer's language", "/buyer B-005: where the conversation stands", "/read B-005: my read of the buyer (stance, what is known and missing, goal of your next message)", "/status B-005 (or 2399, or LEAD-0003): the lead's record, stage and history", "/note B-005 <text>: your own status note for the lead", "/waiting: buyers waiting for your answer", "/followups: who is due for a follow-up", "/stop B-005, /resume B-005: stop or allow follow-ups", "/called B-005: the buyer tried to call; send the \"we handle enquiries by message\" note in their language", "", "WhatsApp (when connected): buyer messages arrive here by themselves, and \"Send on WhatsApp\" sends an approved reply within 24 hours of the buyer's last message. Outside that window, send from your phone (free) and log it.", "", "Freight (moves to Bot Operasi once it is set up):", "/rate: add forwarder rates, one lane per line", "", "Tip: reply to a buyer card with text and I ask whether it is from the buyer, what you sent, or something to translate."];

/** Starts the Leads bot once per server process (only when TELEGRAM_LEADS_BOT_TOKEN is set). */
export function startLeadsBot() {
  const api = makeApi(process.env.TELEGRAM_LEADS_BOT_TOKEN!);
  const bot = createLeadsBot(api); active = bot;
  return runPolling("leads", api, bot.handle, () => slot(load()).offset, (offset) => transact((s) => { if (s.settings.leadsBot?.chatId) s.settings.leadsBot = { ...s.settings.leadsBot, offset }; }));
}
