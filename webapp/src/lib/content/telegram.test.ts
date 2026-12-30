import "./test-env";
import { test } from "node:test";
import assert from "node:assert/strict";
import sharp from "sharp";
import { load, save, transact, propose } from "../store";
import { createBot, parts, type Api } from "./telegram";
import { contentSettings, makeBrief } from "./plan";
import { localDate } from "./day";

function mock() {
  const sent: { method: string; params: any }[] = []; let photo: Buffer | null = null;
  const api: Api = { call: async (method, params) => { sent.push({ method, params }); if (method === "getFile") return { file_path: "photos/x.jpg" }; return { ok: true }; }, download: async () => photo! };
  return { api, sent, setPhoto: (b: Buffer) => { photo = b; }, texts: () => sent.filter((x) => x.method === "sendMessage").map((x) => x.params.text as string) };
}
const msg = (chat: number, text: string, extra: Record<string, unknown> = {}) => ({ update_id: 1, message: { chat: { id: chat }, text, ...extra } });
const cb = (chat: number, data: string) => ({ update_id: 2, callback_query: { id: "q", data, message: { chat: { id: chat } } } });

test("telegram: pairing needs the one-time code; other chats are refused", async () => {
  const m = mock(), bot = createBot(m.api);
  transact((s) => { s.settings.content = { ...contentSettings(s), telegram: { pairCode: "123456" } }; });
  await bot.handle(msg(42, "/pair 000000")); assert.match(m.texts().at(-1)!, /wrong or expired/);
  await bot.handle(msg(42, "/today")); assert.equal(m.texts().at(-1), "This is a private bot.");
  await bot.handle(msg(42, "/pair 123456")); assert.match(m.texts().at(-1)!, /^Paired/); assert.equal(contentSettings(load()).telegram?.chatId, 42); assert.equal(contentSettings(load()).telegram?.pairCode, undefined, "the code works once");
  await bot.handle(msg(7, "/ok")); assert.equal(m.texts().at(-1), "This is a private bot."); const n = m.sent.length; await bot.handle(msg(7, "/ok")); assert.equal(m.sent.length, n, "refused only once, then ignored");
});

test("telegram: /ok approves through the same governance as Today; change requests and skip work; nothing else is decided", async () => {
  const m = mock(), bot = createBot(m.api), date = localDate();
  transact((s) => { s.settings.content = { ...contentSettings(s), telegram: { chatId: 42 } }; const d = makeBrief(s, date, new Date().toISOString(), { line: "coconut", angle: "burn" }); const p = propose(s, { agent: "Content studio agent", level: 2, title: "Post today's content", summary: "", action: { type: "publish_content", data: { dayId: d.id } } }); d.status = "awaiting-owner"; d.proposalId = p.id; s.contentDays = [d]; });
  await bot.handle(msg(42, "/ok"));
  const s = load(); assert.equal(s.contentDays![0].status, "approved"); assert.equal(s.proposals.find((p) => p.id === s.contentDays![0].proposalId)!.status, "approved");
  assert.ok(s.audit.some((a) => a.actor === "owner (Telegram)" && a.event === "proposal.approved"), "audit says where the decision came from");
  await bot.handle(msg(42, "/ok")); assert.match(m.texts().at(-1)!, /nothing waiting|no version waiting/i, "cannot approve twice");
  transact((st) => { const d = st.contentDays![0]; const p = propose(st, { agent: "Content studio agent", level: 2, title: "Post", summary: "", action: { type: "publish_content", data: {} } }); d.status = "awaiting-owner"; d.proposalId = p.id; });
  await bot.handle(cb(42, "chg")); assert.match(m.texts().at(-1)!, /What should change/);
  await bot.handle(msg(42, "brighter please")); assert.match(m.texts().at(-1)!, /Re-editing with: brighter/); assert.equal(load().contentDays![0].status === "changes" || load().contentDays![0].status === "editing" || load().contentDays![0].status === "failed", true);
});

test("telegram: a photo from the phone goes into the library only after line, shot type and rights are chosen", async () => {
  const m = mock(), bot = createBot(m.api);
  transact((s) => { s.settings.content = { ...contentSettings(s), telegram: { chatId: 42 } }; });
  m.setPhoto(await sharp({ create: { width: 1600, height: 1200, channels: 3, background: { r: 90, g: 60, b: 40 } } }).composite([{ input: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="1200"><g stroke="#fff" stroke-width="6">' + Array.from({ length: 40 }, (_, i) => `<line x1="${i * 40}" y1="0" x2="${1600 - i * 40}" y2="1200"/>`).join("") + "</g></svg>") }]).jpeg().toBuffer());
  const before = (load().contentAssets ?? []).length;
  await bot.handle(msg(42, "", { photo: [{ file_id: "small", file_unique_id: "s", file_size: 1000 }, { file_id: "big", file_unique_id: "u1", file_size: 300000 }] })); assert.match(m.texts().at(-1)!, /Which product line/);
  await bot.handle(cb(42, "line:tamarind")); assert.match(m.texts().at(-1)!, /Which kind of shot/);
  await bot.handle(cb(42, "shot:product")); assert.match(m.texts().at(-1)!, /right to use/);
  await bot.handle(cb(42, "rights:yes")); assert.match(m.texts().at(-1)!, /^Added to the library/);
  const a = load().contentAssets![0]; assert.equal((load().contentAssets ?? []).length, before + 1); assert.deepEqual([a.line, a.shot, a.source, a.rights], ["tamarind", "product", "telegram", true]);
  assert.equal(m.sent.find((x) => x.method === "getFile")?.params.file_id, "big", "the largest size is downloaded");
  await bot.handle(msg(42, "", { video: { file_id: "v", file_unique_id: "v", file_size: 30 * 1024 * 1024 } })); assert.match(m.texts().at(-1)!, /up to 20 MB/);
  await bot.handle(msg(42, "", { photo: [{ file_id: "big2", file_unique_id: "u2", file_size: 1000 }] })); await bot.handle(cb(42, "line:coconut")); await bot.handle(cb(42, "shot:product")); await bot.handle(cb(42, "rights:no"));
  assert.match(m.texts().at(-1)!, /Not added/); assert.equal((load().contentAssets ?? []).length, before + 1);
  void save;
});

test("telegram: a caption longer than one message comes in parts, nothing is lost", () => {
  const text = Array.from({ length: 30 }, (_, i) => `Block ${i} ${"word ".repeat(40)}`.trim()).join("\n\n"), out = parts(text); assert.ok(out.length > 1 && out.every((x) => x.length <= 3900)); assert.equal(out.join("\n\n"), text); assert.deepEqual(parts("short\n\ntext"), ["short\n\ntext"]); assert.equal(parts("x".repeat(9000)).join("").length, 9000);
});
