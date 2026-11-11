/** Decision layer: utility and expected utility (hybrid: ML probability + rules + utility), as taught in the course.
 *  a* = argmax_a  sum_s P(s|E) * U(a, s).   P comes from the ML model (roll-over risk); U encodes business costs; rules still bound the result. */

export interface Outcome<S extends string = string> { state: S; p: number }
export interface ActionUtility<S extends string = string> { action: string; utility: Record<S, number>; note?: string }

export function expectedUtility<S extends string>(a: ActionUtility<S>, dist: Outcome<S>[]) {
  return dist.reduce((s, o) => s + o.p * (a.utility[o.state] ?? 0), 0);
}
export function bestAction<S extends string>(actions: ActionUtility<S>[], dist: Outcome<S>[]) {
  const rows = actions.map((a) => ({ action: a.action, eu: round(expectedUtility(a, dist)), note: a.note })).sort((x, y) => y.eu - x.eu);
  return { chosen: rows[0].action, rows };
}

/** Roll-over handling. States: the vessel rolls (delay) or sails as booked. Costs in USD per container (re-booking scales with the number of containers), negative = cost. */
export const ROLL_COSTS = { delayPerContainer: 1800, switchFee: 350, notifyCost: 25, delayMitigatedShare: 0.65 };
export function rollOverDecision(pRoll: number, containers: number, c = ROLL_COSTS) {
  const dist: Outcome<"roll" | "ok">[] = [{ state: "roll", p: pRoll }, { state: "ok", p: 1 - pRoll }];
  const delay = -c.delayPerContainer * containers;
  const acts: ActionUtility<"roll" | "ok">[] = [
    { action: "keep booking", utility: { roll: delay, ok: 0 } },
    { action: "notify buyer, keep booking", utility: { roll: delay * (1 - c.delayMitigatedShare), ok: -c.notifyCost }, note: "buyer warned early: part of the delay penalty avoided" },
    { action: "move to an earlier vessel", utility: { roll: -c.switchFee * containers, ok: -c.switchFee * containers }, note: "re-booking cost per container, paid either way" },
  ];
  return bestAction(acts, dist);
}
/** Realised cost of an action once the outcome is known (used to evaluate policies on history). */
export function realisedCost(action: string, rolled: boolean, containers: number, c = ROLL_COSTS) {
  const delay = c.delayPerContainer * containers;
  if (action === "keep booking") return rolled ? delay : 0;
  if (action === "notify buyer, keep booking") return rolled ? delay * (1 - c.delayMitigatedShare) : c.notifyCost;
  return c.switchFee * containers;
}

/** Supplier choice by utility: U = w1*ServiceLevel - w2*Cost - w3*Risk (the course's supplier example). Rules (capacity, floor) still filter first. */
export interface SupplierOption { id: string; costUsdT: number; leadDays: number; reliability: number; capacityOk: boolean }
export const SUPPLIER_W = { service: 0.45, cost: 0.35, risk: 0.2 };
export function chooseSupplier(opts: SupplierOption[], w = SUPPLIER_W) {
  const ok = opts.filter((o) => o.capacityOk);
  if (!ok.length) return { chosen: null as string | null, rows: [] as { id: string; u: number }[] };
  const cmin = Math.min(...ok.map((o) => o.costUsdT)), cmax = Math.max(...ok.map((o) => o.costUsdT)), lmin = Math.min(...ok.map((o) => o.leadDays)), lmax = Math.max(...ok.map((o) => o.leadDays));
  const norm = (x: number, lo: number, hi: number) => (hi === lo ? 0 : (x - lo) / (hi - lo));
  const rows = ok.map((o) => ({ id: o.id, u: round(w.service * (o.reliability * (1 - 0.5 * norm(o.leadDays, lmin, lmax))) - w.cost * norm(o.costUsdT, cmin, cmax) - w.risk * (1 - o.reliability)) })).sort((a, b) => b.u - a.u);
  return { chosen: rows[0].id, rows };
}
const round = (x: number) => Math.round(x * 100) / 100;
