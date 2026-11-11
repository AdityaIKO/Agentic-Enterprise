"""Project 2: roll-over decision by expected utility vs fixed rules, on the Project 1 shipment history and risk model.
python -m kraka_mas.experiments_p2   (from src/)  ->  outputs/project2_rollover.json
Costs are assumptions (USD per container) and are the same constants as webapp/src/lib/agents/decision.ts."""
import json, pathlib
import numpy as np
from . import ml
from .data import make_shipment_history

OUT = pathlib.Path(__file__).resolve().parents[2] / "outputs"
C = dict(delay=1800.0, switch=350.0, notify=25.0, mitigated=0.65)


def realised(action, rolled, k):
    if action == "keep": return C["delay"] * k * rolled
    if action == "notify": return C["delay"] * k * (1 - C["mitigated"]) * rolled + C["notify"] * (1 - rolled)
    return C["switch"] * k                                         # move to an earlier vessel: re-booking fee per container, assumed not to roll


def eu(action, p, k):
    if action == "keep": return p * C["delay"] * k
    if action == "notify": return p * C["delay"] * k * (1 - C["mitigated"]) + (1 - p) * C["notify"]
    return C["switch"] * k


def main():
    model, stats = ml.train_risk()
    X, y = make_shipment_history(n=4000, seed=1)
    n = int(0.75 * len(y)); Xt, yt = X[n:], y[n:]
    p = model.predict_proba(Xt); k = Xt[:, -1]
    acts = ["keep", "notify", "switch"]
    costs = {a: realised(a, yt, k) for a in acts}
    eus = np.stack([eu(a, p, k) for a in acts])
    pick = np.argmin(eus, axis=0)
    chosen = np.choose(pick, [costs[a] for a in acts])
    thr = np.where(p > 0.5, costs["switch"], costs["keep"])                  # common rule: act only when "more likely than not"
    thr2 = np.where(p > 0.25, costs["notify"], costs["keep"])
    oracle = np.min(np.stack([costs[a] for a in acts]), axis=0)
    r = lambda x: round(float(np.mean(x)), 1)
    res = dict(n_test=int(len(yt)), assumptions=C, avg_cost_per_shipment_usd=dict(always_keep=r(costs["keep"]), always_notify=r(costs["notify"]), always_switch=r(costs["switch"]),
               rule_switch_if_p_over_50=r(thr), rule_notify_if_p_over_25=r(thr2), expected_utility=r(chosen), hindsight_best_unachievable=r(oracle)),
               share_of_decisions=dict(keep=round(float(np.mean(pick == 0)), 3), notify=round(float(np.mean(pick == 1)), 3), switch=round(float(np.mean(pick == 2)), 3)), risk_model=dict(auc=stats["auc"], brier=stats["brier"]))
    (OUT / "project2_rollover.json").write_text(json.dumps(res, indent=1, default=float))
    print(json.dumps(res, indent=1, default=float))


if __name__ == "__main__":
    main()
