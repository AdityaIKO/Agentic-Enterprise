import "../content/test-env";
import { test } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { load, transact } from "../store";
import { DATA_DIR } from "../content/media";
import { chatInZip, readChat } from "./wa-export";
import { addChat, buyerOfNumber, flushHeld, heldChats, notBuyer } from "./chats";
import { takeEvent } from "./wa-flow";
import { EVENTS, connectHook, fromYCloud, ownNumber, ycloudSigned, ycloudText, ycloudTick } from "../ycloud";
import { downloadMedia } from "../whatsapp";
import { POST as chatsRoute } from "@/app/api/chats/route";
import { POST as hookRoute } from "@/app/api/whatsapp/ycloud/route";

const OWN = "+6281200000001", day = (iso: string) => iso.slice(0, 16), now = Date.parse("2026-12-29T12:00:00+07:00"), local = (y: number, mo: number, d: number, h: number, m: number) => new Date(y, mo - 1, d, h, m).toISOString();
const post = (b: unknown) => chatsRoute(new Request("http://x/", { method: "POST", body: JSON.stringify(b) }));

test("reading a chat: iPhone, Android and WhatsApp Web, English and Indonesian, day or month first", () => {
  const ios = readChat("\u200e[27/12/2026, 10.32.15] Ahmed Test: \u200eMessages and calls are end-to-end encrypted.\n[27/12/2026, 10.32.15] Ahmed Test: Hello, price for 1x40ft coconut cubes?\nDelivered to Jeddah\n[27/12/2026, 11.05.01] Kraka Coal: Hello Ahmed, USD 1,150 per ton\n\u200e[28/12/2026, 09.00.00] Ahmed Test: \u200eimage omitted\n[28/12/2026, 09.01.00] Ahmed Test: This message was deleted.", "WhatsApp Chat - Ahmed Test.zip", now);
  assert.equal(ios.us, "Kraka Coal"); assert.equal(ios.lines[1].text, "Hello, price for 1x40ft coconut cubes?\nDelivered to Jeddah"); assert.equal(day(ios.lines[1].t), day(local(2026, 12, 27, 10, 32))); assert.match(ios.lines[3].text, /open it in WhatsApp/); assert.equal(ios.lines.length, 4);
  const droid = readChat("12/27/26, 10:32 PM - Messages and calls are end-to-end encrypted. Tap to learn more.\n12/27/26, 10:32 PM - +966 55 123 4567: Salam, fob price: 25 mm?\n12/28/26, 1:05 AM - Iko: Wa alaikum salam\n12/28/26, 1:06 AM - Iko: <Media omitted>", "WhatsApp Chat with +966 55 123 4567.txt", now);
  assert.equal(droid.skipped, 1); assert.equal(droid.us, "Iko"); assert.equal(droid.phone, "+966 55 123 4567"); assert.equal(day(droid.lines[0].t), day(local(2026, 12, 27, 22, 32))); assert.equal(droid.lines[0].text, "Salam, fob price: 25 mm?");
  const web = readChat("[10:32 AM, 12/9/2026] Mehmet: Merhaba\n[10:40 AM, 12/10/2026] PT Kraka Coal: Merhaba Mehmet\n[9:01 AM, 12/11/2026] Mehmet: Fiyat?", "", now); assert.equal(day(web.lines[2].t), day(local(2026, 12, 11, 9, 1)), "read as day first these would lie apart or ahead"); assert.equal(web.us, "PT Kraka Coal");
  const webId = readChat("[10.32, 9/12/2026] Mehmet: Merhaba\n[10.40, 10/12/2026] Me: Halo", "", now); assert.equal(day(webId.lines[0].t), day(local(2026, 12, 9, 10, 32))); assert.equal(webId.us, undefined, "two names and no hint: the owner is asked");
  assert.equal(day(readChat("2026/12/27 10:32 - A: hi", "", now).lines[0].t), day(local(2026, 12, 27, 10, 32))); assert.equal(day(readChat("27.12.26, 10:32 - A: hallo", "", now).lines[0].t), day(local(2026, 12, 27, 10, 32)));
  assert.deepEqual(readChat("just some words\nand more", "", now).lines, []);
});

/** A small zip the way an iPhone makes it: one picture and the chat. */
function zip(files: [string, Buffer, boolean][]): ArrayBuffer {
  const parts: Buffer[] = [], dir: Buffer[] = []; let at = 0;
  for (const [name, data, pack] of files) { const n = Buffer.from(name), d = pack ? zlib.deflateRawSync(data) : data, l = Buffer.alloc(30); l.writeUInt32LE(0x04034b50, 0); l.writeUInt16LE(pack ? 8 : 0, 8); l.writeUInt32LE(d.length, 18); l.writeUInt32LE(data.length, 22); l.writeUInt16LE(n.length, 26); const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(pack ? 8 : 0, 10); c.writeUInt32LE(d.length, 20); c.writeUInt32LE(data.length, 24); c.writeUInt16LE(n.length, 28); c.writeUInt32LE(at, 42); parts.push(l, n, d); dir.push(c, n); at += 30 + n.length + d.length; }
  const d = Buffer.concat(dir), e = Buffer.alloc(22); e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(files.length, 10); e.writeUInt32LE(d.length, 12); e.writeUInt32LE(at, 16); const all = Buffer.concat([...parts, d, e]); return all.buffer.slice(all.byteOffset, all.byteOffset + all.length) as ArrayBuffer;
}
test("the zip of an iPhone: only the chat is unpacked", async () => {
  const chat = "[27/12/2026, 10.32.15] Ahmed: مرحبا\n".repeat(50); assert.equal(await chatInZip(zip([["photo.jpg", Buffer.alloc(500, 7), false], ["_chat.txt", Buffer.from(chat), true]])), chat); assert.equal(await chatInZip(zip([["_chat.txt", Buffer.from("x"), false]])), "x");
  assert.equal(await chatInZip(zip([["a.jpg", Buffer.from("x"), false]])), null); assert.equal(await chatInZip(new ArrayBuffer(10)), null);
});

const t = (d: number, h = 9) => new Date(Date.now() - d * 86400000 + h * 60000).toISOString();
test("a chat put in by hand: one buyer, one inquiry, the single messages in order; twice changes nothing", async () => {
  const before = load().inquiries.length, msgs = [{ t: t(9), from: "buyer", text: "Hello" }, { t: t(9, 12), from: "buyer", text: "Need 1 x 40ft coconut shisha charcoal premium, CIF Jeddah" }, { t: t(8), from: "owner", text: "Hello, our price is USD 1,150 per ton FOB" }, { t: t(7), from: "buyer", text: "Too expensive, can you do better?" }];
  const j = await (await post({ act: "add", phone: "+966 50 111 2233", name: "Ahmed Test", msgs })).json() as { id: string; added: number }; assert.equal(j.added, 4);
  const s = load(), b = s.buyers![j.id]; assert.equal(s.inquiries.length, before + 1); assert.deepEqual(b.thread!.map((m) => m.text), msgs.map((m) => m.text)); assert.equal(b.alias, "Ahmed Test"); assert.equal(b.firstSeen, msgs[0].t); assert.equal(b.deal!.stage, "negotiating"); assert.equal(b.country, "Saudi Arabia"); assert.ok(b.signals!.some((x) => x.id === "too_expensive"));
  const again = await addChat("+966501112233", [...msgs.map((m) => ({ ...m, from: m.from as "buyer" })), { t: t(1), from: "owner", text: "Let me see what I can do" }]); assert.deepEqual([again.ok, (again as { added: number }).added], [true, 1]); assert.equal(load().inquiries.length, before + 1); assert.equal(load().buyers![j.id].thread!.length, 5);
  assert.equal((await post({ act: "add", phone: "0812", msgs })).status, 400); assert.match(((await (await post({ act: "add", phone: "+971501112233", msgs: [msgs[2]] })).json()) as { error: string }).error, /not written anything/); assert.equal((await post({ act: "add", phone: "+971501112233", msgs: "x" })).status, 400);
});

const inn = (id: string, from: string, body: string, more = {}) => ({ id: `evt_${id}`, type: EVENTS[0], whatsappInboundMessage: { id, wamid: `wamid.${id}`, from, to: OWN, sendTime: new Date().toISOString(), type: "text", text: { body }, customerProfile: { name: "Somebody" }, ...more } });
const out = (id: string, to: string, body: string, type = EVENTS[1], when = new Date().toISOString()) => ({ id: `evt_${id}`, type, createTime: when, whatsappMessage: { id, wamid: `wamid.${id}`, from: OWN, to, type: "text", text: { body }, sendTime: when } });

test("YCloud: a buyer from abroad is on file at once, with what we wrote before; a retry is not counted twice", async () => {
  await takeEvent(fromYCloud(out("o1", "+905321112233", "Hello, this is Iko from Kraka Coal"))); assert.equal(heldChats().length, 1, "we wrote first: kept until they answer"); assert.equal(buyerOfNumber(load(), "905321112233"), undefined);
  const e = inn("m1", "+905321112233", "Merhaba, 1x40ft hindistan cevizi kömürü fiyat?"); await takeEvent(fromYCloud(e)); await takeEvent(fromYCloud(e));
  const b = buyerOfNumber(load(), "905321112233")!; assert.deepEqual(b.thread!.map((m) => m.from), ["owner", "buyer"]); assert.equal(b.alias, "Somebody"); assert.equal(heldChats().length, 0); assert.equal(ownNumber(), "6281200000001");
  await takeEvent(fromYCloud(out("o2", "+905321112233", "1x40ft Premium: USD 1,150"))); assert.equal(buyerOfNumber(load(), "905321112233")!.thread!.length, 3); assert.equal(buyerOfNumber(load(), "905321112233")!.deal!.stage, "quoted");
});

test("Indonesian numbers and older chats wait for the owner's word; not a buyer means nothing is kept", async () => {
  await takeEvent(fromYCloud(inn("s1", "+6281333444555", "Pak, briket siap dikirim"))); await takeEvent(fromYCloud(out("h1", "+971501234000", "We ship from Semarang", EVENTS[2], t(30)))); await takeEvent(fromYCloud({ type: EVENTS[2], whatsappInboundMessage: { id: "h2", from: "+971501234000", to: OWN, type: "text", text: { body: "How much for 20ft coconut charcoal to Jebel Ali?" }, sendTime: t(29) } }));
  let h = heldChats(); assert.equal(h.length, 2); assert.equal(h[0].likely, true); assert.equal(h[0].n, 2); assert.equal(h[1].likely, false); assert.ok(!load().inquiries.some((i) => /briket siap/.test(i.raw)));
  flushHeld(); const raw = fs.readFileSync(path.join(DATA_DIR, "wa-waiting.json"), "utf8"); assert.ok(!raw.includes("81333444555") && !raw.includes("501234000"), "numbers are sealed on the disk too"); assert.equal(fs.statSync(path.join(DATA_DIR, "wa-waiting.json")).mode & 0o777, 0o600);
  assert.equal((await post({ act: "no", hash: h[1].hash })).status, 200); await takeEvent(fromYCloud(inn("s2", "+6281333444555", "Halo pak"))); assert.equal(heldChats().length, 1); assert.ok(notBuyer(load(), "6281333444555")); flushHeld(); assert.ok(!/briket siap/.test(fs.readFileSync(path.join(DATA_DIR, "wa-waiting.json"), "utf8")));
  const j = await (await post({ act: "yes", hash: h[0].hash })).json() as { id: string; added: number }; assert.equal(j.added, 2); h = heldChats(); assert.equal(h.length, 0); assert.equal(load().buyers![j.id].country, "United Arab Emirates"); assert.equal((await post({ act: "yes", hash: "nope" })).status, 400);
  await takeEvent(fromYCloud(inn("g1", "+4915112345678", "hi all", { groupId: "G" }))); assert.equal(buyerOfNumber(load(), "4915112345678"), undefined, "groups are left out");
});

test("a buyer who is none goes with his inquiry, one with an order stays", async () => {
  const b = buyerOfNumber(load(), "905321112233")!; assert.ok(load().inquiries.some((i) => i.source?.phoneHash === b.phone!.hash)); assert.equal((await post({ act: "drop", id: b.id })).status, 200);
  const s = load(); assert.equal(s.buyers![b.id], undefined); assert.ok(!s.inquiries.some((i) => i.source?.phoneHash === b.phone!.hash)); assert.ok(!Object.values(s.leadRecords ?? {}).some((r) => r.buyerId === b.id));
  await takeEvent(fromYCloud(inn("m9", "+905321112233", "Merhaba?"))); assert.equal(buyerOfNumber(load(), "905321112233"), undefined, "new messages are not kept"); await addChat("+905321112233", [{ t: t(1), from: "buyer", text: "1x20ft coconut please" }]); assert.ok(buyerOfNumber(load(), "905321112233"), "the owner can change his mind");
  transact((x) => { x.orders.push({ ...(x.orders[0] ?? {}), id: "SO-9", buyerId: b.id } as never); }); assert.equal((await post({ act: "drop", id: b.id })).status, 400);
});

test("YCloud signs what it sends: a wrong, old or missing signature is refused", async () => {
  const raw = JSON.stringify(inn("w1", "+4915199998888", "Need 1x20ft coconut charcoal")), sec = "whsec_test", ts = Math.floor(Date.now() / 1000), sig = (at: number, body = raw) => `t=${at},s=${crypto.createHmac("sha256", sec).update(`${at}.${body}`).digest("hex")}`;
  assert.ok(ycloudSigned(raw, sig(ts), sec)); assert.ok(!ycloudSigned(`${raw} `, sig(ts), sec)); assert.ok(!ycloudSigned(raw, sig(ts - 900), sec)); assert.ok(!ycloudSigned(raw, null, sec)); assert.ok(!ycloudSigned(raw, sig(ts), "")); assert.ok(!ycloudSigned(raw, "rubbish", sec));
  const hit = (h: string) => hookRoute(new Request("http://x/", { method: "POST", headers: { "ycloud-signature": h }, body: raw })); process.env.YCLOUD_WEBHOOK_SECRET = sec; assert.equal((await hit("t=1,s=2")).status, 401); assert.equal((await hit(sig(ts))).status, 200);
  for (let i = 0; i < 40 && !buyerOfNumber(load(), "4915199998888"); i++) await new Promise((r) => setTimeout(r, 50)); assert.ok(buyerOfNumber(load(), "4915199998888")); delete process.env.YCLOUD_WEBHOOK_SECRET;
});

test("YCloud: sending, files, the address it delivers to, and switching that on again", async () => {
  process.env.YCLOUD_API_KEY = "k".repeat(32); process.env.PUBLIC_BASE_URL = "https://ops.example.test"; const calls: [string, string, any][] = [], reply = (j: unknown, ok = true, status = 200) => ({ ok, status, json: async () => j, arrayBuffer: async () => new ArrayBuffer(3) });
  let hooks: any[] = []; const f = async (url: string, init: RequestInit) => { const p = url.replace("https://api.ycloud.com/v2", ""), b = init.body ? JSON.parse(String(init.body)) : undefined; calls.push([String(init.method), p, b]); assert.equal((init.headers as Record<string, string>)["x-api-key"], "k".repeat(32)); if (/sendDirectly/.test(p)) return b.text.body === "no" ? reply({ error: { message: `bad ${"k".repeat(32)}` } }, false, 400) : reply({ id: "1", wamid: "wamid.Z", status: "accepted" }); if (init.method === "GET") return reply({ items: hooks }); if (/rotateSecret/.test(p)) return reply({ id: "h1", secret: "new2" }); if (init.method === "POST") return reply({ id: "h1", secret: "new1" }); return reply({}); };
  assert.deepEqual(await ycloudText("966501112233", "hello", f), { ok: true, id: "wamid.Z" }); assert.deepEqual(calls[0][2], { from: "+6281200000001", to: "+966501112233", type: "text", text: { body: "hello", preview_url: false } }); const bad = await ycloudText("966501112233", "no", f); assert.ok(!bad.ok && !bad.error.includes("kkkk"), "the key never shows in an error");
  const url = "https://ops.example.test/api/whatsapp/ycloud", key = "k".repeat(32); assert.deepEqual(await connectHook({ key, url, fetch: f }), { id: "h1", secret: "new1" }); assert.deepEqual(calls.at(-1)![2].enabledEvents, EVENTS); hooks = [{ id: "h1", url, status: "pending" }]; assert.equal((await connectHook({ key, url, fetch: f })).secret, "new2", "a second run repairs, it does not add another");
  assert.equal(await ycloudTick({ now: 1e12, fetch: f }), "woken"); assert.deepEqual(calls.at(-1), ["PATCH", "/webhookEndpoints/h1", { status: "active" }]); assert.equal(await ycloudTick({ now: 1e12 + 60000, fetch: f }), "off", "not every half minute"); hooks[0].status = "active"; assert.equal(await ycloudTick({ now: 1e12 + 16 * 60000, fetch: f }), "fine");
  assert.ok((await downloadMedia("https://api.ycloud.com/v2/whatsapp/media/download/1", f as never)).ok); assert.equal((await downloadMedia("https://evil.test/ycloud.com/x", f as never)).ok, false, "the key only goes to YCloud"); delete process.env.YCLOUD_API_KEY; delete process.env.PUBLIC_BASE_URL;
});

test("a reply from the page: blanks are caught, and it only counts as sent when WhatsApp took it", async () => {
  const b = buyerOfNumber(load(), "4915199998888")!, n = b.thread!.length; assert.equal((await post({ act: "send", id: b.id, text: "Price is [PRICE]" })).status, 400); assert.equal((await post({ act: "send", id: b.id, text: "Hello" })).status, 400, "not connected"); assert.equal(buyerOfNumber(load(), "4915199998888")!.thread!.length, n); assert.equal((await post({ act: "x" })).status, 400);
});
