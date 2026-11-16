import { test } from "node:test";
import assert from "node:assert/strict";
import { seedStore } from "../seed";
import { propose, audit } from "../store";
import { emit } from "../agents/bus";
import { decide } from "../governance";
import type { Store } from "../types";
import { officeView, diffSince, mergeDelta, cursorOf, encodeCursor, parseCursor, LIMITS, type OfficeView } from "./feed";

const fresh = (): Store => { const s = seedStore(); s.rev = 1; return s; };
const quote = (s: Store, n: number) => propose(s, { agent: "Quote agent", level: 2, title: `Send quote reply (Premium, USD 1,2${n}4/t FOB)`, summary: "ok at USD 999", detail: "Price USD 1,234 per tonne", action: { type: "send_quote", data: { inquiryId: `RFQ-${n}`, priceUsdT: 1234 } } });
const same = (a: OfficeView, b: OfficeView) => assert.deepEqual({ ...a, rev: 0 }, { ...b, rev: 0 });

test("office feed: cursor round trip; bad cursors are rejected", () => {
  const c = { e: "EV-ab12cd", p: 3, a: 17 }; assert.deepEqual(parseCursor(encodeCursor(c)), c);
  assert.deepEqual(parseCursor("|0|0"), { e: "", p: 0, a: 0 });
  for (const bad of [null, undefined, "", "x", "EV|1", "EV|a|b", "EV|1|2|3"]) assert.equal(parseCursor(bad), null);
});

test("office feed: a client that applies each delta ends up with exactly the server's view (no loss, no duplicates, in order)", () => {
  const s = fresh(); let view = officeView(s), cur = cursorOf(s);
  const sync = () => { const d = diffSince(s, cur); view = mergeDelta(view, d); cur = parseCursor(d.cursor)!; return d; };
  assert.ok(sync().empty, "nothing new: an empty delta");
  emit(s, "inquiry.received", "RFQ agent", { inquiryId: "RFQ-1" }); const p1 = quote(s, 1); emit(s, "quote.proposed", "Quote agent", { inquiryId: "RFQ-1", proposalId: p1.id });
  const d1 = sync(); assert.equal(d1.events.length, 2); assert.equal(d1.proposals.length, 1); assert.ok(d1.audit.length >= 1); same(view, officeView(s));
  const p2 = quote(s, 2); decide(s, p1.id, "approved"); const d2 = sync();
  assert.deepEqual(d2.proposals.map((p) => `${p.id}:${p.status}`).sort(), [`${p1.id}:approved`, `${p2.id}:pending`].sort(), "a new proposal and a decision on an old one both arrive");
  assert.deepEqual(d2.events.map((e) => e.type), ["proposal.decided"]); same(view, officeView(s));
  assert.deepEqual(view.events.map((e) => e.t), [...view.events.map((e) => e.t)].sort(), "events stay in recorded order");
  assert.equal(view.proposals[0].id, p2.id, "newest proposal first, like the store");
  decide(s, p2.id, "rejected"); sync(); same(view, officeView(s)); assert.ok(sync().empty);
});

test("office feed: reconnecting with an old cursor repeats nothing and loses nothing; applying a delta twice changes nothing", () => {
  const s = fresh(); let view = officeView(s); const old = cursorOf(s);
  emit(s, "inquiry.received", "RFQ agent", {}); const p = quote(s, 1);
  const dA = diffSince(s, old); view = mergeDelta(view, dA);                         // received, then the connection drops before the client's cursor moves on
  emit(s, "freight.rate_added", "Logistics agent", { n: 1 }); decide(s, p.id, "approved"); audit(s, "Logistics agent", "freight.added", "1 quote");
  const dB = diffSince(s, old);                                                      // the reconnect asks again from the OLD cursor: overlaps dA
  assert.ok(dB.events.length > dA.events.length);
  view = mergeDelta(view, dB); same(view, officeView(s));
  assert.equal(new Set(view.events.map((e) => e.id)).size, view.events.length, "no duplicate events");
  assert.equal(new Set(view.proposals.map((x) => x.id)).size, view.proposals.length, "no duplicate proposals");
  assert.equal(view.audit.length, officeView(s).audit.length, "no duplicate audit entries");
  same(mergeDelta(view, dB), view); same(mergeDelta(mergeDelta(view, dA), dB), view);
  const later = diffSince(s, parseCursor(dB.cursor)); assert.ok(later.empty, "a reconnect from the new cursor sends nothing");
});

test("office feed: amounts are masked and proposal titles, summaries and details never leave the server", () => {
  const s = fresh(); const c = cursorOf(s); quote(s, 3);
  const e = emit(s, "supplier.changed", "owner", {}); e.notices.push("Supplier quote went to USD 1,050/t and $900 for the backup");
  audit(s, "Finance agent", "reminder.drafted", "INV-1 for USD 5,453 is overdue");
  for (const out of [JSON.stringify(diffSince(s, c)), JSON.stringify(diffSince(s, null)), JSON.stringify(officeView(s))]) {
    for (const leak of ["1,234", "1,050", "5,453", "$900", "USD 999", "Send quote reply", "per tonne", "priceUsdT"]) assert.ok(!out.includes(leak), `leaked: ${leak}`);
    assert.ok(out.includes("USD ···"));
  }
});

test("office feed: no cursor, a cursor from before a data reset, or a rolled-over event log all recover", () => {
  const s = fresh(); emit(s, "inquiry.received", "RFQ agent", {}); quote(s, 1);
  const full = diffSince(s, null); assert.ok(full.reset && !full.empty); same(mergeDelta(officeView(fresh()), full), officeView(s));
  const ahead = { ...cursorOf(s) }; const wiped = fresh();                            // the owner pressed "reset demo data"
  const d = diffSince(wiped, ahead); assert.ok(d.reset); same(mergeDelta(officeView(s), d), officeView(wiped));
  const big = fresh(); for (let i = 0; i < 500; i++) emit(big, "inquiry.received", "RFQ agent", { i }); const c = cursorOf(big);
  let view = officeView(big); for (let i = 0; i < 520; i++) emit(big, "freight.rate_added", "Logistics agent", { i });       // the cursor's event id is now gone from the 500-event log
  const dr = diffSince(big, c); assert.ok(!dr.reset && dr.events.length === LIMITS.events); view = mergeDelta(view, dr);
  assert.deepEqual(view.events.map((e) => e.id), officeView(big).events.map((e) => e.id));
  const many = fresh(); const c0 = cursorOf(many); for (let i = 0; i < 400; i++) audit(many, "RFQ agent", "auto.extract", `n${i}`);
  const da = diffSince(many, c0); assert.equal(da.audit.length, LIMITS.audit); same(mergeDelta(officeView(fresh()), da), { ...officeView(many) });
});
