import { test } from "node:test";
import assert from "node:assert/strict";
import { AGENTS, ZONES, FLOOR, OBSTACLES, OWNER_VISIT, OWNER_SEAT, OWNER_ROOM, OWNER_DOOR, APPROVAL_DESK, MEETING_SPOTS, COFFEE_SPOTS, COFFEE_STOOLS, COFFEE_STOOL_STRIP, COFFEE_BAR, COFFEE_BACK, LOUNGE_SPOTS, seatOf, visitSpot, deskRect, agentForActor, agentTier, actionTiers, actionLabel, type Pt } from "./layout";
import { findPath, walkable, segmentClear } from "./path";
import { liftBubbles } from "./screen";
import { createSim, taken, step, applyDirective, directivesForEvent, initialFacing, wanderPlan, anyBusy, angleTo, clip, type OfficeEvent, type Sim } from "./sim";

const by = (id: string) => AGENTS.find((a) => a.id === id)!;
const run = (sim: Sim, seconds: number, each?: () => void) => { for (let i = 0; i < seconds * 10; i++) { step(sim, 0.1); each?.(); } };
const near = (a: Pt, b: Pt, d = 0.3) => Math.hypot(a.x - b.x, a.z - b.z) < d;
/** On or stepping to or from a bar stool: the one place where a person is allowed inside a furniture zone. */
const atBar = (p: Pt) => p.x > COFFEE_STOOL_STRIP.x0 - 0.4 && p.x < COFFEE_STOOL_STRIP.x1 + 0.4 && p.z > COFFEE_STOOL_STRIP.z0 - 0.1 && p.z < COFFEE_STOOL_STRIP.z1 + 0.6;
const ev = (type: string, source: string, o: Partial<OfficeEvent> = {}): OfficeEvent => ({ id: "EV-1", t: "2026-01-01T03:00:00.000Z", type, source, handledBy: [], notices: [], data: {}, ...o });

test("office: 13 agents with unique ids, each in a known division", () => {
  assert.equal(AGENTS.length, 13);
  assert.equal(new Set(AGENTS.map((a) => a.id)).size, 13);
  for (const a of AGENTS) assert.ok(ZONES.some((z) => z.id === a.division), a.id);
});

test("office: desks sit on their division rug, do not overlap, and every standing spot is free", () => {
  for (const a of AGENTS) {
    const r = deskRect(a.desk), z = ZONES.find((x) => x.id === a.division)!;
    assert.ok(r.x0 >= z.x0 && r.x1 <= z.x1 && r.z0 >= z.z0 && r.z1 <= z.z1, `${a.id} desk off its rug`);
    for (const b of AGENTS) if (a.id < b.id) { const q = deskRect(b.desk); assert.ok(r.x1 <= q.x0 || q.x1 <= r.x0 || r.z1 <= q.z0 || q.z1 <= r.z0, `${a.id} overlaps ${b.id}`); }
    assert.ok(walkable(seatOf(a.id)), `${a.id} seat blocked`);
  }
  for (const p of [OWNER_SEAT, OWNER_VISIT, ...MEETING_SPOTS, ...COFFEE_SPOTS, ...LOUNGE_SPOTS]) assert.ok(walkable(p), JSON.stringify(p));
  for (const r of OBSTACLES) assert.ok(r.x0 >= FLOOR.x0 && r.x1 <= FLOOR.x1 && r.z0 >= FLOOR.z0 && r.z1 <= FLOOR.z1);
  assert.ok(APPROVAL_DESK.x0 > OWNER_ROOM.x0 && APPROVAL_DESK.z0 > OWNER_ROOM.z0);
  assert.throws(() => seatOf("nobody"));
});

test("office: actor names from the logs map to a desk; owner and system do not", () => {
  const map: Record<string, string> = { "RFQ agent": "rfq", "Customer memory": "memory", "Follow-up agent": "followup", "Quote agent": "quote", "Pricing": "quote", "Sales agent": "negotiation",
    "Procurement": "procurement", "Procurement agent": "procurement", "Logistics agent": "logistics", "Logistics": "logistics", "Finance": "finance", "Finance agent": "finance",
    "Lead finder": "leads", "Content studio agent": "content", "Linguist agent": "content", "Marketing agent": "marketing", "Marketing": "marketing", "Governance": "orchestrator" };
  for (const [actor, id] of Object.entries(map)) assert.equal(agentForActor(actor)?.id, id, actor);
  assert.equal(agentForActor(" rfq AGENT ")?.id, "rfq");
  for (const x of ["owner", "system", "", undefined, "somebody else"]) assert.equal(agentForActor(x), null);
});

test("office: tiers come from tiers.ts", () => {
  assert.equal(agentTier(by("rfq")), "auto");
  assert.equal(agentTier(by("orchestrator")), "auto");
  assert.equal(agentTier(by("quote")), "approval");
  assert.equal(agentTier(by("followup")), "approval");
  assert.ok(actionTiers(by("finance")).some((t) => t.action === "pay_supplier" && t.tier === "hard_block"));
  assert.equal(actionLabel("send_quote"), "Quote reply"); assert.equal(actionLabel("some_new_action"), "some new action");
});

test("office path: routes go around furniture and through the owner's door", () => {
  for (const a of AGENTS) {
    const from = seatOf(a.id), path = findPath(from, OWNER_VISIT); assert.ok(path.length >= 2, `${a.id} should need a detour`);
    let at: Pt = from; for (const p of path) { assert.ok(segmentClear(at, p), `${a.id} walks through something`); at = p; }
    assert.ok(near(at, OWNER_VISIT, 0.01));
    let doorX = NaN, prev: Pt = from; for (const p of path) { if ((prev.z - OWNER_ROOM.z0) * (p.z - OWNER_ROOM.z0) < 0) doorX = prev.x + ((p.x - prev.x) * (OWNER_ROOM.z0 - prev.z)) / (p.z - prev.z); prev = p; }
    assert.ok(doorX > OWNER_DOOR.x0 && doorX < OWNER_DOOR.x1, `${a.id} must use the door (crossed at x=${doorX})`);
  }
  assert.deepEqual(findPath(OWNER_VISIT, OWNER_VISIT), []);
  const blocked = findPath(seatOf("rfq"), { x: by("quote").desk.x, z: by("quote").desk.z });          // a desk top is not a place to stand
  assert.ok(walkable(blocked[blocked.length - 1]));
});

test("office sim: seeded and repeatable; people do not all face the same way", () => {
  const a = createSim(7), b = createSim(7), c = createSim(8);
  run(a, 120); run(b, 120); run(c, 120);
  for (const id of Object.keys(a.actors)) { assert.equal(a.actors[id].x, b.actors[id].x); assert.equal(a.actors[id].z, b.actors[id].z); assert.equal(a.actors[id].facing, b.actors[id].facing); }
  assert.ok(Object.keys(a.actors).some((id) => a.actors[id].x !== c.actors[id].x), "another seed gives another office");
  const start = AGENTS.map((x) => initialFacing(x.id, 7).toFixed(3));
  assert.ok(new Set(start).size >= 6, `only ${new Set(start).size} distinct starting directions`);
  assert.equal(initialFacing("rfq", 7), initialFacing("rfq", 7));
});

test("office sim: idle wander stays on the floor, clear of furniture, faces the way it walks, and leaves the desk sometimes", () => {
  const sim = createSim(7), seen = new Set<string>(); let checked = 0;
  const before: Record<string, Pt> = {}, legs: Record<string, number> = {};
  for (let i = 0; i < 4000; i++) {
    for (const a of Object.values(sim.actors)) { before[a.id] = { x: a.x, z: a.z }; legs[a.id] = a.moving ? a.path.length : -1; }
    step(sim, 0.1);
    for (const a of Object.values(sim.actors)) {
      if (!atBar(a)) assert.ok(walkable(a, 0.2), `${a.id} at ${a.x.toFixed(2)},${a.z.toFixed(2)} t=${sim.t.toFixed(1)}`);
      seen.add(a.activity);
      const p = before[a.id], d = Math.hypot(a.x - p.x, a.z - p.z);
      if (a.moving && !a.sidestep && d > 0.2 && a.path.length === legs[a.id]) { const diff = Math.abs(Math.atan2(Math.sin(a.facing - angleTo(p, a)), Math.cos(a.facing - angleTo(p, a)))); assert.ok(diff < 0.05, `${a.id} not facing its walking direction`); checked++; }
    }
  }
  for (const k of ["desk", "coffee", "meeting", "visiting", "lounge"]) assert.ok(seen.has(k), `nobody ever did: ${k}`);
  assert.ok(checked > 500);
  assert.ok(near(sim.actors.owner, OWNER_SEAT), "the owner does not wander");
  const s2 = createSim(3); for (let i = 0; i < 50; i++) { const p = wanderPlan(s2, "rfq"), last = p[p.length - 1]; assert.ok(near(last.to, seatOf("rfq"), 0.01), "every outing ends back at the desk"); }
});

test("office sim: at the desk an agent faces its desk; a talk scene makes the intake agents face each other", () => {
  const sim = createSim(7);
  const dirs = directivesForEvent(ev("inquiry.received", "RFQ agent", { handledBy: ["Customer memory"], notices: ["Hot buyer: Sample Buyer (intent 9). Reply soon."] }));
  assert.equal(dirs.length, 1); assert.equal(dirs[0].kind, "talk");
  run(sim, 30); dirs.forEach((d) => applyDirective(sim, d)); assert.ok(anyBusy(sim));
  const said = new Set<string>(); run(sim, 20, () => sim.bubbles.forEach((b) => said.add(`${b.actor}:${b.text}`)));
  const seats = ["rfq", "memory", "followup"].map((id) => seatOf(id)), c = { x: (seats[0].x + seats[1].x + seats[2].x) / 3, z: (seats[0].z + seats[1].z + seats[2].z) / 3 };
  assert.ok(said.has("rfq:New inquiry received")); assert.ok([...said].some((s) => s.startsWith("memory:Hot buyer")));
  const sim2 = createSim(7); dirs.forEach((d) => applyDirective(sim2, d)); run(sim2, 1.5);
  for (const id of ["rfq", "memory", "followup"]) { const a = sim2.actors[id]; assert.ok(near(a, seatOf(id)), `${id} should be back at its desk`); assert.ok(Math.abs(Math.sin(a.facing - angleTo(a, c))) < 0.02 && Math.cos(a.facing - angleTo(a, c)) > 0, `${id} should face the group`); }
  run(sim2, 200); assert.ok(!sim2.actors.rfq.busy, "the scene ends and wandering resumes");
});

test("office sim: quote.proposed makes the Quote agent carry a document to the owner's desk and come back", () => {
  const sim = createSim(7), dirs = directivesForEvent(ev("quote.proposed", "Quote agent", { handledBy: ["Customer memory"], data: { proposalId: "PR-1" } }));
  assert.deepEqual(dirs.map((d) => d.kind), ["deliver", "say"]);
  dirs.forEach((d) => applyDirective(sim, d));
  const q = sim.actors.quote; let reached = false, carriedOnTheWay = false, ownerTurned = false, said = false;
  run(sim, 40, () => {
    if (q.moving && q.carrying) carriedOnTheWay = true;
    if (near(q, OWNER_VISIT, 0.05) && !q.moving) { reached = true; if (Math.cos(sim.actors.owner.facing - angleTo(OWNER_SEAT, OWNER_VISIT)) > 0.99) ownerTurned = true; if (Math.cos(q.facing - angleTo(OWNER_VISIT, OWNER_SEAT)) < 0.99) assert.fail("should face the owner"); }
    if (sim.bubbles.some((b) => b.actor === "quote" && b.text === "For your approval")) said = true;
  });
  assert.ok(carriedOnTheWay && reached && ownerTurned && said);
  assert.ok(near(q, seatOf("quote")) && !q.carrying && !q.busy, "back at the desk, hands empty");
  assert.equal(q.facing, seatOf("quote").angle);
});

test("office sim: other recorded events map to scenes; unknown sources stay silent; the owner's decision is shown as recorded on Today", () => {
  const props = [{ id: "PR-9", agent: "Follow-up agent" }];
  const dec = directivesForEvent(ev("proposal.decided", "owner", { data: { proposalId: "PR-9", decision: "rejected", actionType: "follow_up" } }), props);
  assert.deepEqual(dec, [{ kind: "decision", decision: "rejected", actor: "followup", what: "Follow-up message", proposalId: "PR-9" }]);
  const sim = createSim(7); applyDirective(sim, dec[0]); let owner = ""; run(sim, 4, () => { const b = sim.bubbles.find((x) => x.actor === "owner"); if (b) owner = b.text; });
  assert.equal(owner, "Follow-up message: rejected on Today");
  assert.deepEqual(directivesForEvent(ev("proposal.decided", "owner", { data: { proposalId: "gone", decision: "approved" } }))[0], { kind: "decision", decision: "approved", actor: null, what: "proposal", proposalId: "gone" });
  assert.equal(directivesForEvent(ev("freight.rate_added", "Logistics agent"))[0].kind, "talk");
  assert.deepEqual(directivesForEvent(ev("supplier.changed", "owner")), []);
  assert.equal(directivesForEvent(ev("supplier.changed", "owner", { handledBy: ["Procurement"], notices: ["Supplier X is inactive"] }))[0].kind, "say");
  const v = directivesForEvent(ev("orders.at_risk", "Procurement"))[0]; assert.equal(v.kind, "visit");
  const s3 = createSim(7); applyDirective(s3, v); run(s3, 5); assert.ok(near(s3.actors.procurement, visitSpot("logistics"), 0.6), "procurement walks over to logistics");
  assert.deepEqual(directivesForEvent(ev("something.new", "system")), []);
  assert.equal(directivesForEvent(ev("something.new", "Finance agent"))[0].kind, "say");
  assert.equal(clip("x".repeat(200)).length, 110); assert.equal(clip("short"), "short");
});

test("office sim: two people never stand on one spot and walkers rarely overlap", () => {
  const sim = createSim(7); let overlaps = 0, samples = 0;
  for (let i = 0; i < 6000; i++) {
    step(sim, 0.1); const all = Object.values(sim.actors);
    for (let p = 0; p < all.length; p++) for (let q = p + 1; q < all.length; q++) {
      const a = all[p], b = all[q], d = Math.hypot(a.x - b.x, a.z - b.z); samples++;
      if (!a.moving && !b.moving) assert.ok(d > 0.6, `${a.id} and ${b.id} stand on one spot at t=${sim.t.toFixed(1)}`);
      else if (d < 0.35) overlaps++;
    }
  }
  assert.ok(overlaps / samples < 0.0002, `walkers overlapped in ${overlaps} of ${samples} samples`);
  const s2 = createSim(7); assert.ok(taken(s2, seatOf("rfq"), "memory")); assert.ok(!taken(s2, seatOf("rfq"), "rfq"));
});

test("office screen: a bubble rises above another person's name tag and above an older bubble, and stays put when nothing is in the way", () => {
  const tags = [{ owner: "rfq", x: 0, y: 0, w: 1, h: 0.5 }, { owner: "memory", x: 1.2, y: 0.9, w: 2.4, h: 0.5 }];
  const lone = liftBubbles([{ id: 1, owner: "rfq", x: -5, y: 0.4, w: 3, h: 1 }], tags); assert.equal(lone[1], 0);
  const own = liftBubbles([{ id: 1, owner: "memory", x: 1.2, y: 0.5, w: 1, h: 0.5 }], tags.slice(1)); assert.equal(own[1], 0, "its own tag is not an obstacle");
  const l = liftBubbles([{ id: 2, owner: "memory", x: 1.2, y: 1.3, w: 3, h: 1 }, { id: 1, owner: "rfq", x: 0, y: 0.4, w: 3, h: 1 }], tags);
  assert.ok(l[1] > 0, "rfq's bubble clears memory's tag"); assert.ok(0.4 + l[1] >= 0.9 + 0.25);
  const top1 = 0.4 + l[1] + 1; assert.ok(1.3 + l[2] >= top1 || l[2] === 0 && 1.3 >= top1, "the newer bubble clears the older one");
});

// ---------- stage 3: proposals travelling, the day replay and the details panel ----------
import { buildBeats, dayWindow, scheduleReplay, trayAt, agentPanel, maskAmounts, PANEL_IDS, type Records } from "./timeline";
import { carriedIds } from "./sim";
import { OWNER_SPOTS } from "./layout";

const at = (h: number, m = 0) => `2026-01-05T${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:00.000Z`;
const REC: Records = {
  proposals: [
    { id: "PR-1", agent: "Quote agent", type: "send_quote", status: "approved", createdAt: at(9, 5), decidedAt: at(11) },
    { id: "PR-2", agent: "Follow-up agent", type: "follow_up", status: "pending", createdAt: at(14) },
    { id: "PR-0", agent: "Lead finder", type: "send_outreach", status: "pending", createdAt: "2026-01-04T10:00:00.000Z" },
    { id: "PR-X", agent: "Somebody new", type: "note", status: "pending", createdAt: at(15) },
  ],
  events: [
    ev("inquiry.received", "RFQ agent", { id: "EV-a", t: at(9), handledBy: ["Customer memory"] }),
    ev("quote.proposed", "Quote agent", { id: "EV-b", t: at(9, 5), handledBy: ["Customer memory"], data: { proposalId: "PR-1" } }),
    ev("proposal.decided", "owner", { id: "EV-c", t: at(11), data: { proposalId: "PR-1", decision: "approved", actionType: "send_quote" } }),
  ],
  audit: [
    { t: at(9), actor: "RFQ agent", event: "auto.extract", detail: "RFQ-1" },
    { t: at(9, 5), actor: "Quote agent", event: "proposal.created", detail: "PR-1: Send quote reply (Premium, USD 1,234/t FOB)" },
    { t: at(11), actor: "owner", event: "proposal.approved", detail: "PR-1: Send quote reply (Premium, USD 1,234/t FOB)" },
    { t: at(14), actor: "Follow-up agent", event: "followup.proposed", detail: "1 draft(s) for the owner" },
    { t: at(14), actor: "system", event: "something", detail: "x" },
  ],
};

test("office timeline: one beat per proposal and per event, in time order; a known proposal is delivered once, by its own beat", () => {
  const beats = buildBeats(REC);
  assert.deepEqual(beats.map((b) => b.key), ["p:PR-0", "e:EV-a", "p:PR-1", "e:EV-b", "e:EV-c", "p:PR-2", "p:PR-X"]);
  const k = (key: string) => beats.find((b) => b.key === key)!;
  assert.deepEqual(k("p:PR-1").directives, [{ kind: "deliver", actor: "quote", text: "Quote reply drafted. Taking it to the owner.", proposalId: "PR-1" }]);
  assert.deepEqual(k("e:EV-b").directives.map((d) => d.kind), ["say"], "quote.proposed does not deliver a second time");
  assert.deepEqual(k("p:PR-X").directives, [{ kind: "tray", proposalId: "PR-X" }], "a sender without a desk: the document just appears");
  assert.equal(k("e:EV-c").directives[0].kind, "decision");
  const withAudit = buildBeats(REC, { audit: true }).filter((b) => b.kind === "audit");
  assert.deepEqual(withAudit.map((b) => b.label), ["auto.extract", "followup.proposed"], "audit beats: agents only, proposals and decisions not repeated");
  assert.ok(!JSON.stringify(buildBeats(REC, { audit: true })).includes("1,234"), "no amount reaches a scene");
});

test("office sim: a proposal document travels to the tray and waits there until the recorded decision", () => {
  const sim = createSim(7), beats = buildBeats(REC), k = (key: string) => beats.find((b) => b.key === key)!;
  k("p:PR-1").directives.forEach((d) => applyDirective(sim, d));
  assert.deepEqual(sim.tray, []); assert.deepEqual(carriedIds(sim), ["PR-1"]);
  let carried = false; run(sim, 30, () => { if (sim.actors.quote.carrying) carried = true; });
  assert.ok(carried); assert.deepEqual(sim.tray, ["PR-1"], "handed over"); assert.deepEqual(carriedIds(sim), []);
  run(sim, 60); assert.deepEqual(sim.tray, ["PR-1"], "it waits: nothing in the office can decide it");
  k("e:EV-c").directives.forEach((d) => applyDirective(sim, d)); assert.deepEqual(sim.tray, [], "gone once the decision made on Today is shown");
  k("p:PR-X").directives.forEach((d) => applyDirective(sim, d)); assert.deepEqual(sim.tray, ["PR-X"]);
});

test("office sim: two documents from one agent make one trip; an interrupted delivery still lands; two agents use different places at the desk", () => {
  const sim = createSim(7);
  applyDirective(sim, { kind: "deliver", actor: "quote", text: "a", proposalId: "A" }); run(sim, 3);
  applyDirective(sim, { kind: "deliver", actor: "quote", text: "b", proposalId: "B" });
  assert.deepEqual(carriedIds(sim).sort(), ["A", "B"]); run(sim, 30); assert.deepEqual([...sim.tray].sort(), ["A", "B"]);
  const s2 = createSim(7); applyDirective(s2, { kind: "deliver", actor: "followup", text: "a", proposalId: "C" }); run(s2, 2);
  applyDirective(s2, { kind: "say", actor: "followup", text: "interrupted" }); assert.deepEqual(s2.tray, ["C"]);
  const s3 = createSim(7); applyDirective(s3, { kind: "deliver", actor: "quote", text: "a", proposalId: "D" }); applyDirective(s3, { kind: "deliver", actor: "leads", text: "b", proposalId: "E" });
  const spots = ["quote", "leads"].map((id) => s3.actors[id].plan.find((s) => s.deliver)!.to); assert.notDeepEqual(spots[0], spots[1]);
  for (const p of OWNER_SPOTS) assert.ok(walkable(p));
  run(s3, 40); assert.deepEqual([...s3.tray].sort(), ["D", "E"]);
  const s4 = createSim(7); s4.wander = false; run(s4, 120); for (const a of AGENTS) assert.ok(near(s4.actors[a.id], seatOf(a.id)), "no wandering during a replay");
});

test("office replay: the latest active local day is picked and squeezed into 30 seconds, in order", () => {
  const beats = buildBeats(REC, { audit: true }), w = dayWindow(beats, 0)!;
  assert.ok(w.beats.every((b) => b.t >= Date.parse("2026-01-05T00:00:00Z")), "yesterday's proposal is not in today's replay");
  assert.ok(w.from < Date.parse(at(9)) && w.to > Date.parse(at(15)));
  assert.deepEqual(trayAt(REC.proposals, w.from), ["PR-0"], "yesterday's pending document is already on the tray");
  const plan = scheduleReplay(w.beats, w.from, w.to);
  assert.equal(plan.length, w.beats.length);
  for (let i = 0; i < plan.length; i++) { assert.ok(plan[i].at >= 0 && plan[i].at <= 28.001); if (i) assert.ok(plan[i].at - plan[i - 1].at >= 0.449, "beats keep a gap"); }
  assert.ok(plan[plan.length - 1].at - plan[0].at > 20, "spread over the half minute like the day was");
  // UTC+7: 2026-01-04T18:00Z is already 5 January there
  assert.equal(dayWindow(buildBeats({ ...REC, proposals: [{ id: "L", agent: "Quote agent", type: "note", status: "pending", createdAt: "2026-01-04T18:00:00.000Z" }], events: [], audit: [] }), -420)!.beats.length, 1);
  assert.equal(dayWindow([], 0), null);
  const burst = Array.from({ length: 200 }, (_, i) => ({ key: `a:${i}`, t: Date.parse(at(10)) + i, kind: (i % 10 ? "audit" : "event") as "audit" | "event", label: "x", source: "x", directives: [] }));
  const squeezed = scheduleReplay(burst, burst[0].t - 1000, burst[199].t + 1000);
  assert.ok(squeezed.length <= 48 && squeezed.filter((x) => x.beat.kind === "event").length === 20 && squeezed[squeezed.length - 1].at <= 28.001, "a burst is thinned (events kept) and still fits");
  const tiny = dayWindow(buildBeats({ proposals: [], audit: [], events: [REC.events[0]] }), 0)!; assert.equal(tiny.to - tiny.from, 600000);
});

test("office panel: tier, actions, counts and last recorded actions per agent; amounts are masked; the owner is the human", () => {
  const q = agentPanel("quote", REC)!;
  assert.equal(q.tier, "approval"); assert.deepEqual(q.counts, { pending: 0, approved: 1, rejected: 0 });
  assert.ok(q.actions.some((x) => x.action === "send_quote" && x.tier === "approval"));
  assert.ok(q.last.some((l) => l.text === "event quote.proposed")); assert.ok(Date.parse(q.last[0].t) >= Date.parse(q.last[q.last.length - 1].t), "newest first"); assert.ok(q.last.some((l) => l.text.includes("USD ···")) && !JSON.stringify(q).includes("1,234"));
  const m = agentPanel("memory", REC)!; assert.equal(m.tier, "auto"); assert.ok(m.last.some((l) => l.text === "reacted to inquiry.received"));
  const o = agentPanel("owner", REC)!; assert.equal(o.tier, "human"); assert.deepEqual(o.counts, { pending: 3, approved: 1, rejected: 0 }); assert.ok(o.last.some((l) => l.text.startsWith("proposal approved")));
  assert.equal(agentPanel("nobody", REC), null); assert.equal(PANEL_IDS.length, 14);
  for (const id of PANEL_IDS) assert.ok(agentPanel(id, REC));
  assert.equal(maskAmounts("at USD 1,234.50/t and $900, Rp 17.500 or IDR17500"), "at USD ···/t and $ ···, Rp ··· or IDR ···");
});

test("office coffee bar: every stool and standing place can be reached from every desk, clear of furniture, and the stools block no walkway", () => {
  for (const s of COFFEE_STOOLS) {
    assert.ok(walkable(s.approach), "the spot in front of a stool is free"); assert.ok(!walkable(s.seat), "a stool is furniture: nobody walks through it");
    assert.ok(s.seat.x > COFFEE_STOOL_STRIP.x0 && s.seat.x < COFFEE_STOOL_STRIP.x1 && s.seat.z > COFFEE_STOOL_STRIP.z0 && s.seat.z < COFFEE_STOOL_STRIP.z1, "stools stay inside their strip");
    assert.ok(Math.hypot(s.seat.x - s.approach.x, s.seat.z - s.approach.z) < 0.9, "one short step onto the stool");
  }
  for (const a of AGENTS) for (const goal of [...COFFEE_STOOLS.map((s) => s.approach), ...COFFEE_SPOTS]) {
    const path = findPath(seatOf(a.id), goal); let at: Pt = seatOf(a.id);
    for (const p of path) { assert.ok(segmentClear(at, p), `${a.id} to the coffee bar walks through something`); at = p; }
    assert.ok(near(at, goal, 0.01), `${a.id} cannot reach ${JSON.stringify(goal)}`);
  }
  // walkways next to the bar stay open: along its front, and between the bar and the Sales desks
  assert.ok(segmentClear({ x: 10.2, z: -5.6 }, { x: 14.4, z: -5.6 })); assert.ok(segmentClear({ x: 9.9, z: -8.4 }, { x: 9.9, z: -3.0 }));
  assert.ok(COFFEE_BACK.z1 < COFFEE_BAR.z0, "room behind the bar");
});

test("office sim: idle agents get coffee, some sit on a stool for a while, nobody shares a stool, and they return to their desks", () => {
  const sim = createSim(7); let sat = 0, stood = 0, longest = 0; const sitting: Record<string, number> = {};
  for (let i = 0; i < 9000; i++) {
    step(sim, 0.1); const seated = Object.values(sim.actors).filter((a) => a.seated);
    for (const a of Object.values(sim.actors)) { if (a.seated) { sitting[a.id] = (sitting[a.id] ?? 0) + 0.1; longest = Math.max(longest, sitting[a.id]); assert.ok(COFFEE_STOOLS.some((s) => near(a, s.seat, 0.01)), "sitting happens only on a stool"); assert.equal(a.facing, Math.PI, "facing the bar"); } else { if (sitting[a.id]) sat++; sitting[a.id] = 0; }
      if (!a.seated && !a.moving && a.activity === "coffee" && COFFEE_SPOTS.some((p) => near(a, p, 0.01))) stood++; }
    for (let p = 0; p < seated.length; p++) for (let q = p + 1; q < seated.length; q++) assert.ok(!near(seated[p], seated[q], 0.5), "two people on one stool");
  }
  assert.ok(sat >= 5, `only ${sat} coffee sittings in 15 minutes`); assert.ok(stood > 0, "nobody ever stood at the bar"); assert.ok(longest >= 5, "they stay for a while");
  const s2 = createSim(7); s2.wander = false; s2.actors.rfq.plan = [{ to: COFFEE_STOOLS[0].approach, hold: 0.05, activity: "coffee" }, { to: COFFEE_STOOLS[0].seat, direct: true, sit: true, angle: Math.PI, hold: 3, activity: "coffee" }, { to: COFFEE_STOOLS[0].approach, direct: true, hold: 0.05, activity: "coffee" }];
  s2.actors.rfq.hold = 0.01; s2.actors.rfq.plan.unshift({ to: seatOf("rfq"), hold: 0.01, activity: "desk" });
  let wasSeated = false; run(s2, 40, () => { if (s2.actors.rfq.seated) wasSeated = true; });
  assert.ok(wasSeated && near(s2.actors.rfq, seatOf("rfq")) && !s2.actors.rfq.seated, "sat down, then went back to the desk");
});
