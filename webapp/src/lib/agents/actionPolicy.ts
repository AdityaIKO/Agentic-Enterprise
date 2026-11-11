/** Three-tier action policy. Every action an agent can take belongs to exactly one tier.
 *  auto        : no side effects outside the app (read, classify, summarise, draft, score). Runs without asking, always logged.
 *  approval    : anything that commits the business or contacts a third party. Becomes a proposal; only the owner's decision executes it.
 *  hard_block  : never executed by an agent, with or without approval from the app. The owner does these outside the system, deliberately.
 *  Allowed(a) = Authorized(a) AND PolicyValid(a) AND Risk(a) <= tau, with the tier as the policy. */
import type { Store } from "../types";
import { audit } from "../store";

import { tierOf, PolicyViolation, TIERS, type Tier } from "../tiers";
export { tierOf, PolicyViolation, TIERS };
export type { Tier };

/** Runs a side-effect-free operation and logs it. Refuses anything that is not tier auto. */
export function runAuto<T>(s: Store, agent: string, op: string, fn: () => T, detail = ""): T {
  const tier = tierOf(op);
  if (tier !== "auto") { audit(s, agent, "policy.violation", `${op} attempted as auto (tier ${tier})`); throw new PolicyViolation(op, tier); }
  const r = fn(); audit(s, agent, `auto.${op}`, detail); return r;
}

