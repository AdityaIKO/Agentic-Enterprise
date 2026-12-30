import { test } from "node:test";
import assert from "node:assert/strict";
import { AGENTS, agentForActor, agentTier, actionTiers, actionLabel, maskAmounts } from "./layout";
import { ROOMS, type Room } from "../../components/rooms";
import { CREW } from "../content/studio";
import { NAV } from "../nav";

const by = (id: string) => AGENTS.find((a) => a.id === id)!;

test("offices: everyone has a desk, nobody shares one, all of them stand on the floor, and the one in the middle leads", () => {
  assert.equal(AGENTS.length, 14); assert.equal(new Set(AGENTS.map((a) => a.id)).size, 14); assert.equal(CREW.length, 9);
  const check = (r: Room, ids: string[]) => { assert.deepEqual(Object.keys(r.seats).sort(), [...ids].sort()); assert.ok(r.seats[r.lead]); const l = Object.entries(r.seats); for (const [i, [a, s]] of l.entries()) { assert.ok(r.teams[s.team], a); assert.ok(Math.abs(s.x) + 1 <= r.floor.w / 2 && s.z - 0.6 > -r.floor.d / 2 && s.z + 1 < r.floor.d / 2, `${a} off the floor`); for (const [b, q] of l.slice(i + 1)) assert.ok(Math.abs(s.x - q.x) >= 2.1 || Math.abs(s.z - q.z) >= 1.6, `${a} and ${b}`); } };
  check(ROOMS.team, AGENTS.map((a) => a.id)); check(ROOMS.studio, CREW.map((a) => a.id));
  assert.ok(!NAV.some((g) => g.items.some((x) => x.href === "/office")), "one office for the team, on the first page");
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

test("amounts of money are masked where a line is only mentioned", () => { assert.equal(maskAmounts("Quote USD 1,450.00 and $ 20, IDR 2.500.000"), "Quote USD ··· and $ ···, IDR ···"); });
