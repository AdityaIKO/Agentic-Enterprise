/** Letters KCMAS sends itself. A letter gets in only through the owner's yes to exactly this text; it waits at least ten minutes and for office hours there,
 *  and can be stopped until then. What must never happen, and how it is kept from happening:
 *   - the same letter twice: it is marked "sending" on the disk before the line is opened, and whatever ends without a clear answer is not sent again;
 *   - a second letter after an answer: the mailbox is read right before; if that fails, the letter waits;
 *   - a letter on top of one the owner wrote himself: his folder Sent is read as well, and a planned letter to that company stops;
 *   - a letter to somebody who said no, whose country asks for consent, or at an address nobody has seen: refused here, whatever the page shows. */
import type { Lead, Proposal, Store } from "../types";
import type { OutMail } from "../sales/types";
import { audit, load, transact, uid } from "../store";
import { emit } from "../agents/bus";
import { marketOf } from "../sales/markets";
import { letterOf, splitLetter, type Letter } from "../sales/letter";
import { offerFor, offTopic } from "../sales/offer";
import { handLetter, handLetters, nextAfter, plainStatus, wentOut } from "../sales/stand";
import { closeLetters, sentByHand } from "../sales/contact";
import { sharedSite } from "../sales/prospect";
import { claimsCheck } from "../agents/marketing";
import { boxConfig, domainOfMail, FREE, isAddress, keepCopy, MailError, newId, readMail, sendLetter, takesMail, type Box, type InMail, type OutLetter } from "./box";
import { local, nextSlot, officeHours, UNDO_MIN, zoneOf } from "./when";

/** The outside world in one place, so a test can stand in for it. */
export const post = { box: (): Box | null => boxConfig(), send: sendLetter, copy: keepCopy, read: readMail, takes: takesMail, now: () => new Date() };
const g = globalThis as unknown as { __mailing?: boolean; __mailSending?: Set<string>; __inboxAt?: number; __inboxOk?: number };
export const outbox = (s: Pick<Store, "sales">): OutMail[] => s.sales?.outbox ?? [];
const firm = (a: string) => { const d = domainOfMail(a); return FREE.test(d) ? a.toLowerCase() : d; };
/** The letter as it leaves: the text the owner saw, and who writes from where (several countries ask for that in business mail). */
export const asSent = (body: string, b: Pick<Box, "place">) => [body.trim(), b.place].filter(Boolean).join("\n");

export interface SendAsk { agreed?: boolean; seen?: boolean }
export interface SendCheck { no?: string; need: { agreed?: string; seen?: string } }
/** May KCMAS send this letter? no: never as it is. need: what the owner has to confirm first. */
export function sendCheck(s: Store, l: Lead, detail: string, step: number, box = post.box()): SendCheck {
  const t = splitLetter(detail), need: SendCheck["need"] = {}, no = (why: string): SendCheck => ({ no: why, need }); if (!box) return no("KCMAS has no mailbox yet");
  if (!l.email || !isAddress(l.email)) return no("There is no e-mail address"); const to = l.email.toLowerCase(), f = firm(to), never = s.sales?.never ?? [];
  if (never.includes(to) || never.includes(f)) return no("They asked not to be written to again"); if (["replied", "rfq", "won"].includes(l.status)) return no("They have answered already: write to them yourself"); if (["lost", "skip"].includes(l.status)) return no("This company was set aside");
  if (to === box.user) return no("This is your own address"); if (!t || !t.subject || t.body.length < 40) return no("The letter has no subject or almost no text");
  if (/\[[^\]]{2,}\]|\{\{|lorem ipsum/i.test(detail)) return no("The letter has a blank that is not filled in"); const c = claimsCheck(detail, s.settings); if (!c.ok) return no(`The letter says something that is not on your list of proven facts: ${c.flags.join(", ")}`);
  if (offTopic(detail, offerFor(l))) return no("The letter is about another charcoal than this company sells");
  const mine = outbox(s).filter((m) => m.leadId === l.id || firm(m.to) === f), live = mine.filter((m) => m.status !== "failed" && m.status !== "stopped" && m.answer?.kind !== "bounce" /* it reached nobody */); if (live.some((m) => m.leadId === l.id && m.step === step)) return no("This letter was sent already"); if (live.some((m) => m.status === "waiting" || m.status === "sending")) return no("Another letter to this company is on its way");
  const last = Math.max(0, ...live.map((m) => Date.parse(m.sentAt ?? m.at))); if (last && post.now().getTime() - last < 3 * 86_400_000) return no("This company got a letter less than three days ago"); const his = l.outreach.filter((o) => o.by === "owner").at(-1); if (his && post.now().getTime() - Date.parse(his.at) < 3 * 86_400_000) return no("You wrote to them yourself less than three days ago"); if (step > 1 && !live.some((m) => m.leadId === l.id && m.step === step - 1 && m.status === "sent") && !l.outreach.some((o) => o.step === step - 1 && o.seen) /* he sent it from this mailbox, so an answer is seen */) return no("KCMAS did not send the letter before this one, so it does not know whether they answered");
  if (l.country === "United States" && !box.postal) return no("The United States ask for your full postal address in every business e-mail. Run npm run mail:setup and give it");
  const mail = marketOf(l.country)?.mail ?? "check"; if (mail === "consent") need.agreed = "They agreed to get this e-mail (you called or wrote them a paper letter first)"; else if (mail === "check") need.agreed = `I want to send it. The rules for business e-mail in ${l.country} are not confirmed`;
  if (l.prospect && !l.prospect.emailSeen) need.seen = `I checked the address ${l.email}: it was not seen on their own website`; return { need };
}
export const missingYes = (c: SendCheck, a: SendAsk) => c.no ?? (c.need.agreed && !a.agreed ? `Tick first: ${c.need.agreed}` : c.need.seen && !a.seen ? `Tick first: ${c.need.seen}` : undefined);
const taken = (s: Store) => outbox(s).filter((m) => ["waiting", "sending", "sent", "unsure"].includes(m.status)).map((m) => new Date(m.sentAt ?? m.at));
export const planFor = (s: Store, l: Lead) => nextSlot(l.country, post.now(), taken(s));

/** When it would leave, on the owner's clock and on theirs. */
export function clocks(at: Date | string, country: string): { here: string; there: string } {
  const d = new Date(at), home = process.env.APP_TZ || "Asia/Jakarta", p = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone: home, weekday: "short", day: "numeric", month: "short" }).formatToParts(d).map((x) => [x.type, x.value])); return { here: `${p.weekday} ${p.day} ${p.month}, ${local(d, home).clock}`, there: local(d, zoneOf(country)).clock };
}
/** The letter for the page, with what KCMAS can do with it. */
export function letterToSend(s: Store, p: Proposal): Letter | undefined {
  const x = letterOf(s, p), d = p.action.data as { leadId?: string; step?: number }, l = s.leads.find((y) => y.id === d.leadId); if (!x || !l) return x; const box = post.box(), wrong = offTopic(p.detail!, offerFor(l)) ? "This letter is about another charcoal than this company sells. KCMAS writes it again; look again in a few minutes, or press Edit first." : undefined;
  if (!box) return { ...x, wrong }; const c = sendCheck(s, l, p.detail!, d.step ?? 1, box); return { ...x, wrong, place: box.place, send: { from: box.user, no: c.no, need: c.need, ...(c.no ? {} : clocks(planFor(s, l), l.country)) } };
}
/** After the owner's yes: the letter goes into the queue. The company counts as contacted when the letter has left, not before; meanwhile no second one is written (stand.ts underWay). */
export function queue(s: Store, p: Proposal, l: Lead, step: 1 | 2 | 3, ask: SendAsk): OutMail {
  const why = missingYes(sendCheck(s, l, p.detail!, step), ask); if (why) throw new Error(why); const t = splitLetter(p.detail!)!, box = post.box()!, prev = outbox(s).find((m) => m.leadId === l.id && m.step === step - 1 && m.status === "sent" && m.answer?.kind !== "bounce");
  const m: OutMail = { id: uid("ML"), proposalId: p.id, leadId: l.id, step, to: l.email!.toLowerCase(), subject: t.subject, body: asSent(t.body, box), at: planFor(s, l).toISOString(), status: "waiting", ...(prev?.messageId || l.outreach.find((o) => o.step === step - 1)?.seen ? { ref: prev?.messageId ?? l.outreach.find((o) => o.step === step - 1)!.seen!.id } : {}), ...(ask.agreed || ask.seen ? { ask } : {}) };
  ((s.sales ??= {}).outbox ??= []).push(m); l.nextAction = undefined; if (p.byHand) delete p.byHand;
  audit(s, "Lead finder", "mail.planned", `${m.id} to ${l.companyName}, letter ${step}, ${m.at}`); return m;
}
/** Back to the owner: nothing went out, the letter waits for a decision again. */
function giveBack(s: Store, m: OutMail, why: string, note?: string) {
  const l = s.leads.find((x) => x.id === m.leadId), p = s.proposals.find((x) => x.id === m.proposalId); m.error = why; if (l && note) l.flags = [...new Set([...l.flags, note])];
  if (p?.status === "approved") { p.status = "pending"; p.decidedAt = undefined; p.summary = `${why}. Nothing was sent.\n${p.summary.replace(/^.*Nothing was sent\.\n/, "")}`; }
}
export function stopMail(s: Store, id: string, actor = "owner"): OutMail {
  const m = outbox(s).find((x) => x.id === id); if (!m) throw new Error("This letter is gone"); if (m.status !== "waiting") throw new Error(m.status === "sent" ? "Too late: it was sent already" : "It is being sent right now"); m.status = "stopped"; giveBack(s, m, "You stopped it"); audit(s, actor, "mail.stopped", m.id); return m;
}
/** The owner does not want to wait for the planned time. */
export function sendNow(s: Store, id: string, actor = "owner"): OutMail { const m = outbox(s).find((x) => x.id === id); if (!m || m.status !== "waiting") throw new Error("This letter does not wait any more"); m.at = post.now().toISOString(); m.now = true; audit(s, actor, "mail.now", m.id); return m; }

// ---------------------------------------------------------------- answers
const QUOTE = /^\s*(>|-{2,}\s*(original|urspr|forwarded)|_{5,}|(on|am|le|el|op|em|il)\b.{5,160}(wrote|schrieb|écrit|escribió|schreef|escreveu|ha scritto)\s*:?|(from|von|de|van|kimden|من)\s*:\s*\S|\S.{5,160}(tarihinde|şunu yazdı))/i;
/** What they wrote themselves, without the letter they quote. */
export function ownWords(text: string): string { const out: string[] = []; for (const x of text.replace(/\r/g, "").split("\n")) { if (QUOTE.test(x)) break; out.push(x); } return out.join("\n").trim(); }
const NO = /^[\s"'„“.]*(no|nein|non|nee|nie|não|hayır|لا|いいえ|不要|아니오|아니요)(?=$|[\s"'“”.,!،。])/iu, STOP = /\b(unsubscribe|remove (me|us)|not interested|no interest|do ?n[o']t (contact|write|e?-?mail)|stop (writing|e?-?mailing|contacting)|kein interesse|nicht interessiert|keine weiteren|pas int[ée]ress|no (me|nos) interesa|geen interesse|ilgilenmiyor|لسنا مهتمين|غير مهتم)/iu;
export function saysNo(text: string): boolean { const t = ownWords(text), first = t.split("\n").find((x) => x.trim()) ?? ""; return (NO.test(first) && t.length < 200 && !/\?/.test(t)) || (STOP.test(t) && t.length < 600); }

const sentTo = (s: Store, x: InMail): OutMail | undefined => { const l = outbox(s).filter((m) => m.status === "sent" || m.status === "unsure").reverse(); return l.find((m) => m.messageId && x.refs.includes(m.messageId)) ?? (x.from ? l.find((m) => m.to === x.from) ?? l.find((m) => firm(m.to) === firm(x.from) && x.at > (m.sentAt ?? m.at)) : undefined); };
/** A company the owner wrote to himself, by its address or its own website: they answer to the same mailbox. */
const hostOf = (u?: string) => { try { return u ? new URL(/^https?:/i.test(u) ? u : `https://${u}`).hostname.toLowerCase().replace(/^www\./, "") : ""; } catch { return ""; } };
const theirs = (l: Lead, a: string) => { const d = firm(a), site = hostOf(l.website); return l.email?.toLowerCase() === a || (!FREE.test(domainOfMail(a)) && [l.email ? firm(l.email) : "", site && !sharedSite(site) ? site : ""].some((x) => !!x && (x === d || d.endsWith(`.${x}`)))); };
const byHand = (l: Lead) => l.status === "contacted" && l.outreach.some((o) => o.by === "owner");
const wroteTo = (s: Store, x: InMail): Lead | undefined => (x.from ? s.leads.find((l) => byHand(l) && x.at > l.outreach.filter((o) => o.by === "owner")[0].at && theirs(l, x.from)) : undefined);
/** What an answer changes, whoever sent the letter. */
function took(s: Store, l: Lead, kind: "reply" | "no", never: string[], ref: string, spam = false) {
  if (kind === "no") { s.sales!.never = [...new Set([...(s.sales!.never ?? []), ...never])]; l.flags = [...new Set([...l.flags, "asked not to be written to again"])]; }
  closeLetters(s, l, "They answered first"); if (kind === "no") l.status = "skip"; else if (["new", "verified", "contacted"].includes(l.status)) l.status = "replied";
  audit(s, "Lead finder", `mail.${kind}`, `${ref} ${l.companyName}`); const e = emit(s, "outreach.answered", "Lead finder", { leadId: l.id, kind }); e.notices.push(kind === "reply" ? `${l.companyName} answered your letter. ${spam ? "It lies in your Spam folder: move it to the Inbox there, then answer them." : "Open your mailbox and answer them."}` : `${l.companyName} said no. KCMAS will not write to them again.`);
}
const inSpam = (x: InMail) => (x.place === "spam" ? { spam: true } : {});
/** One mail under Sent. KCMAS knows its own letters by their number. A mail the owner wrote to a company on the list is a contact like a letter of ours: only the head is read, never the text. */
function wrote(x: InMail): void {
  const s0 = load(), me = post.box()?.user ?? ""; if ((s0.sales?.inbox?.seen ?? []).includes(x.id) || outbox(s0).some((m) => m.messageId === x.id)) return;
  const to = (x.to ?? []).filter((a) => a !== me && domainOfMail(a) !== (FREE.test(domainOfMail(me)) ? "" : domainOfMail(me))), ids = s0.leads.filter((l) => to.some((a) => theirs(l, a))).map((l) => l.id); if (!ids.length) return;
  transact((s) => {
    const box = ((s.sales ??= {}).inbox ??= { seen: [] }); if (box.seen.includes(x.id)) return; box.seen = [...box.seen, x.id].slice(-500);
    for (const l of s.leads.filter((y) => ids.includes(y.id) && ["new", "verified", "contacted"].includes(y.status))) {
      const p = handLetter(s, l.id), seen = { id: x.id, to: to.find((a) => theirs(l, a))!, subject: x.subject }, last = l.outreach.at(-1); if (x.at < (p?.createdAt ?? l.createdAt)) continue;                              // older than the letter, or than our knowing them
      if (p) sentByHand(s, p, "Lead finder", x.at, seen);
      else if (!last) { closeLetters(s, l, "You wrote to them yourself"); wentOut(l, { step: 1, at: x.at, seen }); }
      else { if (x.at <= last.at) continue; for (const m of outbox(s)) if (m.leadId === l.id && m.status === "waiting") { m.status = "stopped"; giveBack(s, m, "You wrote to them yourself"); } if (l.nextAction) l.nextAction = [l.nextAction, nextAfter(1, x.at)!].sort().at(-1); audit(s, "Lead finder", "mail.own", `${l.companyName}: the owner wrote again`); continue; }
      audit(s, "Lead finder", "mail.own", `${l.companyName}: seen under Sent`); emit(s, "outreach.answered", "Lead finder", { leadId: l.id, kind: "own" }).notices.push(`KCMAS saw under Sent that you wrote to ${l.companyName}. They are under Contacted now.`);
    }
  });
}
/** One mail that came in. Only mails that belong to a letter of ours are opened; the rest is left alone. */
async function sort(x: InMail): Promise<void> {
  const s0 = load(); if ((s0.sales?.inbox?.seen ?? []).includes(x.id)) return; let m = sentTo(s0, x), text = ""; const own = m || x.bounce || x.auto ? undefined : wroteTo(s0, x);
  if (own) {
    text = await x.text().catch(() => ""); const kind = saysNo(text) ? "no" as const : "reply" as const;
    transact((s) => { const l = s.leads.find((y) => y.id === own.id), box = ((s.sales ??= {}).inbox ??= { seen: [] }); if (!l || box.seen.includes(x.id)) return; box.seen = [...box.seen, x.id].slice(-500); const o = l.outreach.filter((y) => y.by === "owner").at(-1); if (o) o.answer = { at: x.at, kind, text: ownWords(text).slice(0, 400), ...inSpam(x) }; took(s, l, kind, [x.from, firm(x.from)], "by hand,", x.place === "spam"); });
    return;
  }
  if (x.bounce) { const recent = outbox(s0).filter((y) => y.status === "sent" && y.sentAt && x.at >= y.sentAt.slice(0, 10)); if (!m && !recent.length) return; text = await x.text(); m ??= recent.find((y) => (y.messageId && text.includes(y.messageId)) || text.toLowerCase().includes(y.to)); if (!m) return; if (/action:\s*delayed|will retry|delivery (is|has been) delayed/i.test(text) && !/action:\s*failed/i.test(text)) return; }
  else if (!m) return; else text = await x.text().catch(() => "");
  const kind = x.bounce ? "bounce" as const : x.auto ? "auto" as const : saysNo(text) ? "no" as const : "reply" as const, id = m.id;
  transact((s) => {
    const o = outbox(s).find((y) => y.id === id)!, l = s.leads.find((y) => y.id === o.leadId), box = ((s.sales ??= {}).inbox ??= { seen: [] }); if (box.seen.includes(x.id)) return; box.seen = [...box.seen, x.id].slice(-500); if (kind === "auto") return;      // out of office: the letter arrived, nobody answered
    o.answer = { at: x.at, kind, text: kind === "bounce" ? undefined : ownWords(text).slice(0, 400), ...inSpam(x) }; if (!l) return; l.nextAction = undefined;
    if (kind !== "bounce") return took(s, l, kind, [o.to, firm(o.to)], o.id, x.place === "spam");
    l.flags = [...new Set([...l.flags, `${o.to} does not exist or takes no mail`])]; if (l.email?.toLowerCase() === o.to) l.email = undefined; l.outreach = l.outreach.filter((y) => y.mail !== o.id); if (l.status === "contacted" && !l.outreach.length) l.status = plainStatus(l);      // it reached nobody: they are not contacted
    audit(s, "Lead finder", "mail.bounce", `${o.id} ${l.companyName}`); emit(s, "outreach.answered", "Lead finder", { leadId: l.id, kind }).notices.push(`The letter to ${l.companyName} came back: the address ${o.to} does not take mail.`);
  });
}
/** Reads what the owner sent and what came in since the last look: Sent, Inbox, Spam. Returns false when the mailbox did not answer. */
export async function inboxTick(force = false): Promise<boolean> {
  const b = post.box(), now = post.now().getTime(), s = load(), known = s.leads.filter((l) => ["new", "verified", "contacted"].includes(l.status) && (l.email || l.website)); if (!b || !(outbox(s).some((m) => m.status === "sent" || m.status === "unsure") || known.length)) return !!b; if (!force && now - (g.__inboxAt ?? 0) < 10 * 60_000) return now - (g.__inboxOk ?? 0) < 30 * 60_000; g.__inboxAt = now;
  const before = s.sales?.inbox?.places ? s.sales.inbox.at : undefined /* the first look with all folders goes back to the beginning */, first = [...outbox(s).map((m) => m.sentAt), ...s.leads.filter(byHand).map((l) => l.outreach[0]?.at), ...handLetters(s).map((p) => p.createdAt), ...known.map((l) => l.createdAt)].filter((x): x is string => !!x).sort()[0], since = new Date(Math.max(before ? Date.parse(before) - 86_400_000 : 0, first ? Date.parse(first) - 3_600_000 : 0, now - 45 * 86_400_000));
  try { const places = await post.read(b, since, async (x) => (x.place === "sent" ? wrote(x) : sort(x))); g.__inboxOk = now; transact((t) => { const x = ((t.sales ??= {}).inbox ??= { seen: [] }); x.at = new Date(now).toISOString(); x.places = places; delete x.error; }); return true; }
  catch (e) { const m = (e as Error).message.slice(0, 160); transact((t) => { ((t.sales ??= {}).inbox ??= { seen: [] }).error = m; }); return false; }
}

// ---------------------------------------------------------------- sending
/** Every half minute: at most one letter whose time has come. */
export async function outboxTick(): Promise<OutMail["status"] | "waits" | null> {
  if (g.__mailing) return null; const b = post.box(), now = post.now(), mine = (g.__mailSending ??= new Set());
  if (outbox(load()).some((m) => m.status === "sending" && !mine.has(m.id))) transact((s) => { for (const m of outbox(s)) if (m.status === "sending" && !mine.has(m.id)) { m.status = "unsure"; m.error = "KCMAS was stopped while sending it"; const l = s.leads.find((x) => x.id === m.leadId); if (l) wentOut(l, { step: m.step, at: m.at, mail: m.id }, false); audit(s, "Lead finder", "mail.unsure", m.id); } });
  if (!b) return null; const due = outbox(load()).filter((m) => m.status === "waiting" && Date.parse(m.at) <= now.getTime()).sort((x, y) => x.at.localeCompare(y.at))[0]; if (!due) return null; g.__mailing = true;
  const later = (min: number, why?: string) => transact((s) => { const m = outbox(s).find((x) => x.id === due.id); if (m?.status !== "waiting") return; m.at = new Date(now.getTime() + min * 60_000).toISOString(); m.now = m.now || undefined; if (why) m.error = why; });
  try {
    const l0 = load().leads.find((x) => x.id === due.leadId); if (!l0) { transact((s) => { const m = outbox(s).find((x) => x.id === due.id); if (m) { m.status = "failed"; m.error = "The company was removed"; } }); return "failed"; }
    if (!due.now && !officeHours(l0.country, now)) { transact((s) => { const m = outbox(s).find((x) => x.id === due.id)!; m.at = nextSlot(l0.country, now, taken(s).filter((t) => t.toISOString() !== m.at), 0).toISOString(); }); return "waits"; }      // the computer slept over the planned time
    if (!(await inboxTick(true)) && due.step > 1) { later(30, "The mailbox does not answer, so it is not known whether they wrote back"); return "waits"; }
    const takes = await post.takes(due.to); if (takes === "unknown") { later(15, "The internet did not answer"); return "waits"; }
    if (takes === "no") { transact((s) => { const m = outbox(s).find((x) => x.id === due.id)!; if (m.status !== "waiting") return; m.status = "failed"; giveBack(s, m, `${m.to} cannot take mail: that domain has no mailbox`, `${m.to} does not exist or takes no mail`); const l = s.leads.find((x) => x.id === m.leadId); if (l?.email?.toLowerCase() === m.to) l.email = undefined; }); return "failed"; }
    const id = newId(b.user), mail = transact((s) => {                                            // looked at once more on fresh data, and written down before the line opens
      const m = outbox(s).find((x) => x.id === due.id), l = s.leads.find((x) => x.id === due.leadId); if (m?.status !== "waiting" || !l) return null; const never = s.sales?.never ?? [];
      if (["replied", "rfq", "won", "lost", "skip"].includes(l.status) || never.includes(m.to) || never.includes(firm(m.to)) || outbox(s).some((x) => x !== m && x.leadId === m.leadId && x.step === m.step && x.answer?.kind !== "bounce" && ["sent", "sending", "unsure"].includes(x.status))) { m.status = "stopped"; m.error = "They answered, or it had gone out before"; return null; }
      m.status = "sending"; m.messageId = id; mine.add(m.id); return structuredClone(m); }); if (!mail) return "stopped";
    const letter: OutLetter = { to: mail.to, subject: mail.subject, text: mail.body, ref: mail.ref }, done = (fn: (s: Store, m: OutMail, l?: Lead) => void) => transact((s) => { const m = outbox(s).find((x) => x.id === mail.id)!; fn(s, m, s.leads.find((x) => x.id === m.leadId)); });
    try {
      await post.send(b, letter, id);
      done((s, m, l) => { m.status = "sent"; m.sentAt = post.now().toISOString(); delete m.error; if (l) wentOut(l, { step: m.step, at: m.sentAt, mail: m.id }); audit(s, "Lead finder", "mail.sent", `${m.id} to ${l?.companyName ?? m.to}, letter ${m.step}`); });
      await post.copy(b, letter, id, post.now()).catch(() => done((_, m) => { m.nocopy = true; })); return "sent";
    } catch (e) {
      const x = e instanceof MailError ? e : new MailError((e as Error).message.slice(0, 200), "unsure");
      done((s, m, l) => { m.tries = (m.tries ?? 0) + 1;
        if (x.kind === "later" && m.tries < 4) { m.status = "waiting"; delete m.messageId; m.error = x.message; m.at = new Date(post.now().getTime() + 20 * m.tries * 60_000).toISOString(); return; }
        if (x.kind === "unsure") { m.status = "unsure"; m.error = x.message; if (l) wentOut(l, { step: m.step, at: post.now().toISOString(), mail: m.id }, false); audit(s, "Lead finder", "mail.unsure", m.id); return; }
        m.status = "failed"; giveBack(s, m, x.message); audit(s, "Lead finder", "mail.failed", `${m.id}: ${x.message}`); }); return load().sales!.outbox!.find((m) => m.id === mail.id)!.status;
    } finally { mine.delete(mail.id); }
  } finally { g.__mailing = false; }
}
export { UNDO_MIN };
