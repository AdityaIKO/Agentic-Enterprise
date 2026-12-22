import "./content/test-env";
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { load, transact, save, peek, localDay, businessDate, dataFile, propose } from "./store";
import { decide } from "./governance";
import { receivables } from "./agents/finance";
import { followUpCandidates } from "./agents/followup";
import { logLeadMessage } from "./agents/leadin";
import { addOwnerMessage } from "./leads/conversation";
import { transactAsync } from "./store";

const age = (days: number) => { const j = JSON.parse(fs.readFileSync(dataFile(), "utf8")); j.today = localDay(new Date(Date.now() - days * 86400000)); fs.writeFileSync(dataFile(), JSON.stringify(j)); };

test("the business date follows the calendar: a data file made weeks ago is dated today on every read", () => {
  load(); age(20);
  assert.equal(load().today, localDay(new Date())); assert.equal(peek().today, localDay(new Date()));
  assert.equal(transact((s) => s.today), localDay(new Date())); assert.equal(JSON.parse(fs.readFileSync(dataFile(), "utf8")).today, localDay(new Date()), "and saved");
  process.env.APP_TODAY = "2027-01-05"; assert.equal(businessDate(), "2027-01-05"); assert.equal(load().today, "2027-01-05", "a demo can pin it"); delete process.env.APP_TODAY;
});

test("an invoice becomes overdue and a quiet buyer becomes due for a follow-up as days pass, without anyone resetting the date", async () => {
  transact((s) => { s.invoices = [{ id: "INV-X", orderId: s.orders[0].id, kind: "DP", amountUsd: 100, due: localDay(new Date(Date.now() - 2 * 86400000)), paid: false }]; });
  age(10); assert.equal(receivables(load())[0].status, "overdue", "it was due 2 days ago; with the date frozen 10 days back it looked 8 days away");
  const r = await transactAsync((s) => logLeadMessage(s, "+90 532 111 2233", "Merhaba, 40ft nargile kömürü fiyat?")); assert.ok(r.kind === "inquiry"); if (r.kind !== "inquiry") return;
  transact((s) => { const b = s.buyers![r.buyer.id]; addOwnerMessage(s, b, "Our price is USD 1,050 per MT FOB."); b.thread!.at(-1)!.t = new Date(Date.now() - 4 * 86400000).toISOString(); });
  age(10); const c = followUpCandidates(load()).find((x) => x.buyer.id === r.buyer.id); assert.equal(c?.kind, "quote_nudge"); assert.equal(c?.quietDays, 4);
});

test("a decision on a follow-up is remembered for the buyer even without an inquiry, so the next scan does not ask again", () => {
  const s = load(), b = Object.values(s.buyers!).find((x) => x.phone)!, p = propose(s, { agent: "Follow-up agent", level: 2, title: "Follow up", summary: "", action: { type: "follow_up", data: { buyerId: b.id, kind: "reengage", text: "Hi" } } });
  decide(s, p.id, "approved"); save(s);
  assert.equal(load().buyers![b.id].followups?.at(-1)?.decision, "approved"); assert.ok(!followUpCandidates(load()).some((x) => x.buyer.id === b.id), "not again within the gap");
});

test("a damaged data file is set aside and the newest good backup takes its place; nothing is silently replaced by example data", () => {
  const file = dataFile(), dir = `${file.replace(/[^/]+$/, "")}backups`, kept = () => fs.readdirSync(file.replace(/[^/]+$/, "")).filter((f) => f.startsWith("store.unreadable-"));
  transact((s) => { s.settings.idrPerUsd = 16123; }); fs.mkdirSync(dir, { recursive: true }); fs.copyFileSync(file, `${dir}/store-2026-01-01.json`); fs.writeFileSync(`${dir}/store-2026-01-02.json`, "{ broken");
  fs.writeFileSync(file, '{"version": 4, "orders": ['); const s = load();
  assert.equal(s.settings.idrPerUsd, 16123); assert.match(s.audit.at(-1)!.detail, /Restored from the backup store-2026-01-01\.json/); assert.equal(kept().length, 1); assert.equal(fs.readFileSync(`${file.replace(/[^/]+$/, "")}${kept()[0]}`, "utf8"), '{"version": 4, "orders": [');
  fs.rmSync(file); fs.mkdirSync(file); assert.throws(() => load(), /EISDIR/, "a read problem is an error, not a reason to start over"); fs.rmdirSync(file); assert.ok(load().orders.length, "no file at all: the example data");
});
