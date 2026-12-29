import "./content/test-env";
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { load, transact } from "./store";
import { find } from "./find";
import { badges } from "./badges";
import { STEPS, stepOf } from "./sales/order-steps";
import { DATA_DIR } from "./content/media";
import { POST as resetRoute } from "@/app/api/reset/route";
import { PATCH as channelRoute } from "@/app/api/channels/route";

const ask = (body: unknown) => new Request("http://x/", { method: "POST", body: JSON.stringify(body) });

test("quick search: every word must match, order numbers and names work, numbers of people never show", () => {
  const s = load(), o = s.orders[0], first = o.buyer.split(" ")[0];
  assert.equal(find(s, o.id)[0].href, `/orders/${o.id}`);
  assert.ok(find(s, first).some((h) => h.href === `/orders/${o.id}`));
  assert.deepEqual(find(s, `${first} zzzz`), [], "a word that matches nothing empties the list");
  assert.deepEqual(find(s, "a"), [], "one letter is not a search"); assert.deepEqual(find(s, "   "), []);
  assert.ok(find(s, "e a", 5).length <= 5);
  const buyer = { id: "b-x", code: "B-900", name: "Search Test GmbH", phone: { masked: "+49 15•••••6789", hash: "h", enc: "e" } }, w = { ...s, buyers: { "b-x": buyer } } as unknown as typeof s;
  assert.equal(find(w, "search test")[0].href, "/customers/b-x"); assert.deepEqual(find(w, "6789"), [], "not even the last digits of a phone number");
  for (const h of find(s, first)) assert.ok(!("text" in h), "the searched text itself is not sent to the page");
});

test("menu numbers: only what waits, and a broken record never breaks the menu", () => {
  const s = load(), n = badges(s);
  assert.equal(n.decide, s.proposals.filter((p) => p.status === "pending").length);
  for (const v of Object.values(n)) assert.ok(Number.isInteger(v) && v >= 0);
  assert.doesNotThrow(() => badges({ ...s, invoices: undefined, conversations: undefined, contentDays: undefined } as unknown as typeof s));
});

test("order steps: the bar follows the papers and never jumps to paid before the balance", () => {
  const s = load(), o = { ...s.orders[0], id: "SO-T", status: "confirmed", poStatus: undefined } as unknown as (typeof s.orders)[0];
  const at = (x: object, sh?: object, inv: object[] = []) => stepOf({ shipments: sh ? [{ orderId: "SO-T", ...sh }] : [], invoices: inv.map((i) => ({ orderId: "SO-T", ...i })) } as unknown as typeof s, { ...o, ...x } as typeof o);
  assert.equal(at({}), 0); assert.equal(at({ poStatus: "sent" }), 1); assert.equal(at({ poStatus: "confirmed" }), 2); assert.equal(at({ status: "ready" }), 3);
  assert.equal(at({}, { status: "sailed" }), 4); assert.equal(at({}, { status: "arrived" }), 5);
  assert.equal(at({}, { status: "arrived" }, [{ kind: "deposit", paid: true }]), 5, "the deposit alone is not the money");
  assert.equal(at({}, { status: "arrived" }, [{ kind: "deposit", paid: true }, { kind: "balance", paid: false }]), 5);
  assert.equal(at({}, { status: "arrived" }, [{ kind: "deposit", paid: true }, { kind: "balance", paid: true }]), 6);
  assert.equal(at({ status: "closed" }), STEPS.length);
});

test("channel numbers: saved with a trace, wrong ones refused", async () => {
  const c = load().channels[0];
  assert.equal((await channelRoute(ask({ id: c.id, spendUsd: 120, qualifiedRfqs: 3 }))).status, 200);
  assert.equal(load().channels[0].spendUsd, 120); assert.ok(load().audit.some((a) => JSON.stringify(a).includes("channel.updated")));
  for (const bad of [{ id: c.id, spendUsd: -1, qualifiedRfqs: 1 }, { id: c.id, spendUsd: "5", qualifiedRfqs: 1 }, { id: c.id }]) assert.equal((await channelRoute(ask(bad))).status, 400);
  assert.equal((await channelRoute(ask({ id: "none", spendUsd: 1, qualifiedRfqs: 1 }))).status, 404); assert.equal(load().channels[0].spendUsd, 120);
});

test("starting over: needs the word, and keeps a copy of everything first", async () => {
  transact((s) => { s.orders[0].buyer = "Marker Trading"; });
  assert.equal((await resetRoute(new Request("http://x/", { method: "POST" }))).status, 400); assert.equal(load().orders[0].buyer, "Marker Trading", "without the word nothing happens");
  const r = await resetRoute(ask({ confirm: "erase" })), j = (await r.json()) as { backup: string }; assert.equal(r.status, 200);
  assert.equal(load().orders.length, 0, "it starts empty, without a made-up business"); assert.match(fs.readFileSync(path.join(DATA_DIR, "backups", j.backup), "utf8"), /Marker Trading/);
  await resetRoute(ask({ confirm: "erase", examples: true })); assert.equal(load().orders.length, 3, "with the examples when asked for");
});

test("no page hands a function to a button: that breaks the page in the browser, and only with some data or settings", () => {
  const files: string[] = [], walk = (d: string) => { for (const f of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, f.name); if (f.isDirectory()) walk(p); else if (/\.tsx$/.test(f.name)) files.push(p); } }; walk(path.join(process.cwd(), "src/app")); walk(path.join(process.cwd(), "src/components")); let looked = 0;
  for (const f of files) { const t = fs.readFileSync(f, "utf8"); if (/^\s*["']use client["']/.test(t)) continue; looked++; const bad = [...t.matchAll(/\s(\w+)=\{\s*(?:async\s*)?(?:\([^()]*\)|\w+)\s*=>/g)].map((m) => m[1]); assert.deepEqual(bad, [], path.relative(process.cwd(), f)); }
  assert.ok(looked > 20);
});
