import "../content/test-env";
import { test } from "node:test";
import assert from "node:assert/strict";
import { load, transact } from "../store";
import { decide } from "../governance";
import { outreachDraft } from "../agents/leads";
import { proposeOutreach, unwritten, lettersTick } from "../sales/run";
import { splitLetter } from "../sales/letter";
import type { Lead, Store } from "../types";
import { boxConfig, build, isAddress, MailError, packSecret, takesMail, FREE, type InMail, type OutLetter } from "./box";
import { nextSlot, officeHours, local } from "./when";
import { clocks, inboxTick, letterToSend, outbox, outboxTick, ownWords, post, queue, saysNo, sendCheck, sendNow, stopMail } from "./outbox";

const BOX = { user: "sales@box.example", password: "x", name: "Iko, KrakaCoal", place: "Central Java, Indonesia", postal: false, smtp: { host: "s", port: 465 }, imap: { host: "i", port: 993 } }, TUE = "2027-01-12T09:00:00Z";
const lead = (id: string, o: Partial<Lead> = {}): Lead => ({ id, companyName: `Firm ${id}`, country: "United Kingdom", type: "importer", email: `buying@${id}.example`, website: `https://${id}.example`, notes: "Hookah wholesaler, coconut charcoal", source: "buyer researcher", status: "new", score: 80, tier: "A", reasons: [], flags: [], outreach: [], createdAt: "", ...o });
/** A clean store, a clock, and a pretend mail server that writes down what it gets. */
function world() {
  let clock = new Date(TUE); const sent: OutLetter[] = [], inbox: InMail[] = [], w = { sent, inbox, fail: undefined as Error | undefined, readFails: false, takes: "yes" as "yes" | "no" | "unknown", set: (t: string | number | Date) => { clock = new Date(t); }, now: () => clock };
  transact((s) => { Object.assign(s, { leads: [], proposals: [], sales: { letters: 99 }, events: [], buyers: {}, inquiries: [] }); }); const g = globalThis as Record<string, unknown>; for (const k of ["__mailing", "__mailSending", "__inboxAt", "__inboxOk"]) delete g[k];
  Object.assign(post, { box: () => BOX, now: () => clock, takes: async () => w.takes, copy: async () => undefined, send: async (_: unknown, l: OutLetter) => { if (w.fail) throw w.fail; sent.push(l); }, read: async (_: unknown, since: Date, visit: (m: InMail) => Promise<void>) => { if (w.readFails) throw new Error("no answer"); for (const m of inbox) if (Date.parse(m.at) >= since.getTime()) await visit(m); return inbox.length; } });
  return w;
}
const add = (l: Lead, step: 1 | 2 | 3 = 1) => transact((s) => { if (!s.leads.some((x) => x.id === l.id)) s.leads.push(l); const x = s.leads.find((y) => y.id === l.id)!; return proposeOutreach(s, x, step, { ...splitLetter(outreachDraft(x, step))!, meaning: "", lang: "en", byModel: false }).id; });
const L = (id: string) => load().leads.find((x) => x.id === id)!, P = (id: string) => load().proposals.find((x) => x.id === id)!, M = (id: string) => outbox(load()).filter((m) => m.leadId === id).at(-1)!;
const yes = (id: string, send = {}) => transact((s) => decide(s, id, "approved", "owner", { send })), due = (w: ReturnType<typeof world>, id: string) => w.set(Date.parse(M(id).at) + 1000);
const mail = (o: Partial<InMail> & { say?: string }): InMail => ({ id: `<${Math.random()}@in>`, from: "", subject: "", at: new Date().toISOString(), refs: [], auto: false, bounce: false, text: async () => o.say ?? "", ...o });

test("time: office hours there, their weekend, holidays, 12 minutes apart, ten a day", () => {
  assert.ok(officeHours("Germany", new Date("2027-01-12T08:00:00Z"))); assert.ok(!officeHours("Germany", new Date("2027-01-12T07:59:00Z"))); assert.ok(!officeHours("Germany", new Date("2027-01-12T15:00:00Z"))); assert.ok(!officeHours("Germany", new Date("2027-01-09T10:00:00Z")), "Saturday"); assert.ok(officeHours("Saudi Arabia", new Date("2027-01-10T08:00:00Z")), "Sunday is a working day there"); assert.ok(!officeHours("Saudi Arabia", new Date("2027-01-08T08:00:00Z")), "Friday is not"); assert.ok(!officeHours("Germany", new Date("2027-01-01T10:00:00Z")));
  const now = new Date(TUE), a = nextSlot("United Kingdom", now, []); assert.equal(a.toISOString(), "2027-01-12T09:10:00.000Z", "never before ten minutes have passed"); assert.equal(nextSlot("United Kingdom", now, [a]).toISOString(), "2027-01-12T09:22:00.000Z"); assert.equal(nextSlot("United States", now, []).toISOString(), "2027-01-12T14:00:00.000Z"); assert.equal(nextSlot("United Kingdom", new Date("2027-01-15T16:30:00Z"), []).toISOString(), "2027-01-18T09:00:00.000Z", "Friday evening: Monday morning");
  const many: Date[] = []; for (let i = 0; i < 12; i++) many.push(nextSlot("United Kingdom", now, many)); assert.equal(many.filter((d) => local(d, "UTC").date === "01-12").length, 10); assert.ok(many[10].getTime() - many[0].getTime() >= 86_400_000);
  assert.deepEqual(clocks("2027-01-12T09:10:00Z", "United Kingdom"), { here: "Tue 12 Jan, 16:10", there: "09:10" });
});

test("the mailbox: the password keeps every sign, no half settings, a letter is plain text with a way to say no", async () => {
  const env = { MAIL_USER: "Sales@Box.example", MAIL_PASSWORD: packSecret("a#b$c 'd\""), MAIL_SMTP: "smtp.box.example", MAIL_IMAP: "imap.box.example:993" }, b = boxConfig(env)!; assert.equal(b.password, "a#b$c 'd\""); assert.deepEqual([b.user, b.smtp.port, b.imap.port, b.postal], ["sales@box.example", 465, 993, false]); assert.ok(!/[#$'" ]/.test(env.MAIL_PASSWORD)); for (const k of Object.keys(env)) assert.equal(boxConfig({ ...env, [k]: "" }), null, k);
  const raw = (await build(b, { to: "a@b.example", subject: "Coal\r\nBcc: x@y.example", text: "Hello\nThere", ref: "<1@x>" }, "<2@box.example>")).toString(); assert.ok(!/^Bcc:/m.test(raw), "a line break in the subject adds no receiver"); assert.match(raw, /^List-Unsubscribe: <mailto:sales@box\.example\?subject=no>/m); assert.match(raw, /^In-Reply-To: <1@x>/m); assert.match(raw, /^Message-ID: <2@box\.example>/m); assert.match(raw, /^Content-Type: text\/plain/m); assert.ok(!/<html|<img/i.test(raw));
  for (const a of ["a@b", "a b@c.de", "a@b..de", "a@b.de\nx", "<a@b.de>", ""]) assert.ok(!isAddress(a), a); assert.ok(FREE.test("gmail.com") && !FREE.test("krakacoal.com"));
  const err = (code: string) => async () => { throw Object.assign(new Error(code), { code }); }; assert.equal(await takesMail("a@b.example", { resolveMx: async () => [{ exchange: "m", priority: 1 }], resolve4: err("ENODATA") } as never), "yes"); const only = (...known: string[]) => async (d: string) => { if (known.includes(d)) return [{ exchange: "m", priority: 1 }]; throw Object.assign(new Error("x"), { code: "ENOTFOUND" }); }; assert.equal(await takesMail("a@b.example", { resolveMx: only("gmail.com"), resolve4: err("ENOTFOUND") } as never), "no"); assert.equal(await takesMail("a@b.example", { resolveMx: only(), resolve4: err("ENOTFOUND") } as never), "unknown", "a network that finds nothing at all proves nothing"); assert.equal(await takesMail("a@b.example", { resolveMx: err("ENODATA"), resolve4: async () => ["1.2.3.4"] } as never), "yes", "no MX, but a server"); assert.equal(await takesMail("a@b.example", { resolveMx: async () => [{ exchange: "", priority: 0 }], resolve4: err("ENOTFOUND") } as never), "no", "the domain says it takes no mail"); assert.equal(await takesMail("a@b.example", { resolveMx: err("ETIMEOUT"), resolve4: err("ETIMEOUT") } as never), "unknown", "no internet is not a no");
});

test("who gets no letter: no consent, said no, answered, wrong charcoal, blanks, claims, unseen address, the United States without a postal address", () => {
  world(); const s = structuredClone(load()) as Store, ok = "Subject: Charcoal\n\nWe export coconut shisha charcoal by the container from Central Java. Shall I send the specification?", c = (o: Partial<Lead>, d = ok, step = 1) => sendCheck(s, lead("x", o), d, step); assert.deepEqual(c({}), { need: {} });
  assert.match(c({ country: "Germany" }).need.agreed!, /agreed/); assert.match(c({ country: "Saudi Arabia" }).need.agreed!, /not confirmed/); assert.match(c({ prospect: { emailSeen: false, evidence: "", arm: { market: "", category: "coconut", angle: "" } } as never }).need.seen!, /not seen on their own website/); assert.match(c({ country: "United States" }).no!, /postal address/);
  for (const [o, re] of [[{ email: undefined }, /no e-mail/], [{ email: "sales@box.example" }, /your own/], [{ status: "replied" }, /answered already/], [{ status: "skip" }, /set aside/]] as [Partial<Lead>, RegExp][]) assert.match(c(o).no!, re);
  assert.match(c({}, "Subject: Hi\n\nHello [name], we export coconut shisha charcoal by the full container from Java.").no!, /blank/); assert.match(c({}, "Subject: Hi\n\nWe export coconut shisha charcoal, the cheapest price guaranteed, delivery guaranteed on the same day.").no!, /proven facts/); assert.match(c({ notes: "Imports charcoal for restaurants" }).no!, /another charcoal/); assert.match(c({}, ok, 2).no!, /did not send the letter before/);
  s.sales = { never: ["x.example"] }; assert.match(c({}).no!, /not to be written to/); s.sales = { never: ["a@gmail.com"] }; assert.equal(c({ email: "b@gmail.com" }).no, undefined, "one no at a free address is not a no for all"); post.box = () => null; assert.match(c({}).no!, /no mailbox/);
});

test("approve and send: planned, sent once, written down; without the tick nothing changes at all", async () => {
  const w = world(), de = add(lead("de", { country: "Germany" })), before = JSON.stringify(P(de)); assert.throws(() => yes(de), /Tick first: They agreed/); assert.equal(JSON.stringify(P(de)), before, "a refusal leaves the proposal as it was"); yes(de, { agreed: true }); assert.equal(P(de).status, "approved"); assert.equal(M("de").status, "waiting"); assert.equal(L("de").status, "contacted"); assert.ok(!unwritten(load()).some((l) => l.id === "de"), "no second first letter meanwhile");
  await outboxTick(); assert.equal(w.sent.length, 0); due(w, "de"); await Promise.all([outboxTick(), outboxTick(), outboxTick()]); await outboxTick(); assert.equal(w.sent.length, 1, "three looks at once send one letter"); assert.equal(M("de").status, "sent"); assert.equal(L("de").nextAction, new Date(w.now().getTime() + 4 * 86_400_000).toISOString().slice(0, 10)); assert.match(w.sent[0].text, /krakacoal\.com\nCentral Java, Indonesia$/);
  assert.throws(() => transact((s) => queue(s, P(de), s.leads[0], 1, { agreed: true })), /sent already/); const two = add(lead("de2", { email: "info@de.example" })); assert.throws(() => yes(two), /less than three days ago/, "two letters to one company");
  const own = add(lead("own")); transact((s) => decide(s, own, "approved")); assert.equal(M("own"), undefined, "a plain yes sends nothing"); assert.equal(L("own").outreach.length, 1);
});

test("what the owner changed is what goes out; stop and send now", async () => {
  const w = world(), a = add(lead("a")); transact((s) => decide(s, a, "approved", "owner", { send: {}, editedText: "Subject: My own words\n\nGood morning, we export coconut shisha charcoal. May I send you the specification?" })); due(w, "a"); await outboxTick(); assert.equal(w.sent[0].subject, "My own words"); assert.ok(w.sent[0].text.startsWith("Good morning, we export"));
  const b = add(lead("b")); yes(b); transact((s) => stopMail(s, M("b").id)); assert.equal(P(b).status, "pending"); assert.match(P(b).summary, /^You stopped it\. Nothing was sent\./); assert.deepEqual([L("b").status, L("b").outreach.length], ["new", 0]); due(w, "b"); await outboxTick(); assert.equal(w.sent.length, 1); yes(b); assert.equal(M("b").status, "waiting", "it can be approved again"); w.set("2027-01-12T22:00:00Z"); transact((s) => sendNow(s, M("b").id)); await outboxTick(); assert.equal(w.sent.length, 2, "now means now, also in the evening"); assert.throws(() => transact((s) => stopMail(s, M("b").id)), /Too late/);
});

test("trouble: a stop in the middle, a broken line, a refused address, no internet, a computer that slept", async () => {
  const w = world(), a = add(lead("a")); yes(a); transact((s) => { s.sales!.outbox![0].status = "sending"; }); due(w, "a"); await outboxTick(); assert.equal(M("a").status, "unsure"); await outboxTick(); assert.equal(w.sent.length, 0, "KCMAS was stopped while sending: never again by itself");
  const b = add(lead("b")); yes(b); due(w, "b"); w.fail = new MailError("line broke", "unsure"); await outboxTick(); w.fail = undefined; assert.equal(M("b").status, "unsure"); w.set(w.now().getTime() + 86_400_000); await outboxTick(); assert.equal(w.sent.length, 0);
  const c = add(lead("c")); yes(c); due(w, "c"); w.fail = new MailError("no such user", "refused"); await outboxTick(); assert.deepEqual([M("c").status, P(c).status, L("c").status], ["failed", "pending", "new"]);
  const d = add(lead("d")); w.fail = undefined; yes(d); due(w, "d"); w.takes = "unknown"; await outboxTick(); assert.equal(M("d").status, "waiting", "no internet: later"); w.takes = "no"; due(w, "d"); await outboxTick(); assert.equal(M("d").status, "failed"); assert.equal(L("d").email, undefined); w.takes = "yes";
  const e = add(lead("e")); w.set("2027-01-14T15:00:00Z"); yes(e); w.set("2027-01-15T22:00:00Z"); await outboxTick(); assert.equal(w.sent.length, 0, "slept over it: not at night"); assert.equal(M("e").at, "2027-01-18T09:00:00.000Z"); due(w, "e"); await outboxTick(); assert.equal(w.sent.length, 1);
  const f = add(lead("f")); yes(f); w.fail = new MailError("away", "later"); for (let i = 0; i < 4; i++) { due(w, "f"); await outboxTick(); } assert.equal(M("f").status, "failed", "four tries, then the owner hears it"); assert.equal(P(f).status, "pending");
});

test("answers: an answer stops everything, a no is for ever, a returned letter takes the address away, out of office is nothing", async () => {
  const w = world(), now = Date.now(); w.set(now); for (const id of ["a", "b", "c", "d"]) { const p = add(lead(id)); yes(p); transact((s) => sendNow(s, M(id).id)); await outboxTick(); } assert.equal(w.sent.length, 4); const late = new Date(now + 60_000).toISOString(); let opened = 0;
  w.inbox.push(mail({ from: "tom@a.example", at: late, say: "Hello, please send the price.\n\nOn Tue Iko wrote:\n> a short \"no\" is enough" }), mail({ from: "x@elsewhere.example", refs: [M("b").messageId!], at: late, say: "Nein, danke." }), mail({ from: "mailer-daemon@mx.example", bounce: true, auto: true, at: late, say: "Final-Recipient: rfc822; buying@c.example\nAction: failed" }), mail({ from: "buying@d.example", auto: true, at: late, say: "I am away" }), mail({ from: "news@shop.example", at: late, text: async () => { opened++; return "buy"; } }));
  const next = add(L("a"), 2); w.set(now + 120_000); assert.ok(await inboxTick(true)); assert.equal(L("a").status, "replied"); assert.equal(M("a").answer!.text, "Hello, please send the price."); assert.equal(P(next).status, "rejected", "the second letter is off the table"); assert.equal(L("b").status, "skip"); assert.ok(load().sales!.never!.includes("b.example")); assert.equal(L("c").email, undefined); assert.equal(L("d").status, "contacted"); assert.equal(M("d").answer, undefined); assert.equal(opened, 0, "other mail is not opened");
  assert.ok(load().events!.some((e) => e.notices.some((n) => /Firm a answered your letter/.test(n))));
});

test("the second letter: only after a look into the mailbox, never after an answer", async () => {
  const w = world(), now = Date.now(); w.set(now); const p = add(lead("a")); yes(p); transact((s) => sendNow(s, M("a").id)); await outboxTick(); w.set(now + 4 * 86_400_000); const two = add(L("a"), 2); yes(two); assert.equal(M("a").step, 2); assert.equal(M("a").ref, outbox(load())[0].messageId, "it answers the first one"); transact((s) => sendNow(s, M("a").id));
  w.readFails = true; await outboxTick(); assert.equal(w.sent.length, 1, "the mailbox is silent: it waits"); assert.match(M("a").error!, /not known whether they wrote back/); w.readFails = false; w.inbox.push(mail({ from: "buying@a.example", at: new Date(now + 3 * 86_400_000).toISOString(), say: "Yes, tell me more" })); w.set(Date.parse(M("a").at) + 1000); await outboxTick(); assert.equal(w.sent.length, 1, "they had answered"); assert.equal(M("a").status, "stopped"); assert.equal(L("a").status, "replied");
});

test("a letter about the wrong charcoal cannot be approved, and the right one stands there at once, also when the writer fails", async () => {
  world(); const l = lead("g", { country: "United Kingdom", notes: "Wholesaler importing charcoal from Namibia for retail and gastronomy, restaurant charcoal" }); transact((s) => { s.leads.push(l, lead("h", { notes: "BBQ charcoal importer" })); for (const [id, x] of [["P1", "g"], ["P2", "h"]]) s.proposals.push({ id, agent: "Lead finder", title: "Outreach 1/3", summary: "", detail: "Subject: coconut shisha charcoal from Indonesia\n\nDear Sir/Madam,\n\nI am writing from PT. Kraka Coal Indonesia. We export coconut shisha charcoal, lab-verified per batch.", action: { type: "send_outreach", data: { leadId: x, step: 1 } }, level: 2, status: "pending", createdAt: "" }); });
  assert.match(letterToSend(load(), P("P1"))!.wrong!, /another charcoal/); for (const o of [{}, { send: {} }]) assert.throws(() => transact((s) => decide(s, "P1", "approved", "owner", o)), /another charcoal/); assert.equal(P("P1").status, "pending");
  let n = 0; assert.equal(await lettersTick(async () => { n++; throw new Error("plan paused"); }), 2); assert.equal(n, 2, "one failure does not stop the next"); for (const id of ["P1", "P2"]) { assert.match(P(id).detail!, /coconut shell BBQ briquettes/); assert.equal(letterToSend(load(), P(id))!.wrong, undefined); } assert.equal(await lettersTick(), 0);
});

test("a no in many ways and languages, and what is not a no", () => {
  for (const t of ["No", "no.", "No, thank you", "Nein danke", "Non merci", "Hayır", "لا شكرا", "Please remove us from your list", "Not interested, sorry", "Kein Interesse", "STOP emailing us please", "Unsubscribe"]) assert.ok(saysNo(t), t);
  for (const t of ["Yes please", "No problem, send me the price?", "Now we need one container", "Nothing yet, but send your price list for hardwood. We buy two containers a month from Namibia and we would like to compare your specification with what we get today, also the size of the pieces and how you pack them for the shop.", "Hello,\n\nOn Tue, 12 Jan 2027 Iko wrote:\n> a short \"no\" is enough", "Noor speaking, please call"]) assert.ok(!saysNo(t), t);
  assert.equal(ownWords("Danke!\r\n\r\nAm Di., 12. Jan. 2027 um 10:00 schrieb Iko <a@b.c>:\r\n> x"), "Danke!"); assert.equal(ownWords("Price?\n-----Original Message-----\nFrom: Iko"), "Price?");
});
