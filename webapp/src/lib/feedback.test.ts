import "./content/test-env";
import { test } from "node:test";
import assert from "node:assert/strict";
import { load, transact, propose } from "./store";
import { decide, expireStale } from "./governance";
import { recordFeedback, recordSent, mineRules, decideRule, candidateRules, similarity, wordDiff } from "./feedback";
import { editableText } from "./feedback-shared";
import { briefText, briefOf, withBrief } from "./agents/briefs";
import { redraftAfterReject } from "./redraft";
import { createOpsBot } from "./ops/bot";
import type { AiConfig, Transport } from "./ai/gateway";
import type { Api } from "./telegram-core";

const CFG: AiConfig = { baseUrl: "http://x", apiKey: "", model: "m", reviewModel: "m", priceInPerM: 0, priceOutPerM: 0, timeoutMs: 1000 };
const fu = (text: string, agent = "Follow-up agent") => transact((s) => propose(s, { agent, level: 2, title: "Follow up with Buyer X (quote nudge)", summary: "Quiet for 4 days.", detail: text, action: { type: "follow_up", data: { buyerId: "none", kind: "quote_nudge", text } } }));

test("reject with a reason: kept on the proposal, in the audit log and in the agent's feedback", () => {
  const p = fu("Dear Sir, kindly let us know about our offer of 20 t.");
  transact((s) => decide(s, p.id, "rejected", "owner", { reason: { code: "tone", text: "Too formal, no Dear Sir on WhatsApp" } }));
  const s = load(), q = s.proposals.find((x) => x.id === p.id)!;
  assert.deepEqual(q.reason, { code: "tone", text: "Too formal, no Dear Sir on WhatsApp" });
  assert.ok(s.audit.some((a) => a.event === "proposal.rejected" && a.detail.includes(p.id) && a.detail.includes("Tone or length")));
  const f = s.feedback!.at(-1)!; assert.equal(f.kind, "rejected"); assert.equal(f.agent, "Follow-up agent"); assert.equal(f.before, p.detail);
});

test("edit and approve: the owner's version is what gets approved, the agent's version is kept as feedback", () => {
  const p = fu("Dear Sir, kindly let us know about our offer of 20 t. Best regards.");
  assert.equal(editableText(p), p.detail);
  transact((s) => decide(s, p.id, "approved", "owner", { editedText: "Hi, any news on the 20 t offer?" }));
  const q = load().proposals.find((x) => x.id === p.id)!;
  assert.equal(q.detail, "Hi, any news on the 20 t offer?"); assert.equal((q.action.data as any).text, q.detail); assert.match(q.editedFrom!, /kindly/);
  const f = load().feedback!.at(-1)!; assert.equal(f.kind, "edited"); assert.ok(f.similarity! < 1);
  const order = transact((s) => propose(s, { agent: "Sales agent", level: 2, title: "Create order", summary: "x", action: { type: "create_order", data: { order: { id: "SO-9" } } } }));
  assert.throws(() => transact((s) => decide(s, order.id, "approved", "owner", { editedText: "x" })), /cannot be edited/, "orders are not free text");
});

test("repeated feedback becomes a candidate rule; only a confirmed rule reaches the brief, with numbers hidden", () => {
  const agent = "Finance agent";
  transact((s) => {
    recordFeedback(s, { agent, kind: "rejected", code: "tone", text: "Too pushy" });
    recordFeedback(s, { agent, kind: "rejected", code: "tone", text: "Softer, they paid late only once; never mention the USD 4,500 penalty" });
    recordFeedback(s, { agent, kind: "edited", before: "Please note the invoice is overdue. Kindly pay immediately to avoid penalties.", after: "Please note the invoice is overdue. Could you pay this week?", similarity: 0.4 });
    recordFeedback(s, { agent, kind: "edited", before: "Reminder: the invoice is due. Kindly arrange payment immediately to avoid penalties.", after: "Reminder: the invoice is due. Could you arrange payment?", similarity: 0.5 });
  });
  const c = candidateRules(load()).filter((r) => r.agent === agent);
  assert.ok(c.some((r) => r.key === "reject:tone" && /USD 4,500/.test(r.rule)), "the owner's latest words become the rule");
  assert.ok(c.some((r) => r.rule === 'Avoid the word "kindly".'));
  assert.ok(c.some((r) => r.rule === 'Avoid the word "penalties".'));
  assert.ok(!briefText(agent, load()).includes("Too pushy") && !briefText(agent, load()).includes("Softer"), "a candidate does nothing yet");
  const tone = c.find((r) => r.key === "reject:tone")!;
  transact((s) => decideRule(s, tone.id, "active"));
  const b = briefText(agent, load());
  assert.ok(b.includes("Rules the owner confirmed") && b.includes("Softer"), "confirmed rule is in the brief");
  assert.ok(!/4,500|4500/.test(b), "numbers never reach a prompt");
  assert.ok(b.includes("The owner made it"), "recent corrections are in the brief as examples");
  assert.equal(transact((s) => mineRules(s, agent)).length, 0, "the same evidence does not make the same rule twice");
});

test("every agent that calls a model has its own brief", () => {
  for (const a of ["RFQ agent", "Lead reader", "Conversation thinker", "Reply assistant", "Content studio agent", "Customer memory", "Freight memory", "Division 7 (Health)", "Quote agent", "Procurement agent", "Follow-up agent"]) assert.ok(briefOf(a), a);
  const sys = withBrief("Reply assistant", "TASK", { agentRules: [], feedback: [] });
  assert.ok(sys.startsWith("Your role: Draft the owner's next WhatsApp message") && sys.endsWith("Task:\nTASK"));
});

test("a rejected order proposal does not mark the buyer as lost", async () => {
  const { logLeadMessage } = await import("./agents/leadin");
  const { transactAsync } = await import("./store");
  const r = await transactAsync((s) => logLeadMessage(s, "+49 151 000 1111", "Please quote 1 x 20ft coconut shisha charcoal Premium, CIF Hamburg"));
  assert.equal(r.kind, "inquiry"); if (r.kind !== "inquiry") return;
  const p = transact((s) => propose(s, { agent: "Sales agent", level: 2, title: "Create order", summary: "x", action: { type: "create_order", data: { order: { id: "SO-7777" }, inquiryId: r.inquiry.id } } }));
  transact((s) => decide(s, p.id, "rejected", "owner", { reason: { code: "price" } }));
  const b = Object.values(load().buyers!).find((x) => x.id === r.buyer.id)!;
  assert.notEqual(b.stage, "lost"); assert.equal(b.counts.lost, 0);
});

test("one redraft: needs a reason it can act on and a model; numbers checked; a redraft is not redrafted", async () => {
  const p1 = fu("Dear Sir, kindly see our offer of 20 t at [PRICE]."); transact((s) => decide(s, p1.id, "rejected", "owner", { reason: { code: "timing" } }));
  assert.match((await redraftAfterReject(p1.id, { cfg: CFG })).note, /not now/);
  const p2 = fu("Dear Sir, kindly see our offer of 20 t."); transact((s) => decide(s, p2.id, "rejected", "owner", { reason: { code: "tone", text: "shorter" } }));
  assert.match((await redraftAfterReject(p2.id, { cfg: null })).note, /no language model/);
  assert.match(load().proposals.find((x) => x.id === p2.id)!.redraftNote!, /no language model/, "the reason is on the rejected proposal");

  let system = "";
  const bad: Transport = async (_c, _m, sys) => { system = sys; return { text: JSON.stringify({ text: "Hi, our offer of 25 t is still open.", changed: "shorter" }) }; };
  const p3 = fu("Dear Sir, kindly see our offer of 20 t. Best regards, KrakaCoal"); transact((s) => decide(s, p3.id, "rejected", "owner", { reason: { code: "tone", text: "Too formal" } }));
  assert.match((await redraftAfterReject(p3.id, { cfg: CFG, transport: bad })).note, /held back.*25/, "an invented number holds it back");
  assert.ok(system.startsWith("Your role: Decide who to contact again"), "the redraft runs with the Follow-up agent's own brief");

  const good: Transport = async () => ({ text: JSON.stringify({ text: "Hi, is our 20 t offer still of interest?", changed: "Shorter and less formal." }) });
  const p4 = fu("Dear Sir, kindly see our offer of 20 t. Best regards, KrakaCoal"); transact((s) => decide(s, p4.id, "rejected", "owner", { reason: { code: "tone", text: "Too formal" } }));
  const r = await redraftAfterReject(p4.id, { cfg: CFG, transport: good });
  assert.ok(r.proposal); assert.equal(r.proposal!.redraftOf, p4.id); assert.equal(r.proposal!.status, "pending");
  assert.equal((r.proposal!.action.data as any).text, "Hi, is our 20 t offer still of interest?");
  assert.match(r.proposal!.summary, /Too formal/); assert.equal(load().proposals.find((x) => x.id === p4.id)!.redraftId, r.proposal!.id);
  assert.match((await redraftAfterReject(p4.id, { cfg: CFG, transport: good })).note, /Already redrafted/);
  transact((s) => decide(s, r.proposal!.id, "rejected", "owner", { reason: { code: "tone" } }));
  assert.match((await redraftAfterReject(r.proposal!.id, { cfg: CFG, transport: good })).note, /already the redraft/);
});

test("proposals left for 21 days are closed by the system, which is not counted as the owner's feedback", () => {
  const p = fu("Old follow-up");
  transact((s) => { s.proposals.find((x) => x.id === p.id)!.createdAt = new Date(Date.now() - 22 * 86400000).toISOString(); });
  const n = (load().feedback ?? []).length;
  assert.deepEqual(transact((s) => expireStale(s)).includes(p.id), true);
  const q = load().proposals.find((x) => x.id === p.id)!;
  assert.equal(q.status, "rejected"); assert.equal(q.reason!.code, "timing"); assert.equal((load().feedback ?? []).length, n);
  assert.ok(load().audit.some((a) => a.actor === "system (expired)"));
});

test("what the owner sent vs what the Leads bot suggested", () => {
  assert.ok(similarity("Hi, which grade do you need?", "Hi, which grade do you need now?") > 0.6);
  assert.deepEqual(wordDiff("kindly send the grade", "send the grade").removed, ["kindly"]);
  const id = transact((s) => { const b = Object.values(s.buyers!)[0]; b.suggestion = { t: new Date().toISOString(), text: "Merhaba, hangi kaliteyi istersiniz?" }; return b.id; });
  assert.equal(transact((s) => recordSent(s, id, "Merhaba, hangi kaliteyi istersiniz?"))!.kind, "sent_as_is");
  transact((s) => { s.buyers![id].suggestion = { t: new Date().toISOString(), text: "Merhaba, hangi kaliteyi ve boyutu istersiniz? Fiyatlarımız çok iyi." }; });
  const f = transact((s) => recordSent(s, id, "Hangi kaliteyi istersiniz?"))!;
  assert.equal(f.kind, "sent_diff"); assert.equal(f.agent, "Reply assistant"); assert.ok(!load().buyers![id].suggestion, "used once");
  assert.equal(transact((s) => recordSent(s, id, "anything")), null, "no suggestion, nothing to compare");
});

test("Bot Operasi: Reject asks why, Edit approves the owner's version, /rules confirms a rule", async () => {
  const sent: any[] = []; const api: Api = { call: async (method, params) => { sent.push({ method, params }); return { ok: true }; }, download: async () => Buffer.alloc(0) };
  const last = () => sent.filter((x) => x.method === "sendMessage").at(-1)!.params;
  transact((s) => { s.settings.opsBot = { chatId: 42 }; });
  const bot = createOpsBot(api), msg = (text: string) => bot.handle({ message: { chat: { id: 42 }, text } }), cb = (data: string) => bot.handle({ callback_query: { id: "q", data, message: { chat: { id: 42 } } } });
  const p = fu("Dear Sir, kindly reply.");
  await cb(`rj:${p.id}`); assert.match(last().text, /Why not\?/); assert.ok(JSON.stringify(last().reply_markup).includes(`rc:tone:${p.id}`));
  await cb(`rc:tone:${p.id}`); assert.match(last().text, /In a few words/);
  await msg("No Dear Sir on WhatsApp");
  const q = load().proposals.find((x) => x.id === p.id)!; assert.equal(q.status, "rejected"); assert.equal(q.reason!.text, "No Dear Sir on WhatsApp");
  assert.equal(q.agent, "Follow-up agent"); assert.match(last().text, /redraft|Redraft|model/i, "the owner hears what happened next");
  const e = fu("Dear Sir, kindly reply soon.");
  await cb(`ed:${e.id}`); assert.equal(last().text, "Dear Sir, kindly reply soon.", "the current text comes back to copy");
  await msg("Hi, any news?");
  const eq = load().proposals.find((x) => x.id === e.id)!; assert.equal(eq.status, "approved"); assert.equal(eq.detail, "Hi, any news?");
  transact((s) => { recordFeedback(s, { agent: "Quote agent", kind: "rejected", code: "facts", text: "Say FOB Semarang" }); recordFeedback(s, { agent: "Quote agent", kind: "rejected", code: "facts", text: "Always FOB Semarang" }); });
  await msg("/rules"); const card = sent.filter((x) => x.method === "sendMessage").find((x) => /FOB Semarang/.test(x.params.text))!;
  const rid = JSON.stringify(card.params.reply_markup).match(/ru:a:(RU[^"]+)/)![1];
  await cb(`ru:a:${rid}`); assert.match(last().text, /Confirmed for the Quote agent/);
  assert.ok(briefText("Quote agent", load()).includes("Always FOB Semarang"));
});
